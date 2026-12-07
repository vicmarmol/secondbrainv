/** HTML class slides (unzipped decks) in Drive: pure rules for detection, grouping, title, date and the stored text. No parser here, so the client can import it. */
export const MAX_HTML_BYTES = 25 * 1024 * 1024;
/** Bump when the extraction rules change, so stored HTML presentations are read again on the next sync. */
export const HTML_RULES_VERSION = 3;
/** Below this much extracted text the document is flagged "Revisar" instead of "Indexado". */
export const REVIEW_MIN_CHARS = 300;
/** The extension decides: Drive labels unzipped .html files with assorted MIME types. */
export const isHtml = (name: string) => /\.html?$/i.test(name.trim());
export const reviewReason = (chars: number) => chars === 0
 ? 'No se ha podido extraer texto de esta presentación; puede que su contenido esté en imágenes o se cargue al abrirla.'
 : `Solo se han podido extraer ${chars} caracteres de texto; puede que el contenido esté en imágenes o se cargue al abrirla.`;

const AUX_EXTENSION = /\.(css|scss|less|js|mjs|cjs|ts|map|png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|heic|woff2?|ttf|otf|eot)$/i;
const AUX_MIME = /^(image\/|font\/|text\/css|(application|text)\/(x-)?javascript|application\/(x-)?font|application\/vnd\.ms-fontobject)/;
/** Images, CSS, JS and fonts that travel with a deck: skipped silently, neither indexed nor counted as unsupported. */
export const isAuxiliary = (name: string, mimeType: string) => !mimeType.startsWith('application/vnd.google-apps.') && (AUX_EXTENSION.test(name.trim()) || AUX_MIME.test(mimeType));

export interface HtmlFile { id: string; name: string; modifiedTime: string; url: string }
export interface HtmlDocument { id: string; name: string; modifiedTime: string; url: string; version: string; parts: { id: string; name: string }[] }
const NUMBERED = /^(.*?)(\d+)\.html?$/i;
/** Words that say "one file per slide" (slide1.html, pagina-02.html, 3.html); "tema1.html" and "tema2.html" stay separate decks. */
const PART_WORDS = new Set(['', 'slide', 'slides', 'diapositiva', 'diapositivas', 'diapo', 'lamina', 'page', 'pagina', 'pag', 'p', 's', 'step', 'screen', 'pantalla', 'frame', 'hoja']);
const bare = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function partKey(name: string): { key: string; number: number } | null {
 const match = NUMBERED.exec(name.trim());
 if (!match) return null;
 const prefix = bare(match[1] ?? '');
 const word = /([a-z]*)[^a-z]*$/.exec(prefix)?.[1] ?? '';
 return PART_WORDS.has(word) ? { key: prefix, number: Number(match[2]) } : null;
}
function hash(text: string) { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0; return h.toString(36); }
const single = (file: HtmlFile): HtmlDocument => ({ ...file, version: `${file.modifiedTime}|html${HTML_RULES_VERSION}`, parts: [] });
export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
/**
 * The documents the HTML files of one folder become: several numbered files of one deck are a single document, in order;
 * every other file is its own. A group changes when any part is added, removed or modified.
 */
