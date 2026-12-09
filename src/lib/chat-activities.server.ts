import { createOpenAI } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { createLovableAiGatewayRunIdFetch } from './ai/run-id';
import { MAX_LISTED_ACTIVITIES, activityAskSchema, activityInstructions, activityRange, activityTotals, filterActivities, filterText, noActivitiesAnswer, promptActivity, sortActivities, type ActivityAsk, type StoredActivity } from './chat-activities';
import type { AgendaResult } from './chat-agenda.server';
import type { ContextDocument } from './chat-chunks';
import { madridDate } from './calendar-events';
import { activityContent, activityDetailsOf } from './garmin-activities';
import type { Db } from './sync/types';

const PAGE = 1000;
const MAX_PAGES = 30;

/** True when the user has Garmin activities stored (connected or kept after disconnecting); otherwise the chat has no activity path. */
export async function hasActivities(db: Db, userId: string) {
 const { count } = await db.from('documents').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('source', 'garmin').eq('excluded', false).eq('is_sample', false);
 return (count ?? 0) > 0;
}

/** Is the question about recorded sport activities, and which sport, start zone and order does it ask for? Dates are worked out in code. */
export async function classifyActivities(question: string, apiKey: string, signal: AbortSignal): Promise<ActivityAsk> {
 const run = createLovableAiGatewayRunIdFetch();
 const provider = createOpenAI({ apiKey, baseURL: 'https://ai.gateway.lovable.dev/v1', headers: { 'Lovable-API-Key': apiKey, 'X-Lovable-AIG-SDK': 'vercel-ai-sdk' }, fetch: run.fetch });
 const result = await generateText({
  model: provider.responses('openai/gpt-6-astra'), maxRetries: 0, abortSignal: signal,
  system: 'Clasifica la pregunta de un usuario que tiene guardadas sus actividades deportivas registradas con Garmin (salidas en bici, carreras, caminatas, natación…), además de notas, documentos y, quizá, su calendario. activities=true SOLO si pregunta por actividades deportivas que YA ha hecho y registrado: cuántos kilómetros, horas, desnivel o salidas lleva, cuál fue su salida más larga, rápida o dura, qué rutas o entrenamientos ha hecho, desde dónde ha salido, su pulso, velocidad o calorías, o pide listar sus actividades de un periodo. activities=false si pregunta por planes, citas o huecos futuros (agenda), por el contenido de notas o documentos (aunque traten de deporte, como un plan de entrenamiento escrito), si pide crear o apuntar algo, o por cualquier otra cosa. sports: las familias de deporte que nombra (bici: ciclismo, carretera, MTB, gravel, rodillo; correr: running, trail; caminar; senderismo; natacion; fuerza: gimnasio, pesas; esqui; otros); vacío si no nombra ninguna. zone: SOLO el nombre del lugar desde el que dice que salió o donde empezó (municipio, comarca o provincia), sin «zona de» ni artículos; vacío si no nombra ningún lugar de salida. order: lo que ordena la respuesta: distancia (la más larga, más km), duracion (más tiempo), desnivel (más subida, la más dura), velocidad (la más rápida) o fecha (por defecto: las más recientes). No interpretes fechas: se calculan aparte.',
  prompt: JSON.stringify({ question }), output: Output.object({ schema: activityAskSchema }),
  providerOptions: { openai: { forceReasoning: true, reasoningEffort: 'low', reasoningSummary: 'auto', store: false, include: ['reasoning.encrypted_content'] } },
 });
 return result.output;
}

/** The user's own stored activities (RLS), optionally only those that can fall inside a period. */
async function loadActivities(db: Db, userId: string, range: { from: string; to: string } | null): Promise<StoredActivity[]> {
 const found: StoredActivity[] = [];
 for (let page = 0; page < MAX_PAGES; page++) {
  let query = db.from('documents').select('id,title,activity').eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').eq('excluded', false).eq('is_sample', false);
  // A day of margin on each side: the exact filter is by local start day, done in code.
  if (range) query = query.gte('source_modified_at', `${new Date(Date.parse(`${range.from}T00:00:00Z`) - 86_400_000).toISOString()}`).lt('source_modified_at', `${new Date(Date.parse(`${range.to}T00:00:00Z`) + 2 * 86_400_000).toISOString()}`);
  const { data, error } = await query.order('source_modified_at', { ascending: false }).order('id').range(page * PAGE, (page + 1) * PAGE - 1);
  if (error) throw new Error('No se han podido consultar tus actividades.');
  for (const row of data ?? []) { const details = activityDetailsOf(row.activity); if (details) found.push({ id: row.id, title: row.title, details }); }
  if ((data?.length ?? 0) < PAGE) break;
 }
 return found;
}
const toDocument = (item: StoredActivity): ContextDocument => ({ document_id: item.id, title: item.title, source: 'garmin', modified_at: `${item.details.startGmt}.000Z`, excerpt: activityContent(item.details), rank: 1, coverage: 'completo' as const, fragments: 1, total_fragments: 1 });

/** Answers a question about activities from what Second Brain has stored: filters and totals in code, the wording by the model. */
export async function resolveActivities(db: Db, userId: string, question: string, ask: ActivityAsk, now: Date): Promise<AgendaResult> {
 const range = activityRange(question, now);
 const inPeriod = await loadActivities(db, userId, range);
 const matching = filterActivities(inPeriod, ask, range);
 const listed = sortActivities(matching, ask.order).slice(0, MAX_LISTED_ACTIVITIES);
 const filters = filterText(ask, range);
 const attempts = [{ query: `actividades: ${filters} (orden: ${ask.order})`, count: matching.length }];
 const audit = { kind: 'activities', sports: ask.sports, zone: ask.zone, order: ask.order, from: range?.from ?? null, to: range?.to ?? null, matched: matching.length, listed: listed.length };
 if (!matching.length) {
  // Without a match by zone, the answer names the start zones the same sport and period do have.
  const zones = ask.zone ? activityTotals(filterActivities(inPeriod, { sports: ask.sports, zone: '' }, range)).by_start_zone : [];
  return { documents: [], promptDocuments: [], context: {}, instructions: '', emptyText: noActivitiesAnswer(ask, range, zones), fixed: null, live: false, attempts, audit };
 }
 return {
  documents: listed.map(toDocument), promptDocuments: listed.map(promptActivity), contextName: 'activities',
  context: { today: madridDate(now), filters, totals: activityTotals(matching), listed: listed.length },
  instructions: activityInstructions({ listed: listed.length, total: matching.length, order: ask.order, zoned: ask.zone !== '' }),
  emptyText: null, fixed: null, live: false, attempts, audit,
 };
}
