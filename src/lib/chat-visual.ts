import { z } from 'zod';

/** A chart never draws more points than this, and a table never more rows. */
export const MAX_POINTS = 60;
export const MAX_ROWS = 10;
export const VISUAL_ZONE_NOTE = 'La zona de cada actividad es la de su punto de inicio, no la de todo el recorrido.';

/**
 * How an answer worked out from the user's own data is shown under its text: a chart or a short table, always with the
 * period queried and when the source last synced. Stored in the message's answer_metadata.visual and validated on read.
 * Every figure in it comes from a database query, never from the model.
 */
export const chatVisualSchema = z.object({
 kind: z.enum(['none', 'bars', 'line', 'hbars', 'table']),
 title: z.string(), period: z.string(), synced: z.string().nullable(), zoneNote: z.boolean(),
 /** Unit of the values (km, h, m, ppm…) and what the category axis is. */
 unit: z.string().default(''), axis: z.string().default(''),
 points: z.array(z.object({ label: z.string(), value: z.number().nullable(), text: z.string() })).max(MAX_POINTS).default([]),
 columns: z.array(z.string()).max(8).default([]), rows: z.array(z.array(z.string()).max(8)).max(MAX_ROWS).default([]),
 /** The document behind each table row, in row order, so its name can open the source panel. */
 rowIds: z.array(z.string()).max(MAX_ROWS).optional(),
 /** Matching rows that did not fit in the table. */
 more: z.number().int().min(0).default(0),
 /** A line chart with several lines over the same points (this week, last week, target pace); `points` stays the first one. */
 series: z.array(z.object({ name: z.string(), dashed: z.boolean(), values: z.array(z.number().nullable()).max(MAX_POINTS) })).max(4).optional(),
 /** Label of the point that is today, marked on a chart of the week in progress. */
 today: z.string().optional(),
 /** Daily health data instead of activities: only changes the wording of the footnote. */
 health: z.boolean().optional(),
 /** Garmin could not be synced just before working this out: the footnote says how old the data is. */
 syncFailed: z.boolean().optional(),
});
export type ChatVisual = z.infer<typeof chatVisualSchema>;
export function readVisual(metadata: unknown): ChatVisual | null {
 const parsed = chatVisualSchema.safeParse((metadata as { visual?: unknown } | null)?.visual);
 return parsed.success ? parsed.data : null;
}
const syncedAt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** The line under every such answer: period queried, last sync and, when zones are involved, what a zone is. */
export function visualFootnote(visual: Pick<ChatVisual, 'period' | 'synced' | 'zoneNote' | 'health' | 'syncFailed'>) {
 const known = !!visual.synced && !Number.isNaN(Date.parse(visual.synced));
 const synced = known && visual.syncFailed ? `No se ha podido sincronizar Garmin ahora: los datos son del ${syncedAt.format(new Date(visual.synced ?? ''))}.`
  : known ? `Última sincronización con Garmin: ${syncedAt.format(new Date(visual.synced ?? ''))}.` : `Garmin Connect no está conectado: son ${visual.health ? 'los datos de salud que ya estaban guardados' : 'las actividades que ya estaban guardadas'}.`;
 return `Periodo consultado: ${visual.period}. ${synced}${visual.zoneNote ? ` ${VISUAL_ZONE_NOTE}` : ''}`;
}
