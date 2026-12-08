import { parseDocument } from 'htmlparser2';
import type { HtmlPage, HtmlSlide } from './html-slides';

/** Readable text of an HTML class deck: slides, titles, lists, tables, speaker notes, image alt text and text kept inside scripts; no menus, buttons, code or styles. */
type Node = ReturnType<typeof parseDocument>['children'][number];
type Element = Extract<Node, { attribs: Record<string, string> }>;
const isElement = (node: Node): node is Element => 'attribs' in node;
const kids = (node: Node | ReturnType<typeof parseDocument>): Node[] => 'children' in node ? node.children as Node[] : [];
const classes = (el: Element) => (el.attribs['class'] ?? '').toLowerCase().split(/\s+/).filter(Boolean);
const collapse = (text: string) => text.replace(/[\s\u00a0]+/g, ' ').trim();

const DROPPED = new Set(['script', 'style', 'noscript', 'template', 'nav', 'button', 'select', 'option', 'input', 'iframe', 'object', 'embed', 'head', 'link', 'meta', 'canvas', 'audio', 'video', 'defs', 'metadata', 'menu', 'title']);
const DROPPED_ROLES = new Set(['navigation', 'button', 'menubar', 'menu', 'toolbar', 'tablist', 'progressbar']);
const CHROME_CLASS = /^(nav|navbar|navigation|menu|controls?|progress|progress-bar|toolbar|pagination|pager|breadcrumbs?|slide-number|slide-menu|skip-link|btn|button|prev|next|arrows?|dots|indicators?|carousel-indicators|carousel-control|backgrounds|pause-overlay|speaker-notes-toggle)$|^(nav|navbar|menu|btn|carousel-control)-/;
const NOTES_CLASS = /^(notes?|speaker-?notes?|notas?|notas-ponente|presenter-?notes?)$/;
const NAV_WORDS = /^(siguiente|anterior|next|prev(ious)?|inicio|home|volver|atras|back|menu|[←→‹›«»<>▶◀⏮⏭]+)$/;
const BLOCKS = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'blockquote', 'pre', 'figure', 'figcaption', 'details', 'summary', 'address', 'hr', 'form', 'fieldset', 'textarea', 'text', 'body', 'html', 'title', 'desc', 'caption', 'center']);
const HEADING = /^h[1-6]$/;
/** Pure formatting stays glued to its word; any other inline element (a label next to its value) is a word boundary. */
const GLUED = new Set(['b', 'i', 'em', 'strong', 'u', 's', 'sub', 'sup', 'mark', 'small', 'code', 'abbr', 'font', 'tspan']);
const SLIDE_CLASS = /^(slide|step|swiper-slide|carousel-item|diapositiva|lamina)$/;

const isNotes = (el: Element) => classes(el).some(c => NOTES_CLASS.test(c));
const bare = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function rawText(node: Node): string { return 'data' in node && node.type === 'text' ? node.data : kids(node).map(rawText).join(''); }
function dropped(el: Element): boolean {
 if (isNotes(el)) return false;
 if (DROPPED.has(el.name) || DROPPED_ROLES.has((el.attribs['role'] ?? '').toLowerCase())) return true;
 if (classes(el).some(c => CHROME_CLASS.test(c))) return true;
 return el.name === 'a' && NAV_WORDS.test(bare(collapse(rawText(el))));
}

