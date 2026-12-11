import type { Json } from '@/integrations/supabase/types';
import { madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { madridInstant } from './chat-free';
import { alertResultSchema, ruleInputSchema, ruleTitle, stepsAlert, trainingAlert, type AlertResult, type RuleInput } from './alerts';
import { weekStart } from './goals';
import { sources, trainingResult } from './goals.server';
import type { Db } from './sync/types';

export type RuleView = RuleInput & { id: string; active: boolean; /** Sessions or steps so far this week. */ done: number };
export interface AlertView { id: string; ruleId: string; createdAt: string; read: boolean; result: AlertResult }
export interface AlertsState { garmin: boolean; calendar: boolean; rules: RuleView[]; alerts: AlertView[] }
const ALERTS_SHOWN = 30;

const stepRows = async (db: Db, userId: string, from: string, to: string) => {
 const { data, error } = await db.from('garmin_daily').select('day,steps').eq('user_id', userId).gte('day', from).lte('day', to);
 if (error) throw new Error('No se han podido consultar tus pasos.');
 return data ?? [];
};

/** Everything «Avisos» shows: the saved rules with this week's progress and the alerts received, newest first. */
export async function alertsState(db: Db, userId: string, now = new Date()): Promise<AlertsState> {
 const today = madridDate(now), monday = weekStart(today);
 const [connected, rules, alerts, sessions, steps] = await Promise.all([
  sources(db, userId),
  db.from('alert_rules').select('id,metric,settings,active').eq('user_id', userId).order('created_at', { ascending: false }),
  db.from('alerts').select('id,rule_id,created_at,read,result').eq('user_id', userId).order('created_at', { ascending: false }).limit(ALERTS_SHOWN),
  db.from('documents').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', new Date(madridInstant(monday, 0)).toISOString()).lte('source_modified_at', now.toISOString()),
  stepRows(db, userId, monday, today),
 ]);
 if (rules.error || alerts.error || sessions.error) throw new Error('No se han podido cargar tus avisos.');
 const walked = steps.reduce((sum, row) => sum + (row.steps ?? 0), 0);
 return {
  garmin: connected.garmin, calendar: connected.calendar,
  rules: (rules.data ?? []).flatMap(row => { const rule = ruleInputSchema.safeParse({ metric: row.metric, settings: row.settings }); return rule.success ? [{ ...rule.data, id: row.id, active: row.active, done: rule.data.metric === 'entrenos' ? sessions.count ?? 0 : walked }] : []; }),
  alerts: (alerts.data ?? []).flatMap(row => { const result = alertResultSchema.safeParse(row.result); return result.success ? [{ id: row.id, ruleId: row.rule_id, createdAt: row.created_at, read: row.read, result: result.data }] : []; }),
 };
}

/** Saves a confirmed draft. A rule can only be saved with the sources it reads connected. */
export async function createRule(db: Db, userId: string, rule: RuleInput): Promise<void> {
 const connected = await sources(db, userId);
 if (!connected.garmin) throw new Error('Conecta Garmin Connect para guardar esta regla.');
 if (rule.metric === 'entrenos' && !connected.calendar) throw new Error('Las reglas de entrenos necesitan también Google Calendar conectado, para buscar huecos.');
 const { error } = await db.from('alert_rules').insert({ user_id: userId, metric: rule.metric, settings: rule.settings as unknown as NonNullable<Json> });
 if (error) throw new Error('No se ha podido guardar la regla.');
}
export async function setRuleActive(db: Db, userId: string, id: string, active: boolean): Promise<void> {
 const { error } = await db.from('alert_rules').update({ active, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
 if (error) throw new Error('No se ha podido cambiar la regla.');
}
export async function deleteRule(db: Db, userId: string, id: string): Promise<void> {
 const { error } = await db.from('alert_rules').delete().eq('id', id).eq('user_id', userId);
 if (error) throw new Error('No se ha podido eliminar la regla.');
}
export async function markAlertsRead(db: Db, userId: string): Promise<void> {
 const { error } = await db.from('alerts').update({ read: true }).eq('user_id', userId).eq('read', false);
 if (error) throw new Error('No se han podido marcar los avisos como leídos.');
}

/**
 * One check of a rule: works the week out in code from stored data (Garmin is never called; a training rule first
 * refreshes Google Calendar like an agenda question) and leaves an unread alert with the exact result shown.
 */
export async function checkRule(db: Db, userId: string, id: string, now = new Date(), trigger: 'manual' | 'automatica' = 'manual'): Promise<void> {
 const { data: row, error } = await db.from('alert_rules').select('metric,settings,active').eq('id', id).eq('user_id', userId).maybeSingle();
 const rule = ruleInputSchema.safeParse({ metric: row?.metric, settings: row?.settings });
 if (error || !row || !rule.success) throw new Error('No se ha encontrado la regla.');
 if (!row.active) throw new Error('La regla está en pausa. Reanúdala para comprobarla.');
 const connected = await sources(db, userId), title = ruleTitle(rule.data);
 let result: AlertResult;
 if (rule.data.metric === 'entrenos') result = trainingAlert(title, await trainingResult(db, userId, rule.data.settings, now, connected));
 else {
  if (!connected.garmin) throw new Error('Conecta Garmin Connect para comprobar esta regla.');
  const today = madridDate(now);
  result = stepsAlert(title, rule.data.settings, await stepRows(db, userId, addDays(weekStart(today), -7), today), now, connected.garminSyncedAt);
 }
 const saved = await db.from('alerts').insert({ user_id: userId, rule_id: id, created_at: result.ranAt, trigger, result: result as unknown as NonNullable<Json> });
 if (saved.error) throw new Error('No se ha podido guardar el aviso.');
}
