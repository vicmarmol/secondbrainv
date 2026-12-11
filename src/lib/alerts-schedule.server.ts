import { dueStep, nextCheck, ruleInputSchema, scheduleAfterFailure, type CheckSchedule } from './alerts';
import { checkRule } from './alerts.server';
import { hasAccess } from './sync/scheduler.server';
import type { Database } from '@/integrations/supabase/types';
import type { Db } from './sync/types';

type RuleUpdate = Database['public']['Tables']['alert_rules']['Update'];

/** One stage has to fit in a short invocation; the lease outlives the longest one (Garmin 25 s, Calendar 20 s, the model). */
const LEASE_MS = 3 * 60_000;
const COLUMNS = 'id,user_id,metric,settings,next_check_at,check_attempts,check_lease_until,check_garmin';
const GAVE_UP = 'La comprobación automática no ha llegado a terminar.';

const dueRules = (db: Db, now: Date) => db.from('alert_rules').select(COLUMNS).eq('active', true).lte('next_check_at', now.toISOString())
 .or(`check_lease_until.is.null,check_lease_until.lt.${now.toISOString()}`).order('next_check_at').limit(10);

/**
 * Hourly tick, part of the source sync job: gives a date to rules that have none yet (never checking them on the
 * spot) and says whether any active rule is due. Paused rules are never looked at.
 */
export async function prepareAlertChecks(db: Db, now = new Date()): Promise<boolean> {
 const { data: fresh } = await db.from('alert_rules').select('id,settings').eq('active', true).is('next_check_at', null);
 for (const row of fresh ?? []) {
  const settings = row.settings as { reminderDays?: number[]; reminderTime?: string } | null;
  if (!Array.isArray(settings?.reminderDays) || typeof settings.reminderTime !== 'string') continue;
  await db.from('alert_rules').update({ next_check_at: nextCheck({ reminderDays: settings.reminderDays, reminderTime: settings.reminderTime }, now) }).eq('id', row.id).is('next_check_at', null);
 }
 const { data, error } = await dueRules(db, now);
 if (error) throw error;
 return (data ?? []).length > 0;
}

/**
 * One short invocation: does one stage of one due rule (first the Garmin sync, in the next invocation the check
 * itself, which is the same checkRule as «Comprobar ahora») and returns whether due rules remain. A failure is
 * recorded on the rule and retried once, on the next tick; after that the rule moves to its next date.
 */
export async function advanceAlertChecks(db: Db, now = new Date()): Promise<boolean> {
 const { data, error } = await dueRules(db, now);
 if (error) throw error;
 for (const row of data ?? []) {
  const rule = ruleInputSchema.safeParse({ metric: row.metric, settings: row.settings });
  const update = (values: RuleUpdate) => db.from('alert_rules').update(values).eq('id', row.id);
  if (!rule.success) { await update({ next_check_at: new Date(now.getTime() + 7 * 86_400_000).toISOString(), last_check_error: 'La regla guardada no es válida.', last_check_error_at: now.toISOString() }); continue; }
  const { settings } = rule.data, step = dueStep(row as CheckSchedule, now);
  if (step === 'wait') continue;
  const moveOn = { next_check_at: nextCheck(settings, now), check_attempts: 0, check_lease_until: null, check_garmin: null };
  // Both tries were spent without an answer (an invocation cut short): recorded, and on to the next date.
  if (step === 'give_up') { await update({ ...moveOn, last_check_error: GAVE_UP, last_check_error_at: now.toISOString() }); continue; }
  // Same approval, trial and payment rule as scheduled sync.
  if (!await hasAccess(db, row.user_id)) { await update(moveOn); continue; }
  const stages = row.check_attempts + 1;
  const claimed = await db.from('alert_rules').update({ check_attempts: stages, check_lease_until: new Date(now.getTime() + LEASE_MS).toISOString() })
   .eq('id', row.id).eq('active', true).eq('check_attempts', row.check_attempts).lte('next_check_at', now.toISOString())
   .or(`check_lease_until.is.null,check_lease_until.lt.${now.toISOString()}`).select('id');
  // Another invocation took it, or it was checked by hand meanwhile.
  if (!claimed.data?.length) continue;
  try {
   if (step === 'sync') {
    const { refreshGarmin } = await import('./garmin-refresh.server');
    const garmin = await refreshGarmin(db, row.user_id, now) === 'sin_actualizar' ? 'sin_actualizar' : 'al_dia';
    // Only while this check is still the one due: «Comprobar ahora» may have answered it meanwhile.
    await update({ check_garmin: garmin, check_lease_until: null }).eq('check_attempts', stages).lte('next_check_at', now.toISOString());
   } else await checkRule(db, row.user_id, row.id, new Date(), { garminStale: row.check_garmin === 'sin_actualizar' });
  } catch (e) {
   const message = e instanceof Error ? e.message : 'No se ha podido completar la comprobación.';
   console.error('scheduled alert check failed', row.id, message);
   await update(scheduleAfterFailure(settings, stages, message, new Date()));
  }
  break;
 }
 const left = await dueRules(db, new Date());
 return (left.data ?? []).length > 0;
}
