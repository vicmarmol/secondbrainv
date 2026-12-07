/** Meeting transcripts in WebVTT (Zoom subtitles): pure rules for detection, clean text, title and session date. */
export const MAX_VTT_BYTES = 5 * 1024 * 1024;
/** The extension decides: Drive labels .vtt files with assorted MIME types. */
export const isVtt = (name: string) => /\.vtt$/i.test(name.trim());
/** A time mark is left roughly this often so what was said can be placed in the recording. */
export const MARK_EVERY_SECONDS = 300;
/** A single turn longer than this continues in a new paragraph (same speaker label), so fragments can end between paragraphs. */
export const TURN_BREAK_CHARS = 1500;

const TIMING = /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})\s+-->/;
function seconds(stamp: string) {
 const parts = stamp.replace(',', '.').split(':').map(Number);
 return parts.reduce((total, part) => total * 60 + part, 0);
}
const two = (n: number) => String(n).padStart(2, '0');
export const clock = (totalSeconds: number) => { const s = Math.floor(totalSeconds); return `[${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}]`; };
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: ' ', lrm: '', rlm: '', quot: '"' };
const plain = (text: string) => text.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot);/g, (_, name: string) => ENTITIES[name] ?? '').replace(/\s+/g, ' ').trim();
const VOICE = /^<v(?:\.[^\s>]*)*\s+([^>]+)>/i;
/** "Nombre: texto" at the start of a cue. Short, no sentence punctuation, not a bare number (so "10: 30" or a sentence with a colon is not a speaker). */
const PREFIX = /^([\p{L}\p{N}][^:<>[\]!?¿¡;,]{0,48}):(?:\s+(.*))?$/u;
function prefixOf(text: string): { name: string; text: string } | null {
 const prefix = PREFIX.exec(text);
 const name = prefix?.[1]?.trim() ?? '';
 return prefix && name && !/^\d+$/.test(name) && name.split(/\s+/).length <= 5 ? { name, text: (prefix[2] ?? '').trim() } : null;
}
function speakerOf(line: string, allowPrefix: boolean): { name: string | null; text: string } {
 const voice = VOICE.exec(line);
 if (voice?.[1]) return { name: voice[1].replace(/\s+/g, ' ').trim() || null, text: plain(line.slice(voice[0].length)) };
 const text = plain(line);
 return (allowPrefix ? prefixOf(text) : null) ?? { name: null, text };
}
const SENTENCE_END = /[.!?…]["»)]?$/;

/**
 * Clean text of a transcript: no header, NOTE blocks, cue numbers or timings; one paragraph per turn ("Ramón: …"),
 * consecutive cues of the same speaker joined, and a "[hh:mm:ss]" mark opening a paragraph about every five minutes.
 */
export function vttText(raw: string): string {
 const lines = raw.replace(/\u0000/g, '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
 const cues: { start: number; lines: string[] }[] = [];
 let cue: { start: number; lines: string[] } | null = null;
 lines.forEach((line, index) => {
  if (!line.trim()) { cue = null; return; }
  const timing = TIMING.exec(line);
  if (timing?.[1]) { cue = { start: seconds(timing[1]), lines: [] }; cues.push(cue); return; }
  // Outside a cue everything is structure: the WEBVTT header, NOTE/STYLE/REGION blocks and cue identifiers.
  if (!cue) return;
  // A cue number glued to the previous cue (no blank line between them).
  if (/^\d+$/.test(line.trim()) && TIMING.test(lines[index + 1] ?? '')) return;
  cue.lines.push(line.trim());
 });
 // "Nombre:" only names a speaker when the file labels its cues that way (Zoom does it on every cue);
 // in an unlabelled transcript a cue that happens to start with "Luego dice: …" is just speech.
 const spoken = cues.filter(c => c.lines.length);
 const labelled = spoken.filter(c => !VOICE.test(c.lines[0] ?? '') && prefixOf(plain(c.lines[0] ?? ''))).length;
 const usePrefix = labelled > 0 && labelled * 2 >= spoken.length;

 const paragraphs: string[] = [];
 let head = '', body = '', open = false, speaker: string | null = null, nextMark = MARK_EVERY_SECONDS;
 const flush = () => { if (open && body) paragraphs.push(head + body); open = false; head = ''; body = ''; };
 for (const { start, lines: payload } of spoken) {
  payload.forEach((line, index) => {
   const cueStart = index === 0;
   const said = speakerOf(line, usePrefix && cueStart);
   const name = said.name ?? speaker;
   if (!said.text) { if (name !== speaker) { flush(); speaker = name; } return; }
   const mark = cueStart && start >= nextMark;
   if (mark) nextMark = (Math.floor(start / MARK_EVERY_SECONDS) + 1) * MARK_EVERY_SECONDS;
   // A long turn moves to a new paragraph between cues, preferably where a sentence ends.
   const tooLong = cueStart && body.length >= TURN_BREAK_CHARS && (SENTENCE_END.test(body) || body.length >= TURN_BREAK_CHARS + 400);
   if (!open || mark || name !== speaker || tooLong) {
    flush();
    head = `${mark ? `${clock(start)}\n` : ''}${name ? `${name}: ` : ''}`; body = said.text; open = true;
   } else body += ` ${said.text}`;
   speaker = name;
  });
 }
 flush();
 return paragraphs.join('\n\n');
}

/** Bump when the cleaning rules change, so stored transcripts are read again on the next sync. */
export const VTT_RULES_VERSION = 2;
const ZOOM_NAME = /^GMT(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?![0-9])/;
/** Start of the session when the file keeps Zoom's name (GMT20261009-150347_Recording.cc.vtt); the time in the name is GMT. */
export function zoomSessionDate(name: string): Date | null {
 const match = ZOOM_NAME.exec(name.trim());
 if (!match) return null;
 const [y, mo, d, h, mi, s] = match.slice(1).map(Number) as [number, number, number, number, number, number];
 const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
 const valid = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
 return valid ? date : null;
}
/** "9 oct 2026, 17:03" in Spanish time. */
export function sessionLabel(date: Date): string {
 const parts = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
 const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
 return `${part('day')} ${part('month').replace('.', '')} ${part('year')}, ${part('hour').padStart(2, '0')}:${part('minute')}`;
}
/** Title and document date of a transcript: the session for Zoom names, else the file name and Drive's modification date. */
export function transcriptMeta(name: string, folder: string, modifiedTime: string): { title: string; date: string } {
 const session = zoomSessionDate(name);
 if (!session) return { title: name.trim().replace(/\.vtt$/i, '') || name, date: modifiedTime };
 return { title: ['Transcripción', folder.trim(), sessionLabel(session)].filter(Boolean).join(' · '), date: session.toISOString() };
}
