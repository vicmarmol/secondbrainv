import { z } from 'zod';
import { CALENDAR_ID_PATTERN } from './calendar-calendars';
import { TIME_ZONE, type EventDetails } from './calendar-events';
import { addDays, agendaRange, dayLabel } from './chat-agenda';
import { HOUR, NOT_A_CLOCK, clean, dayPartsIn, freeDuration } from './chat-free';

/** Creating Google Calendar events from the chat: pure rules. The app only writes what the user said; nothing here calls Google. */

/** End proposed when the user gives a start and no end. */
export const DEFAULT_EVENT_MINUTES = 60;
export const MAX_GUESTS = 20;
export const MAX_CANDIDATES = 5;
const MAX_REQUEST_CHARS = 600;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface GuestCandidate { email: string; name: string | null; events: number }
/** Someone the user named: with the email they gave, or with the emails found among the attendees of their own events. */
export interface DraftPerson { name: string; email: string | null; candidates: GuestCandidate[] }
/** One of several timed events created together from a single draft. */
export interface DraftEvent { date: string; start: string; end: string }
/** A draft never lists more events than this. */
export const MAX_DRAFT_EVENTS = 14;
export interface EventDraft {
 title: string;
 /** First day ("2026-12-10"), or null when the message names no date. */
 date: string | null;
 /** Last day of an all-day event of several days; otherwise the same as `date`. */
 endDate: string | null;
 allDay: boolean;
 /** "18:30" in Spain; null for all-day events. */
 start: string | null; end: string | null;
 /** The user gave no end: one hour is proposed. */
 endProposed: boolean;
 /** The user gave no hour at all: "todo el día" is proposed, never an invented hour. */
 timeMissing: boolean;
 /** "por la tarde" taken as its hours (16:00–20:00). */
 part: string | null;
 location: string | null; description: string | null;
 people: DraftPerson[];
 calendars: { id: string; label: string }[];
 calendarId: string | null;
 /**
  * Several timed events with this title and calendar, shown as one list and created together with one confirmation
  * (the sessions or the walk proposed by an alert). Absent for the single event the chat drafts from a message.
  */
 events?: DraftEvent[] | undefined;
}
export type EventIntent = { kind: 'none' } | { kind: 'unsupported'; message: string } | { kind: 'draft'; draft: EventDraft };

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Action verbs that ask to create ("crea", "¿me creas…?", "¿puedes apuntarme…?"), never the nouns "mi agenda", "el programa", "la reserva". */
const VERB = /(?<!\b(?:mi|mis|tu|tus|su|sus|el|la|los|las|un|una|de|del|en) )\b(?:cre(?:a|as|ar|ame|arme)|anad(?:e|es|ir|eme|irme)|agend(?:a|as|ar|ame|arme)|program(?:a|as|ar|ame|arme)|bloque(?:a|as|ar|ame|arme)|reserv(?:a|as|ar|ame|arme)|apunt(?:a|as|ar|ame|arme)|pon|pones|poner|ponme|ponerme|mete|metes|meter|meteme|meterme|organiza|organizas|organizar|convoca|convocas|convocar)\b/;
const NOT_AN_EVENT = /\b(notion|drive|nota|notas|guarda|guardame|guardar)\b/;
const ASKING = /^(que|cuando|cual|cuales|quien|donde|como|cuanto|cuantos|cuantas|tengo|hay|estoy|puedo|resume|resumeme|busca|buscame|dime|explica|explicame)\b/;
const CLOCK = new RegExp(`\\b(?:a|sobre|hacia) (?:eso de )?las? ${HOUR}`);
/**
 * Whether a message is worth asking the interpreter about creating an event. The signal is the action verb, not the
 * question marks: "¿me creas un evento mañana a las 10?" asks to create as much as "crea un evento mañana a las 10".
 * Without a verb, only a statement with a day and an hour counts ("cena el sábado a las 21"); questions that consult
 * ("¿qué tengo mañana?", "¿tengo hueco el jueves?") never do.
 */
