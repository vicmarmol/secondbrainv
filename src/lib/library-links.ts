/** Name shown to the user for a source; the stored label stays short. */
export const sourceDisplayName = (source: string) => source === 'Drive' ? 'Google Drive' : source === 'Calendar' ? 'Google Calendar' : source === 'Garmin' ? 'Garmin Connect' : source;
/** Library source filter carried in the URL (?fuente=notion). */
export const sourceParam = (source: string) => source.toLowerCase();

/** Calendar events never show in the normal Library; they have their own view, opened with ?fuente=calendar (the card's "N eventos →"). */
export const EVENTS_SOURCE = 'Calendar';
export const isEventsView = (param: unknown) => typeof param === 'string' && param.toLowerCase() === sourceParam(EVENTS_SOURCE);
/** Garmin activities work the same way: their own view, opened with ?fuente=garmin (the card's "N actividades →"). */
export const ACTIVITIES_SOURCE = 'Garmin';
/** Which separate view a ?fuente= value opens, if any. */
export const separateView = (param: unknown): typeof EVENTS_SOURCE | typeof ACTIVITIES_SOURCE | null =>
 isEventsView(param) ? EVENTS_SOURCE : typeof param === 'string' && param.toLowerCase() === sourceParam(ACTIVITIES_SOURCE) ? ACTIVITIES_SOURCE : null;

export interface FilterOption { value: string; label: string; count: number }
const typeLabel = (type: string) => type.charAt(0).toLocaleUpperCase('es') + type.slice(1);
function countBy(values: string[], label: (value: string) => string): FilterOption[] {
 const counts = new Map<string, number>();
 for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
 return [...counts].map(([value, count]) => ({ value, label: label(value), count }))
  .sort((x, y) => y.count - x.count || x.label.localeCompare(y.label, 'es'));
}
/**
 * Library filters come only from the documents the user has: a source or type with no
 * document is never offered, so nothing planned-but-not-integrated can show up and an
 * option disappears as soon as its last document does (e.g. after disconnecting).
 */
export function libraryFilterOptions(docs: { source: string; type: string }[]): { sources: FilterOption[]; types: FilterOption[] } {
 return { sources: countBy(docs.map(d => d.source), sourceDisplayName), types: countBy(docs.map(d => d.type), typeLabel) };
}
export const filterOptionLabel = (option: FilterOption) => `${option.label} (${option.count})`;
/** A chosen filter that no longer has documents falls back to "all" instead of hiding everything. */
export const activeFilter = (value: string, options: FilterOption[]) => options.some(o => o.value === value) ? value : 'all';
export const sourceFromParam = (param: unknown, options: FilterOption[]) =>
 options.find(o => typeof param === 'string' && sourceParam(o.value) === param.toLowerCase())?.value ?? 'all';
export function syncResultMessage(newDocs: number, updatedDocs: number) {
 if (!newDocs && !updatedDocs) return 'Todo al día. Sin cambios';
 const parts: string[] = [];
 if (newDocs) parts.push(`${newDocs} ${newDocs === 1 ? 'nuevo' : 'nuevos'}`);
 if (updatedDocs) parts.push(`${updatedDocs} ${updatedDocs === 1 ? 'actualizado' : 'actualizados'}`);
 return parts.join(' · ');
}
