import { activityRange, chartRange, fitBucket, type ActivityAsk, type ActivityRange } from './chat-activities';
import { activityStats } from './chat-activities.server';
import { NO_HRV_ANSWER, crossedText, healthAnswer, healthPlan, healthStatsSchema, nightsAnswer, nightsSchema, type HealthStats } from './chat-health';
import type { ChatVisual } from './chat-visual';
import type { AgendaResult } from './chat-agenda.server';
import type { ContextDocument } from './chat-chunks';
import { madridDate } from './calendar-events';
import { activityContent, activityDetailsOf, dayText, sportOf } from './garmin-activities';
import { MAX_ROWS } from './chat-visual';
import type { Db } from './sync/types';

/** True when the user has daily health data stored (connected or kept after disconnecting). */
export async function hasHealth(db: Db, userId: string) {
 const { count } = await db.from('garmin_daily').select('day', { count: 'exact', head: true }).eq('user_id', userId);
 return (count ?? 0) > 0;
}
// Null means «no limit»: the arguments are always sent, or the function is not found.
async function stats(db: Db, range: ActivityRange | null, group: string): Promise<HealthStats> {
 const { data, error } = await db.rpc('health_stats', { p_from: (range?.from ?? null) as string, p_to: (range?.to ?? null) as string, p_group: group });
 const parsed = healthStatsSchema.safeParse(data);
 if (error || !parsed.success) throw new Error('No se han podido consultar tus datos de salud.');
 return parsed.data;
}
const periodText = (from: string, to: string) => from === to ? dayText(from) : `del ${dayText(from)} al ${dayText(to)}`;

/**
 * Answers a question about daily health data from what Second Brain has stored. Every figure comes from a database
 * query (health_stats, sleep_before_activities) run as the user; the text, chart and table are written by the app.
 */
export async function resolveHealth(db: Db, userId: string, question: string, ask: ActivityAsk, now: Date): Promise<AgendaResult> {
 const today = madridDate(now);
 const { data: connection } = await db.from('connections').select('last_synced_at,status').eq('user_id', userId).eq('source', 'garmin').maybeSingle();
 const synced = connection?.status === 'conectado' ? connection.last_synced_at : null;
 const asked = activityRange(question, now);
 const visual = (period: string, shown: Pick<ChatVisual, 'kind' | 'title' | 'unit' | 'axis' | 'points' | 'columns' | 'rows' | 'rowIds' | 'more'> | null): ChatVisual =>
  ({ kind: 'none', title: '', unit: '', axis: '', points: [], columns: [], rows: [], more: 0, ...shown, period, synced, zoneNote: false, health: true });
 const result = (text: string, documents: ContextDocument[], shown: ChatVisual, query: string, count: number, audit: object): AgendaResult =>
  ({ documents, promptDocuments: [], context: {}, instructions: '', emptyText: null, fixed: { text, documentIds: documents.map(d => d.document_id) }, live: false, attempts: [{ query, count }], audit, visual: shown });

 const metric = ask.healthMetric;
 if (metric === 'hrv') return result(NO_HRV_ANSWER, [], visual('todo lo guardado', null), 'salud: hrv (sin datos)', 0, { kind: 'health', metric: 'hrv', matched: 0 });

 if (ask.nightsBefore) {
  // A sport family is a set of Garmin types, matched by the same rule as activity questions.
  const types = ask.sports.length ? (await activityStats(db, null, null, '', 'tipo', 'fecha', 0)).groups.map(group => group.key).filter(type => ask.sports.includes(sportOf(type))) : null;
  const minimum = ask.minKm > 0 ? ask.minKm * 1000 : null;
  const { data, error } = await db.rpc('sleep_before_activities', { p_from: (asked?.from ?? null) as string, p_to: (asked?.to ?? null) as string, p_types: types as string[], p_min_distance: minimum as number, p_limit: MAX_ROWS });
  const parsed = nightsSchema.safeParse(data);
  if (error || !parsed.success) throw new Error('No se han podido consultar tus datos de salud.');
  const answer = nightsAnswer(parsed.data, ask, asked);
  const documents = parsed.data.rows.filter(row => answer.documentIds.includes(row.id)).flatMap((row): ContextDocument[] => {
   const details = activityDetailsOf(row.activity);
   return details ? [{ document_id: row.id, title: row.title, source: 'garmin', modified_at: `${details.startGmt}.000Z`, excerpt: activityContent(details), rank: 1, coverage: 'completo' as const, fragments: 1, total_fragments: 1 }] : [];
  });
  const period = asked ? periodText(asked.from, asked.to) : parsed.data.first_day ? `todo lo guardado, ${periodText(parsed.data.first_day, parsed.data.last_day ?? today)}` : 'todo lo guardado';
  return result(answer.text, documents, visual(period, answer.visual), `sueño antes de ${crossedText(ask)}`, parsed.data.nights, { kind: 'health', cross: 'noche_anterior', sports: ask.sports, minKm: ask.minKm, from: asked?.from ?? null, to: asked?.to ?? null, matched: parsed.data.activities });
 }

 let plan = healthPlan({ view: ask.view, by: ask.by, healthMetric: metric });
 let range: ActivityRange | null = plan.kind === 'dato' ? asked : chartRange(question, asked, plan.by, now);
 // Without a period, the answer covers everything stored, from the first day with data to today.
 if (!range) {
  const all = await stats(db, null, 'todo');
  if (all.totals.first_day) range = { from: all.totals.first_day, to: today, label: `en todo lo guardado (desde el ${dayText(all.totals.first_day)})` };
 }
 if (range && plan.kind !== 'dato') plan = { ...plan, by: fitBucket(range.from, range.to, plan.by) };
 const found = await stats(db, range, plan.by);
 const answer = healthAnswer(plan, found, range ?? { from: today, to: today, label: 'guardados' }, today);
 const period = range ? periodText(range.from, range.to) : 'todo lo guardado';
 return result(answer.text, [], visual(period, answer.visual), `salud: ${plan.metric} (vista: ${plan.kind}, grupo: ${plan.by})`, found.totals.days, { kind: 'health', metric: plan.metric, view: plan.kind, by: plan.by, from: range?.from ?? null, to: range?.to ?? null, matched: found.totals.days });
}