export function htmlDocuments(files: HtmlFile[], folderId: string): HtmlDocument[] {
 const groups = new Map<string, { file: HtmlFile; number: number }[]>();
 const out: HtmlDocument[] = [];
 for (const file of files) {
  const part = partKey(file.name);
  if (!part) { out.push(single(file)); continue; }
  groups.set(part.key, [...(groups.get(part.key) ?? []), { file, number: part.number }]);
 }
 for (const [key, members] of groups) {
  const ordered = [...members].sort((a, b) => a.number - b.number || a.file.name.localeCompare(b.file.name));
  const first = ordered[0];
  if (!first) continue;
  if (ordered.length < 2) { out.push(single(first.file)); continue; }
  const modifiedTime = ordered.map(m => m.file.modifiedTime).sort().at(-1) ?? first.file.modifiedTime;
  out.push({
   id: `html-group:${folderId}:${key}`, name: first.file.name, modifiedTime, url: folderUrl(folderId),
   version: `${modifiedTime}|html${HTML_RULES_VERSION}|${ordered.length}|${hash(ordered.map(m => `${m.file.id}@${m.file.modifiedTime}`).join(','))}`,
   parts: ordered.map(m => ({ id: m.file.id, name: m.file.name })),
  });
 }
 return out;
}
/** What the card of a grouped deck shows as its original file. */
export const originalName = (name: string, parts: { name: string }[]) => parts.length > 1 ? `${parts[0]?.name ?? name} … ${parts.at(-1)?.name ?? name} (${parts.length} archivos)` : name;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function iso(y: number, m: number, d: number): string | null {
 const date = new Date(Date.UTC(y, m - 1, d, 12));
 return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString() : null;
}
function dateIn(name: string): string | null {
 const ymd = /(?<!\d)(20\d{2})([-_.]?)(0[1-9]|1[0-2])\2([0-3]\d)(?!\d)/.exec(name);
 if (ymd) { const found = iso(Number(ymd[1]), Number(ymd[3]), Number(ymd[4])); if (found) return found; }
 const dmy = /(?<!\d)([0-3]?\d)([-_./])([01]?\d)\2(20\d{2})(?!\d)/.exec(name);
 if (dmy) { const found = iso(Number(dmy[4]), Number(dmy[3]), Number(dmy[1])); if (found) return found; }
 const words = /(?<!\d)([0-3]?\d)[\s_-]+(?:de[\s_-]+)?([a-z]{3})[a-z]*\.?[\s_-]+(?:de[\s_-]+)?(20\d{2})(?!\d)/.exec(bare(name));
 const month = words ? MONTHS.indexOf(words[2] ?? '') : -1;
 return words && month >= 0 ? iso(Number(words[3]), month + 1, Number(words[1])) : null;
}
/** Session date written in a name (2026-10-09, 20261009, 09-10-2026, 9 oct 2026): the first name that carries one wins. Midday UTC, the same day in Spain. */
export function nameDate(names: string[]): string | null {
 for (const name of names) { const found = dateIn(name); if (found) return found; }
 return null;
}

export interface HtmlSlide { title: string; body: string }
/** One parsed HTML file. `loose` is text outside the slides (all of it when the file has no slides); `extra` is readable text found in scripts. */
export interface HtmlPage { title: string | null; heading: string | null; slides: HtmlSlide[]; loose: string; extra: string }
const GENERIC = /^(index|home|inicio|presentation|presentacion|slides?|diapositivas?|untitled|sin titulo|document|documento|reveal(\.js)?|page|pagina|(slide|diapositiva|page|pagina)\s*\d+|\d+)$/;
export const genericTitle = (title: string) => GENERIC.test(bare(title).replace(/\.html?$/, '').trim());
/** The <title> or the first heading; when neither says anything ("index", "Presentation"), the folder name. */
export function htmlTitle(page: Pick<HtmlPage, 'title' | 'heading'> | null, folder: string, fileName: string): string {
 const own = [page?.title, page?.heading].map(t => (t ?? '').replace(/\s+/g, ' ').trim()).find(t => t && !genericTitle(t));
 return (own || folder.trim() || fileName.trim().replace(/\.html?$/i, '') || fileName).slice(0, 300);
}
const block = (title: string, body: string) => [title, body].filter(Boolean).join('\n');
/**
 * Stored text of a presentation, like Google Slides: "Slide N: título" and its content, numbered across files.
 * A file without slides inside a multi-file deck is one slide; a lone file without slides is plain text.
 */
export function presentationText(pages: HtmlPage[]): { content: string; slides: number } {
 const blocks: string[] = [];
 let n = 0;
 const slide = (s: HtmlSlide) => { n++; if (s.title || s.body) blocks.push(block(`Slide ${n}: ${s.title}`.trimEnd(), s.body)); };
 for (const page of pages) {
  if (page.slides.length) { if (page.loose) blocks.push(page.loose); page.slides.forEach(slide); }
  else if (pages.length > 1) {
   const lines = page.loose.split('\n');
   const title = page.heading && lines.includes(page.heading) ? page.heading : lines[0] ?? '';
   const at = lines.indexOf(title);
   slide({ title, body: lines.filter((_, index) => index !== at).join('\n') });
  } else if (page.loose) blocks.push(page.loose);
  if (page.extra) blocks.push(page.extra);
 }
 return { content: blocks.join('\n\n').replace(/\u0000/g, '').trim(), slides: n };
}