export function looksLikeEventRequest(message: string, now: Date): boolean {
 if (message.length > MAX_REQUEST_CHARS) return false;
 const text = clean(message.replace(EMAIL, ' '));
 if (!text || ASKING.test(text) || NOT_AN_EVENT.test(text)) return false;
 const hasDate = agendaRange(text, now, { future: true }) !== null;
 const hasClock = CLOCK.test(text) || /\btodo el dia\b/.test(text);
 if (VERB.test(text)) return hasDate || hasClock || /\b(evento|cita|reunion|calendario)\b/.test(text);
 return !/[?¿]/.test(message) && hasDate && hasClock;
}

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const LAST_MINUTE = 23 * 60 + 59;
export type DraftTimes = Pick<EventDraft, 'allDay' | 'start' | 'end' | 'endProposed' | 'timeMissing' | 'part'>;
/**
 * The hours a message gives, read in code: "a las 18:30", "de 10 a 12", "todo el día", "por la tarde".
 * Hours from 1 to 7 are taken as afternoon unless it says "de la mañana". Without any hour, "todo el día" is proposed.
 */
export function eventTimes(message: string): DraftTimes {
 const text = clean(message.replace(EMAIL, ' '));
 const none = { allDay: true, start: null, end: null, endProposed: false, timeMissing: false, part: null };
 if (/\btodo el dia\b/.test(text)) return none;
 const early = /\bde la (manana|madrugada)\b/.test(text), late = /\bde la (tarde|noche)\b|\bpm\b/.test(text);
 const at = (hour: string | undefined, minute: string | undefined) => {
  const h = Number(hour), m = Number(minute ?? 0);
  if (!Number.isInteger(h) || h > 23 || m > 59) return null;
  return ((late && h < 12) || (!early && h >= 1 && h <= 7) ? h + 12 : h) * 60 + m;
 };
 const span = new RegExp(`\\bentre (?:las? )?${HOUR} y (?:las? )?${HOUR}${NOT_A_CLOCK}`).exec(text) ?? new RegExp(`\\b(?:de|desde) (?:las? )?${HOUR} (?:a|hasta) (?:las? )?${HOUR}${NOT_A_CLOCK}`).exec(text);
 if (span) {
  const from = at(span[1], span[2]); let to = at(span[3], span[4]);
  if (from !== null && to !== null && to <= from && to < 12 * 60) to += 12 * 60;
  if (from !== null && to !== null && to > from) return { ...none, allDay: false, start: hhmm(from), end: hhmm(to) };
 }
 const clock = CLOCK.exec(text);
 const start = clock ? at(clock[1], clock[2]) : null;
 if (start !== null) {
  const asked = freeDuration(message.replace(EMAIL, ' '));
  return { ...none, allDay: false, start: hhmm(start), end: hhmm(Math.min(start + (asked ?? DEFAULT_EVENT_MINUTES), LAST_MINUTE)), endProposed: asked === null };
 }
 const part = dayPartsIn(text)[0];
 if (part) return { ...none, allDay: false, start: hhmm(part.from), end: hhmm(Math.min(part.to, LAST_MINUTE)), part: `${part.label} (${hhmm(part.from)}–${hhmm(Math.min(part.to, LAST_MINUTE))})` };
 return { ...none, timeMissing: true };
}