/** Lines of text of a subtree; `skip` leaves out elements rendered elsewhere (the slides). */
function lines(roots: Node[], skip?: Set<Node>): string[] {
 const out: string[] = [];
 let current = '';
 const flush = () => { const line = collapse(current); if (line) out.push(line); current = ''; };
 const walk = (node: Node) => {
  if (skip?.has(node)) return;
  if (!isElement(node)) { if (node.type === 'text' && 'data' in node) current += node.data; return; }
  if (dropped(node)) return;
  const name = node.name;
  if (name === 'br') { flush(); return; }
  if (name === 'img' || name === 'image') { const alt = collapse(node.attribs['alt'] ?? node.attribs['aria-label'] ?? ''); if (alt) current += ` [Imagen: ${alt}] `; return; }
  if (isNotes(node)) { flush(); const notes = lines(kids(node)); if (notes.length) out.push(`Notas: ${notes.join(' ')}`); return; }
  if (name === 'tr') { flush(); const cells = kids(node).filter(isElement).map(cell => lines([cell]).join(' ')).filter(Boolean); if (cells.length) out.push(cells.join(' | ')); return; }
  const isBlock = BLOCKS.has(name);
  const spaced = !isBlock && !GLUED.has(name);
  if (isBlock) flush(); else if (spaced) current += ' ';
  const start = out.length;
  kids(node).forEach(walk);
  if (isBlock) flush(); else if (spaced) current += ' ';
  if (name === 'li') { flush(); if (out.length > start) out[start] = `- ${out[start]}`; }
  // reveal.js also takes notes from an attribute.
  const attrNotes = collapse(node.attribs['data-notes'] ?? '');
  if (attrNotes) { flush(); out.push(`Notas: ${attrNotes}`); }
 };
 roots.forEach(walk);
 flush();
 return out;
}

function find(roots: Node[], test: (el: Element) => boolean, out: Element[] = []): Element[] {
 for (const node of roots) {
  if (!isElement(node)) continue;
  if (node.name === 'script' || node.name === 'style' || node.name === 'template') { if (test(node)) out.push(node); continue; }
  if (test(node)) out.push(node);
  find(kids(node), test, out);
 }
 return out;
}
const firstHeading = (roots: Node[]) => { const h = find(roots, el => HEADING.test(el.name) && !dropped(el))[0]; return h ? lines([h]).join(' ') : ''; };
function toSlide(el: Element): HtmlSlide {
 const all = lines([el]);
 const title = firstHeading([el]) || all[0] || '';
 const at = all.indexOf(title);
 return { title, body: all.filter((_, index) => index !== at).join('\n') };
}
/** Slide elements: explicit slide classes when there are several, else sibling-level <section>s; only the innermost ones (reveal.js nests vertical stacks). */
function slideElements(roots: Node[]): { elements: Element[]; explicit: boolean } {
 const leaves = (test: (el: Element) => boolean) => find(roots, el => test(el) && !dropped(el)).filter(el => find(kids(el), test).length === 0);
 const byClass = leaves(el => classes(el).some(c => SLIDE_CLASS.test(c)));
 if (byClass.length >= 2) return { elements: byClass, explicit: true };
 const sections = leaves(el => el.name === 'section');
 const reveal = find(roots, el => classes(el).includes('reveal')).length > 0;
 return sections.length >= 2 ? { elements: sections, explicit: reveal } : { elements: [], explicit: false };
}

