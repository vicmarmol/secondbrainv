import { createOpenAI } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { createLovableAiGatewayRunIdFetch } from './ai/run-id';
import { MAX_LISTED_ACTIVITIES, activityAskSchema, activityInstructions, activityPlan, activityRange, activityStatsSchema, chartRange, filterText, fitBucket, isTime, noActivitiesAnswer, promptActivity, promptTotals, shownAnswer, storedActivities, zoneWords, type ActivityAsk, type ActivityRange, type ActivityStats, type StoredActivity } from './chat-activities';
import type { ChatVisual } from './chat-visual';
import type { AgendaResult } from './chat-agenda.server';
import type { ContextDocument } from './chat-chunks';
import { madridDate } from './calendar-events';
import { activityContent, dayText, sportOf } from './garmin-activities';
import type { Db } from './sync/types';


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
  system: 'Clasifica la pregunta de un usuario que tiene guardadas sus actividades deportivas registradas con Garmin (salidas en bici, carreras, caminatas, natación…) y sus datos diarios de salud medidos por el reloj (sueño, pasos, pulsaciones, VO2 máx), además de notas, documentos y, quizá, su calendario. activities=true SOLO si pregunta por actividades deportivas que YA ha hecho y registrado: cuántos kilómetros, horas, desnivel o salidas lleva, cuál fue su salida más larga, rápida o dura, qué rutas o entrenamientos ha hecho, desde dónde ha salido, su pulso, velocidad o calorías, o pide listar sus actividades de un periodo. activities=false si pregunta por planes, citas o huecos futuros (agenda), por el contenido de notas o documentos (aunque traten de deporte, como un plan de entrenamiento escrito), si pide crear o apuntar algo, o por cualquier otra cosa. sports: las familias de deporte que nombra (bici: ciclismo, carretera, MTB, gravel, rodillo; correr: running, trail; caminar; senderismo; natacion; fuerza: gimnasio, pesas; esqui; otros); vacío si no nombra ninguna. zone: SOLO el nombre del lugar desde el que dice que salió o donde empezó (municipio, comarca o provincia), sin «zona de» ni artículos; vacío si no nombra ningún lugar de salida. order: lo que ordena la respuesta: distancia (la más larga, más km), duracion (más tiempo), desnivel (más subida, la más dura), velocidad (la más rápida) pulso (pulsaciones más altas) o fecha (por defecto: las más recientes). view: cómo se presenta la respuesta. «dato»: pide UNA sola cifra o una sola actividad (cuántos km llevo este mes, cuál fue mi salida más larga, cuál es mi pulso medio). «comparar»: compara periodos o deportes entre sí (compara mis semanas, qué mes hice más km, volumen semanal de las últimas 8 semanas, bici frente a correr). «evolucion»: cómo cambia algo a lo largo del tiempo (evolución de mis pulsaciones, volumen acumulado, progresión, tendencia). «reparto»: cómo se reparte un total entre categorías (horas por deporte, km por zona de inicio). «ranking»: las N mayores según una medida (las 5 salidas con más desnivel, mis 3 salidas más rápidas). «listado»: pide ver actividades una a una (qué rutas he hecho desde X, mis salidas de la semana pasada). metric: la medida de la que se habla: distancia (km, volumen si no dice otra cosa), duracion (horas, tiempo), desnivel, actividades (número de salidas o sesiones), pulso (pulsaciones, frecuencia cardíaca), velocidad o calorias; distancia si no nombra ninguna. by: cómo se agrupa en comparar, evolucion o reparto: dia, semana, mes, año, deporte o zona; usa la unidad que nombre la pregunta («semanal» → semana, «por meses» → mes) y, si no nombra ninguna, la más natural para el periodo; deporte para reparto por defecto. cumulative: true solo si pide el acumulado o suma progresiva. limit: cuántas actividades pide en ranking o listado («las 5…» → 5); 10 si no lo dice. health: true SOLO si pregunta por sus datos diarios de salud ya medidos por el reloj: sueño (cuánto durmió, sueño profundo, ligero o REM, a qué hora se acostó o se levantó), pasos diarios, pulso o frecuencia cardíaca en reposo, mínima o máxima del día, VO2 máx, estrés o minutos de intensidad; también si pregunta por su HRV (variabilidad de la frecuencia cardíaca), aunque no se guarda. Con health=true pon activities=false. El pulso medio o máximo DE una salida o actividad y los pasos DE una actividad son activities, no health; el pulso en reposo o «del día» y los pasos diarios son health. healthMetric: sueno (por defecto al hablar de dormir), sueno_profundo, sueno_ligero, sueno_rem, despierto, pasos, pulso_reposo, pulso_minimo, pulso_maximo, vo2max, estres o intensidad, o hrv SOLO si pregunta por la HRV; sueno si health=false. Con health=true, view y by se rellenan igual: «dato» para una cifra o una media, «comparar» para comparar semanas o meses, «evolucion» para una tendencia. nightsBefore: true SOLO si cruza el sueño con actividades (cómo dormí las noches antes de mis salidas de más de 100 km, cuánto duermo antes de mis carreras largas); entonces health=true, sports son las familias de deporte nombradas y minKm la distancia mínima en km que nombra para esas actividades. minKm: 0 si no nombra ninguna distancia mínima o nightsBefore es false. No interpretes fechas: se calculan aparte.',
  prompt: JSON.stringify({ question }), output: Output.object({ schema: activityAskSchema }),
  providerOptions: { openai: { forceReasoning: true, reasoningEffort: 'low', reasoningSummary: 'auto', store: false, include: ['reasoning.encrypted_content'] } },
 });
 return result.output;
}