const words = (text: string) => normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
/** A title is only accepted when every one of its words is in the user's message; otherwise the user writes it. */
export function ownWordsTitle(message: string, proposed: string | null | undefined): string {
 const title = (proposed ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
 const said = new Set(words(message));
 const used = words(title);
 if (!used.length || !used.every(word => said.has(word))) return '';
 return title.charAt(0).toUpperCase() + title.slice(1);
}
/** The piece of the message a proposal copies, with the user's own spelling; null when it is not in the message. */
export function verbatim(message: string, proposed: string | null | undefined): string | null {
 const wanted = (proposed ?? '').trim();
 if (!wanted) return null;
 const at = message.toLowerCase().indexOf(wanted.toLowerCase());
 return at < 0 ? null : message.slice(at, at + wanted.length).trim() || null;
}
export const emailsIn = (message: string) => [...new Set((message.match(EMAIL) ?? []).map(email => email.toLowerCase()))];
export const validEmail = (email: string) => z.string().email().max(254).safeParse(email.trim()).success;

/**
 * Emails a name may be, from the attendees of the user's own indexed events: every word of the name must start a word
 * of the attendee's name or of their address. Ordered by how many events they appear in. Never completes or invents one.
 */
export function guestCandidates(name: string, events: EventDetails['attendees'][], exclude: string[] = []): GuestCandidate[] {
 const wanted = words(name).filter(word => word.length >= 2);
 if (!wanted.length) return [];
 const skip = new Set(exclude.map(email => email.toLowerCase()));
 const found = new Map<string, GuestCandidate>();
 for (const attendees of events) {
  const counted = new Set<string>();
  for (const attendee of attendees) {
   const email = attendee.email?.toLowerCase();
   if (!email || skip.has(email) || counted.has(email)) continue;
   const tokens = words(`${attendee.name} ${email.split('@')[0] ?? ''}`);
   if (!wanted.every(word => tokens.some(token => token.startsWith(word)))) continue;
   counted.add(email);
   const known = found.get(email);
   const shown = attendee.name && attendee.name.toLowerCase() !== email ? attendee.name : null;
   found.set(email, { email, name: known?.name ?? shown, events: (known?.events ?? 0) + 1 });
  }
 }
 return [...found.values()].sort((a, b) => b.events - a.events || a.email.localeCompare(b.email)).slice(0, MAX_CANDIDATES);
}
/** "¿Laura es laura@x.com? Aparece en 3 eventos" */
export const candidateQuestion = (name: string, candidate: GuestCandidate) => `¿${name} es ${candidate.email}? Aparece en ${candidate.events} ${candidate.events === 1 ? 'evento' : 'eventos'}.`;

/** What the interpreter may propose; everything is checked against the message before it reaches the draft. */
export const eventProposalSchema = z.object({
 event: z.boolean(), title: z.string().nullable(), location: z.string().nullable(), description: z.string().nullable(), calendar: z.string().nullable(),
 people: z.array(z.object({ name: z.string().nullable(), email: z.string().nullable() })).max(MAX_GUESTS),
});
export type EventProposal = z.infer<typeof eventProposalSchema>;
/** The draft for a message: dates and hours read in code, and only the user's own words in every text field. */
export function buildDraft(message: string, proposal: EventProposal, now: Date, calendars: { id: string; label: string }[], candidatesFor: (name: string) => GuestCandidate[]): EventDraft {
 const location = verbatim(message, proposal.location);
 const description = verbatim(message, proposal.description);
 // The place and the addresses are left out before reading dates and hours ("Calle Colón 20", "ana21@x.com").
 let rest = message.replace(EMAIL, ' ');
 if (location) rest = rest.replace(location, ' ');
 const times = eventTimes(rest);
 const range = agendaRange(rest, now, { future: true });
 const given = emailsIn(message);
 const people: DraftPerson[] = [];
 for (const person of proposal.people) {
  const email = person.email && given.includes(person.email.trim().toLowerCase()) ? person.email.trim().toLowerCase() : null;
  const name = verbatim(message, person.name);
  if (email) { if (!people.some(p => p.email === email)) people.push({ name: name && !name.includes('@') ? name : email, email, candidates: [] }); }
  else if (name && !name.includes('@') && !people.some(p => normalize(p.name) === normalize(name))) people.push({ name, email: null, candidates: candidatesFor(name) });
 }
 // An address the user wrote is always a guest, also when the interpreter missed it.
 for (const email of given) if (!people.some(p => p.email === email)) people.push({ name: email, email, candidates: [] });
 const wanted = normalize(proposal.calendar ?? '').trim();
 const named = wanted ? calendars.filter(c => normalize(c.label).includes(wanted)) : [];
 return {
  title: ownWordsTitle(message, proposal.title), date: range?.from ?? null, endDate: range ? (times.allDay ? range.to : range.from) : null, ...times,
  location, description, people: people.slice(0, MAX_GUESTS), calendars,
  calendarId: calendars.length === 1 ? calendars[0]!.id : named.length === 1 ? named[0]!.id : null,
 };
}

export const createEventSchema = z.object({
 calendarId: z.string().regex(CALENDAR_ID_PATTERN), title: z.string().trim().min(1).max(200),
 date: z.string().regex(DAY), endDate: z.string().regex(DAY).nullable(), allDay: z.boolean(),
 start: z.string().regex(TIME).nullable(), end: z.string().regex(TIME).nullable(),
 location: z.string().trim().max(500).nullable(), description: z.string().trim().max(8000).nullable(),
 /** Only addresses the user confirmed in the draft; an empty list sends no invitation. */
 guests: z.array(z.string().trim().toLowerCase().email().max(254)).max(MAX_GUESTS),
});
export type CreateEventInput = z.infer<typeof createEventSchema>;
/** Why a draft cannot be created yet, in the user's words; null when it can. */
export function draftProblem(input: Pick<CreateEventInput, 'title' | 'date' | 'endDate' | 'allDay' | 'start' | 'end'> | { title: string; date: string | null; endDate: string | null; allDay: boolean; start: string | null; end: string | null }): string | null {
 if (!input.title.trim()) return 'Falta el título.';
 if (!input.date || !DAY.test(input.date)) return 'Falta la fecha.';
 if (input.allDay) return input.endDate && input.endDate < input.date ? 'El último día no puede ser anterior al primero.' : null;
 if (!input.start || !input.end || !TIME.test(input.start) || !TIME.test(input.end)) return 'Faltan la hora de inicio y la de fin.';
 return input.end <= input.start ? 'La hora de fin debe ser posterior a la de inicio.' : null;
}
/** What is sent to Google to create the event. Hours are Spain's; an all-day end is exclusive, as Google expects. */
export function eventBody(input: CreateEventInput): Record<string, unknown> {
 const problem = draftProblem(input);
 if (problem) throw new Error(problem);
 const when = input.allDay
  ? { start: { date: input.date }, end: { date: addDays(input.endDate ?? input.date, 1) } }
  : { start: { dateTime: `${input.date}T${input.start}:00`, timeZone: TIME_ZONE }, end: { dateTime: `${input.date}T${input.end}:00`, timeZone: TIME_ZONE } };
 return {
  summary: input.title.trim(), ...when,
  ...(input.location ? { location: input.location } : {}), ...(input.description ? { description: input.description } : {}),
  ...(input.guests.length ? { attendees: input.guests.map(email => ({ email })) } : {}),
 };
}
/** Google only emails guests when asked to, and only when there are guests. */
export const sendUpdates = (input: Pick<CreateEventInput, 'guests'>) => input.guests.length ? 'all' : 'none';
/** "jueves, 10 de diciembre de 2026 · 18:30–19:30", always with the weekday. */
export function draftWhen(input: { date: string | null; endDate: string | null; allDay: boolean; start: string | null; end: string | null }): string {
 if (!input.date) return 'Sin fecha';
 if (input.allDay) return input.endDate && input.endDate > input.date ? `Del ${dayLabel(input.date)} al ${dayLabel(input.endDate)} · todo el día` : `${dayLabel(input.date)} · todo el día`;
 return `${dayLabel(input.date)} · ${input.start ?? '--:--'}–${input.end ?? '--:--'}`;
}

/** What the one confirmation of a draft with several events sends: the same title and calendar for each of them. */
export const createEventsSchema = z.object({
 calendarId: z.string().regex(CALENDAR_ID_PATTERN), title: z.string().trim().min(1).max(200),
 events: z.array(z.object({ date: z.string().regex(DAY), start: z.string().regex(TIME), end: z.string().regex(TIME) })).min(1).max(MAX_DRAFT_EVENTS),
});
export type CreateEventsInput = z.infer<typeof createEventsSchema>;
/** "1 h", "45 min", "1 h 30 min". */
export function durationText(start: string, end: string): string {
 const minutes = minutesOf(end) - minutesOf(start);
 if (!(minutes > 0)) return '';
 const h = Math.floor(minutes / 60), m = minutes % 60;
 return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}
const shortDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
/** One line of the list of a draft with several events: day, hours and length («viernes, 11 de diciembre · 18:00–19:00 · 1 h»). */
export const draftEventLine = (event: DraftEvent) => [DAY.test(event.date) ? shortDay.format(new Date(`${event.date}T12:00:00Z`)) : 'Sin fecha', `${event.start}–${event.end}`, durationText(event.start, event.end)].filter(Boolean).join(' · ');
