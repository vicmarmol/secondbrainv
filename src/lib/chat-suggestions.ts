export type SuggestionKind = 'RESUME' | 'BUSCA' | 'CONECTA' | 'GUARDA';
export interface ChatSuggestion { kind: SuggestionKind; label: string; autoSend: boolean }
export const SAVE_PREFIX = 'Guarda en Notion: ';

/** Builds empty-chat suggestions from the most recently modified usable document titles (no AI). */
export function buildSuggestions(titles: string[], hasNotion: boolean): ChatSuggestion[] {
 const t = titles.slice(0, 4);
 const out: ChatSuggestion[] = [];
 if (t[0]) out.push({ kind: 'RESUME', label: `Resúmeme «${t[0]}»`, autoSend: true });
 if (t[1]) out.push({ kind: 'BUSCA', label: `¿Qué tengo sobre ${t[1]}?`, autoSend: true });
 if (t[2] && t[3]) out.push({ kind: 'CONECTA', label: `¿Qué relación hay entre «${t[2]}» y «${t[3]}»?`, autoSend: true });
 if (hasNotion) out.push({ kind: 'GUARDA', label: SAVE_PREFIX, autoSend: false });
 return out;
}
