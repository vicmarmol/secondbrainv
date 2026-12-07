import { questionWords } from './chat-answer';

/** A document asked about by name is sent whole when it fits this many characters. */
export const WHOLE_DOCUMENT_LIMIT = 40000;
/** Chunks fetched per kind of question: [per document, in total]. */
export const CHUNK_SEARCH = { perDocument: 4, total: 8 } as const;
export const CHUNK_BY_DATE = { perDocument: 2, total: 16 } as const;
export const CHUNK_FOCUS = { perDocument: 20, total: 20 } as const;
export const FRAGMENT_SEPARATOR = '\n\n--- FRAGMENTO ---\n\n';

export type ChunkRow = { document_id: string; title: string; source: string; modified_at: string; chunk_index: number; content: string; overlap: number; rank: number; chunk_count: number };
export type ContextDocument = { document_id: string; title: string; source: string; modified_at: string; excerpt: string; rank: number; coverage: 'completo' | 'parcial'; fragments: number; total_fragments: number };
export type FocusTarget = { name: string; date: string };

/** Consecutive chunks are stitched back without their overlap; gaps are marked. */
function joinChunks(chunks: ChunkRow[]) {
 let text = '';
 let previous = -2;
 for (const chunk of chunks) {
  if (chunk.chunk_index === previous + 1 && chunk.overlap > 0) {
   const separator = /\s+$/.exec(chunk.content.slice(0, chunk.overlap))?.[0] ?? '\n';
   text += separator + chunk.content.slice(chunk.overlap);
  } else text += (text ? FRAGMENT_SEPARATOR : '') + chunk.content;
  previous = chunk.chunk_index;
 }
 return text;
}

/** One entry per document, its chunks in order of appearance. Documents keep `order` when given, else best rank first. */
export function groupChunks(rows: ChunkRow[], order?: string[]): ContextDocument[] {
 const byDocument = new Map<string, ChunkRow[]>();
 for (const row of rows) byDocument.set(row.document_id, [...(byDocument.get(row.document_id) ?? []), row]);
 const documents = [...byDocument.values()].map(chunks => {
  const sorted = [...chunks].sort((a, b) => a.chunk_index - b.chunk_index);
  const first = sorted[0]!;
  return { document_id: first.document_id, title: first.title, source: first.source, modified_at: first.modified_at, excerpt: joinChunks(sorted),
   rank: Math.max(...sorted.map(c => c.rank)), coverage: sorted.length >= first.chunk_count ? 'completo' as const : 'parcial' as const, fragments: sorted.length, total_fragments: first.chunk_count };
 });
 if (!order) return documents.sort((a, b) => b.rank - a.rank || a.document_id.localeCompare(b.document_id));
 const position = new Map(order.map((id, index) => [id, index]));
 return documents.sort((a, b) => (position.get(a.document_id) ?? order.length) - (position.get(b.document_id) ?? order.length));
}

/** Keeps the best-ranked chunks (earlier ones on ties) that fit the budget. */
export function fitChunks(rows: ChunkRow[], budget = WHOLE_DOCUMENT_LIMIT) {
 const kept: ChunkRow[] = [];
 let used = 0;
 for (const row of [...rows].sort((a, b) => b.rank - a.rank || a.chunk_index - b.chunk_index)) {
  if (used + row.content.length > budget) continue;
  kept.push(row); used += row.content.length;
 }
 return kept;
}

const generic = new Set('documento documentos doc nota notas sesion sesiones reunion reuniones archivo fichero pdf pagina presentacion clase transcripcion resumen'.split(' '));
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function titleHasDate(title: string, date: string) {
 const match = /(\d{2})-(\d{2})$/.exec(date);
 if (!match) return false;
 const [, month, day] = match;
 if (new RegExp(`(?<!\\d)(?:${month}[-/._]${day}|${day}[-/._]${month})(?!\\d)`).test(title)) return true;
 // Transcript titles spell the session date: "9 oct 2026, 17:03".
 const abbreviation = MONTHS[Number(month) - 1];
 return !!abbreviation && new RegExp(`(?<!\\d)0?${Number(day)}\\s+(?:de\\s+)?${abbreviation}`).test(normalize(title));
}

/**
 * The single retrieved document the question names, or null. A document qualifies when its title holds
 * most of the name's words (or the date, when no name was given); two equally good matches mean no focus.
 */
export function pickFocusDocument(target: FocusTarget, documents: { document_id: string; title: string }[]) {
 const words = questionWords(target.name).filter(word => !generic.has(word));
 if (!words.length && !target.date) return null;
 const scored = documents.map(document => {
  const title = new Set(normalize(document.title).match(/[\p{L}\p{N}]+/gu) ?? []);
  const matched = words.filter(word => title.has(word)).length;
  const dated = titleHasDate(document.title, target.date);
  const eligible = words.length ? matched / words.length >= 0.6 : dated;
  return { id: document.document_id, score: eligible ? matched + (dated ? 2 : 0) : -1 };
 }).filter(d => d.score >= 0).sort((a, b) => b.score - a.score);
 const best = scored[0];
 if (!best || scored[1]?.score === best.score) return null;
 return best.id;
}
