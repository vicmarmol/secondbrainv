export type SuggestionKind = 'RESUME' | 'BUSCA' | 'CONECTA' | 'AGENDA' | 'GUARDA';
export interface ChatSuggestion { kind: SuggestionKind; label: string; autoSend: boolean }
export const SAVE_PREFIX = 'Guarda en Notion: ';

/** Builds empty-chat suggestions from the most recently modified usable document titles (no AI). */
export function buildSuggestions(titles: string[], hasNotion: boolean, hasCalendar = false): ChatSuggestion[] {
 const t = titles.slice(0, 4);
 const out: ChatSuggestion[] = [];
 if (t[0]) out.push({ kind: 'RESUME', label: `Resúmeme «${t[0]}»`, autoSend: true });
 if (t[1]) out.push({ kind: 'BUSCA', label: `¿Qué tengo sobre ${t[1]}?`, autoSend: true });
 // With events indexed, the agenda takes the third card so the row keeps its size.
 if (hasCalendar) out.push({ kind: 'AGENDA', label: '¿Qué tengo mañana?', autoSend: true });
 else if (t[2] && t[3]) out.push({ kind: 'CONECTA', label: `¿Qué relación hay entre «${t[2]}» y «${t[3]}»?`, autoSend: true });
 if (hasNotion) out.push({ kind: 'GUARDA', label: SAVE_PREFIX, autoSend: false });
 return out;
}