const TEXT_KEYS = new Set('title titulo heading header subtitle subtitulo text texto content contenido body cuerpo bullets items puntos points notes notas note nota description descripcion caption label quote cita question pregunta answer respuesta name nombre summary resumen paragraph paragraphs parrafo parrafos list lista h1 h2 h3 p li alt html'.split(' '));
const TITLE_KEYS = new Set(['title', 'titulo', 'heading', 'header', 'h1', 'h2']);
const NOTE_KEYS = new Set(['notes', 'notas', 'note', 'nota']);
interface Found { key: string | null; value: string }
const ESCAPES: Record<string, string> = { n: '\n', t: ' ', r: '\n', b: '', f: '', v: '', 0: '' };
const unescape = (text: string) => text.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r?\n)|([\s\S]))/g, (_, a: string, b: string, c: string, nl: string, ch: string) => {
 const code = a ?? b ?? c;
 if (code) { try { return String.fromCodePoint(parseInt(code, 16)); } catch { return ''; } }
 return nl ? '' : ESCAPES[ch] ?? ch;
});
/** String literals of a script (or JSON) with the property name they belong to; comments are skipped, code is never returned. */
export function scriptStrings(code: string): Found[] {
 const out: Found[] = [];
 const stack: (string | null)[] = [];
 let pendingKey: string | null = null, prev = '', i = 0;
 const colonAfter = (from: number) => { let j = from; while (j < code.length && /\s/.test(code[j] ?? '')) j++; return code[j] === ':' && code[j + 1] !== ':' ? j : -1; };
 while (i < code.length) {
  const ch = code[i] ?? '';
  if (/\s/.test(ch)) { i++; continue; }
  if (ch === '/' && code[i + 1] === '/') { const end = code.indexOf('\n', i); i = end < 0 ? code.length : end; continue; }
  if (ch === '/' && code[i + 1] === '*') { const end = code.indexOf('*/', i + 2); i = end < 0 ? code.length : end + 2; continue; }
  if (ch === '"' || ch === "'" || ch === '`') {
   let j = i + 1, value = '', closed = false;
   while (j < code.length) {
    const c = code[j] ?? '';
    if (c === '\\') { value += c + (code[j + 1] ?? ''); j += 2; continue; }
    if (c === ch) { closed = true; break; }
    if (c === '\n' && ch !== '`') break;
    if (ch === '`' && c === '$' && code[j + 1] === '{') {
     let depth = 1; j += 2;
     while (j < code.length && depth > 0) { if (code[j] === '{') depth++; else if (code[j] === '}') depth--; j++; }
     value += ' '; continue;
    }
    value += c; j++;
   }
   if (!closed) { i++; prev = ch; continue; }
   const colon = colonAfter(j + 1);
   if (colon >= 0 && ch !== '`') { pendingKey = unescape(value); i = colon + 1; prev = ':'; continue; }
   const key = prev === ':' ? pendingKey : prev === '[' || prev === ',' ? stack.at(-1) ?? null : null;
   out.push({ key: key ? bare(key) : null, value: unescape(value) });
   i = j + 1; prev = '"'; continue;
  }
  const ident = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(code.slice(i, i + 80))?.[0];
  if (ident) {
   const colon = colonAfter(i + ident.length);
   if (colon >= 0) { pendingKey = ident; i = colon + 1; prev = ':'; } else { i += ident.length; prev = 'a'; }
   continue;
  }
  if (ch === '[') stack.push(prev === ':' ? pendingKey : null);
  else if (ch === '{') stack.push(null);
  else if (ch === ']' || ch === '}') stack.pop();
  prev = ch; i++;
 }
 return out;
}
const CLASS_WORD = /^[a-z0-9:_\-/[\].%!@#]+$/;
/** Text a person wrote, not a selector, path, class list or piece of code. A single word only counts under a text property (title: "Introducción"). */
export function readable(value: string, key: string | null): boolean {
 const v = collapse(value);
 if (v.length < 3 || !/\p{L}{2}/u.test(v)) return false;
 if (/^use (strict|client|server)$/.test(v)) return false;
 if (/[{}]|=>|===|!==|&&|\|\||;\s*$|\b(function|return|var|const|let)\b\s|^\s*[\w-]+\s*:\s*[^:;]+;/.test(v)) return false;
 const words = v.split(' ');
 if (words.length === 1) return key !== null && TEXT_KEYS.has(key) && !/^(https?:|data:|[./#])|\.(png|jpe?g|gif|svg|webp|css|js|html?|json|woff2?|ttf|mp[34]|pdf)$|[/\\=_]/i.test(v) && !/^[a-z]+([A-Z][a-z]+)+$/.test(v);
 return !(words.every(w => CLASS_WORD.test(w)) && words.some(w => /[-:\d_/[\]#.]/.test(w)));
}
const SCRIPT_TYPES = /^(|module|text\/babel|(text|application)\/(x-)?(java|ecma)script|application\/json)$/;
const TEMPLATE_TYPES = /template|text\/html|x-handlebars|x-mustache/;
/** A script counts as content only when a good part of it is readable text; libraries and glue code stay out. */
const MIN_TEXT_SHARE = 0.1;
function scriptTexts(code: string): Found[] {
 const found = scriptStrings(code).flatMap(({ key, value }): Found[] => {
  const text = /<[a-zA-Z/][^>]*>/.test(value) ? lines(parseDocument(value).children as Node[]).join('\n') : value.split('\n').map(collapse).filter(Boolean).join('\n');
  return text && text.split('\n').some(line => readable(line, key)) ? [{ key, value: text }] : [];
 });
 const share = found.reduce((total, f) => total + f.value.length, 0) / Math.max(code.length, 1);
 return share >= MIN_TEXT_SHARE ? found : [];
}

/** Embedded base64 images are binary weight, not slide content; discard their payloads before parsing while preserving tags and alt text. */
const EMBEDDED_IMAGE = /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\t\r\n ]*/gi;
export const discardEmbeddedImages = (raw: string) => raw.replace(EMBEDDED_IMAGE, '');

/** Parses one HTML file. Never throws on broken markup: the parser is forgiving and whatever text exists is returned. */
export function htmlPage(raw: string): HtmlPage {
 const document = parseDocument(discardEmbeddedImages(raw.replace(/\u0000/g, '').replace(/^\uFEFF/, '')));
 const roots = document.children as Node[];
 const titleElement = find(roots, el => el.name === 'title')[0];
 const title = titleElement && !find(roots, el => el.name === 'svg' && find(kids(el), inner => inner === titleElement).length > 0).length ? collapse(rawText(titleElement)) || null : null;
 const { elements, explicit } = slideElements(roots);
 const slides = elements.map(toSlide);
 // Around explicit slides there is only page chrome; around plain <section>s there may be real content.
 const loose = elements.length ? (explicit ? [] : lines(roots, new Set<Node>(elements))) : lines(roots);

 const seen = bare(collapse([...loose, ...slides.flatMap(s => [s.title, s.body])].join(' ')));
 const fresh = (text: string) => !seen.includes(bare(collapse(text)));
 const extra: string[] = [];
 const fromScripts: HtmlSlide[] = [];
 for (const script of find(roots, el => el.name === 'script')) {
  const type = (script.attribs['type'] ?? '').toLowerCase().trim();
  const code = rawText(script);
  if (!code.trim()) continue;
  if (TEMPLATE_TYPES.test(type)) { extra.push(...lines(parseDocument(code).children as Node[]).filter(fresh)); continue; }
  if (!SCRIPT_TYPES.test(type)) continue;
  const texts = scriptTexts(code).filter(f => fresh(f.value));
  // An array of slide objects ({ title, bullets, notes }) becomes slides when the page itself has none.
  const titled = texts.filter(f => f.key && TITLE_KEYS.has(f.key)).length;
  if (!slides.length && titled >= 2) {
   let current: HtmlSlide | null = null;
   for (const { key, value } of texts) {
    const text = key && NOTE_KEYS.has(key) ? `Notas: ${value}` : value;
    if (key && TITLE_KEYS.has(key)) { current = { title: collapse(value), body: '' }; fromScripts.push(current); }
    else if (current) current.body = [current.body, text].filter(Boolean).join('\n');
    else extra.push(text);
   }
  } else extra.push(...texts.map(({ key, value }) => key && NOTE_KEYS.has(key) ? `Notas: ${value}` : value));
 }
 const unique = [...new Set(extra)];
 return { title, heading: firstHeading(roots) || null, slides: slides.length ? slides : fromScripts, loose: loose.join('\n'), extra: unique.join('\n') };
}

/** Text of a downloaded HTML file, honouring a declared non-UTF-8 charset (old exports are often windows-1252). */
export function decodeHtml(bytes: ArrayBuffer): string {
 const utf8 = new TextDecoder().decode(bytes);
 const charset = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(utf8.slice(0, 4096))?.[1]?.toLowerCase();
 if (!charset || charset === 'utf-8' || charset === 'utf8') return utf8;
 try { return new TextDecoder(charset).decode(bytes); } catch { return utf8; }
}
