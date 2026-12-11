export type SuggestionKind = 'RESUME' | 'BUSCA' | 'CONECTA' | 'AGENDA' | 'GUARDA';
export interface ChatSuggestion { kind: SuggestionKind; label: string; input: string; sources: string[] }
export interface SuggestionDocument { title: string; source: string }
export const SAVE_PREFIX = 'Guarda en Notion: ';

export function cleanSuggestionTitle(title: string): string {
 const clean = title.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().replace(/(?:\.(?:pdf|html?|docx?|pptx?|xlsx?|csv|txt|md|vtt|rtf|odt|ods|odp))+$/i, '').trim();
 const characters = Array.from(clean);
 return characters.length > 40 ? `${characters.slice(0, 40).join('').trimEnd()}…` : clean;
}

/** Uses connected sources and newest-first owner documents, without inference or sending a message. */
export function buildSuggestions(documents: SuggestionDocument[], connectedSources: string[]): ChatSuggestion[] {
 const out: ChatSuggestion[] = [];
 const connected = new Set(connectedSources);
 const add = (kind: SuggestionKind, label: string, sources: string[], input = label) => {
  if (out.length < 4 && sources.every(source => connected.has(source)) && !out.some(s => s.label === label)) out.push({ kind, label, input, sources });
 };
 const usable = documents.filter(doc => ['notion', 'drive'].includes(doc.source) && connected.has(doc.source) && cleanSuggestionTitle(doc.title));
 add('CONECTA', '¿Tengo hueco para entrenar esta semana?', ['calendar', 'garmin']);
 const latest = usable[0];
 if (latest) add('RESUME', `Resume «${cleanSuggestionTitle(latest.title)}»`, [latest.source]);
 add('AGENDA', 'Prepárame las reuniones de mañana', ['calendar']);
 add('GUARDA', 'Guarda una nota en Notion', ['notion'], SAVE_PREFIX);
 for (const doc of usable.slice(1)) add('RESUME', `Resume «${cleanSuggestionTitle(doc.title)}»`, [doc.source]);
 add('AGENDA', '¿Qué tengo esta semana?', ['calendar']);
 add('BUSCA', '¿Cuántos entrenos llevo esta semana?', ['garmin']);
 add('BUSCA', 'Compara mis horas en bici con las del año pasado', ['garmin']);
 add('BUSCA', '¿Cómo he dormido esta semana?', ['garmin']);
 add('AGENDA', '¿Tengo huecos libres mañana?', ['calendar']);
 add('BUSCA', '¿Qué notas tengo sobre decisiones recientes?', ['notion']);
 add('BUSCA', '¿Qué documentos he actualizado recientemente?', ['drive']);
 return out;
}