type Period = { from: string; to: string } | null;
/** One exact query over the user's own activities (invoker RPC: RLS and auth.uid() keep it to the caller's rows). */
// Null means «no limit» for dates and types: the arguments are always sent, or the function is not found.
export async function activityStats(db: Db, period: Period, types: string[] | null, zone: string, group: string, order: string, limit: number): Promise<ActivityStats> {
 const { data, error } = await db.rpc('activity_stats', { p_from: (period?.from ?? null) as string, p_to: (period?.to ?? null) as string, p_types: types as string[], p_zone: zoneWords(zone), p_group: group, p_order: order, p_limit: limit });
 const parsed = activityStatsSchema.safeParse(data);
 if (error || !parsed.success) throw new Error('No se han podido consultar tus actividades.');
 return parsed.data;
}
const toDocument = (item: StoredActivity): ContextDocument => ({ document_id: item.id, title: item.title, source: 'garmin', modified_at: `${item.details.startGmt}.000Z`, excerpt: activityContent(item.details), rank: 1, coverage: 'completo' as const, fragments: 1, total_fragments: 1 });

/**
 * Answers a question about activities from what Second Brain has stored. Every figure comes from the activity_stats
 * query; a single figure is worded by the model from those totals, and charts and tables are written by the app.
 */
export async function resolveActivities(db: Db, userId: string, question: string, ask: ActivityAsk, now: Date): Promise<AgendaResult> {
 const today = madridDate(now);
 let plan = activityPlan(ask);
 const asked = activityRange(question, now);
 const { data: connection } = await db.from('connections').select('last_synced_at,status').eq('user_id', userId).eq('source', 'garmin').maybeSingle();
 const synced = connection?.status === 'conectado' ? connection.last_synced_at : null;
 // A sport family is a set of Garmin types: the user's own types are read from the database and matched by the one rule (sportOf).
 const everything = ask.sports.length || (!asked && isTime(plan.by) && plan.kind !== 'dato' && plan.kind !== 'table') ? await activityStats(db, null, null, '', 'tipo', 'fecha', 0) : null;
 const types = ask.sports.length ? (everything?.groups ?? []).map(group => group.key).filter(type => ask.sports.includes(sportOf(type))) : null;
 let range: ActivityRange | null = plan.kind === 'bars' || plan.kind === 'line' ? chartRange(question, asked, plan.by, now) : asked;
 const charted = plan.kind !== 'dato' && plan.kind !== 'table';
 // Without a period, a chart over time covers everything stored, from the first activity to today.
 if (!range && charted && isTime(plan.by) && everything?.totals.first_day) range = { from: everything.totals.first_day, to: today, label: `en todo lo guardado (desde el ${dayText(everything.totals.first_day)})` };
 if (range && charted && isTime(plan.by)) plan = { ...plan, by: fitBucket(range.from, range.to, plan.by) };
 const group = charted ? (plan.by === 'deporte' ? 'tipo' : plan.by) : 'tipo';
 const found = await activityStats(db, range, types, ask.zone, group, plan.order, plan.kind === 'table' ? 30 : MAX_LISTED_ACTIVITIES);
 const filters = filterText(ask, range);
 const period = range ? (range.from === range.to ? dayText(range.from) : `del ${dayText(range.from)} al ${dayText(range.to)}`) : found.totals.first_day ? `todo lo guardado, del ${dayText(found.totals.first_day)} al ${dayText(found.totals.last_day ?? today)}` : 'todo lo guardado';
 const base = { period, synced, zoneNote: ask.zone !== '' || plan.by === 'zona' };
 const none: ChatVisual = { ...base, kind: 'none', title: '', unit: '', axis: '', points: [], columns: [], rows: [], more: 0 };
 const attempts = [{ query: `actividades: ${filters} (vista: ${plan.kind}, medida: ${plan.metric}, grupo: ${group}, orden: ${plan.order})`, count: found.totals.activities }];
 const audit = { kind: 'activities', sports: ask.sports, zone: ask.zone, order: plan.order, view: plan.kind, metric: plan.metric, by: plan.by, from: range?.from ?? null, to: range?.to ?? null, matched: found.totals.activities };
 if (!found.totals.activities) {
  // Without a match by zone, the answer names the start zones the same sport and period do have.
  const zones = ask.zone ? (await activityStats(db, range, types, '', 'zona', 'fecha', 0)).groups.map(zone => ({ name: zone.key, activities: zone.activities })).sort((x, y) => y.activities - x.activities) : [];
  return { documents: [], promptDocuments: [], context: {}, instructions: '', emptyText: noActivitiesAnswer(ask, range, zones), fixed: null, live: false, attempts, audit, visual: none };
 }
 if (plan.kind !== 'dato') {
  // Charts and tables never reach the model: text and figures are written from the query result.
  const shown = shownAnswer(plan, ask, found, range ?? { from: found.totals.first_day ?? today, to: today, label: 'en todo lo guardado' }, today);
  const cited = storedActivities(found).filter(item => shown.documentIds.includes(item.id));
  return { documents: cited.map(toDocument), promptDocuments: [], context: {}, instructions: '', emptyText: null, fixed: { text: shown.text, documentIds: shown.documentIds }, live: false, attempts, audit, visual: shown.visual ? { ...base, ...shown.visual } : none };
 }
 const listed = storedActivities(found);
 return {
  documents: listed.map(toDocument), promptDocuments: listed.map(promptActivity), contextName: 'activities',
  context: { today, filters, totals: promptTotals(found), listed: listed.length },
  instructions: activityInstructions({ listed: listed.length, total: found.totals.activities, order: plan.order, zoned: ask.zone !== '' }),
  emptyText: null, fixed: null, live: false, attempts, audit, visual: none,
 };
}
