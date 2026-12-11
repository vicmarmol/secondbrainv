import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CalendarPlus, Pencil, X, AlertTriangle, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useServerFn } from '@tanstack/react-start';
import { createEventFromDraft, createEventsFromDraft, eventDraftConflicts, type EventDraft } from '@/services/event-draft';
import { candidateQuestion, draftEventLine, draftProblem, draftWhen, validEmail, MAX_GUESTS, type DraftEvent } from '@/lib/event-draft';
import { discardDraft } from '@/services';
import type { ChatAction, EventAction } from '@/lib/chat-action';

/** Someone named in the draft: invited (with a confirmed address), only mentioned in the title, or still to decide. */
type Person = { name: string; email: string; status: 'pending' | 'invite' | 'mention'; candidates: EventDraft['people'][number]['candidates'] };

/** Draft of a Google Calendar event inside its conversation message: nothing is created, and no invitation is sent, until the user confirms. */
export function EventDraftCard({ messageId, action, onResult }: { messageId: string; action: EventAction; onResult: (action: ChatAction) => void }) {
 const draft: EventDraft = action.draft;
 const create = useServerFn(createEventFromDraft);
 const check = useServerFn(eventDraftConflicts);
 const checkRef = useRef(check);
 checkRef.current = check;
 const [title, setTitle] = useState(draft.title);
 const [date, setDate] = useState(draft.date ?? '');
 const [endDate, setEndDate] = useState(draft.endDate ?? draft.date ?? '');
 const [allDay, setAllDay] = useState(draft.allDay);
 const [start, setStart] = useState(draft.start ?? '');
 const [end, setEnd] = useState(draft.end ?? '');
 const [location, setLocation] = useState(draft.location ?? '');
 const [description, setDescription] = useState(draft.description ?? '');
 const [calendarId, setCalendarId] = useState(draft.calendarId ?? '');
 const [people, setPeople] = useState<Person[]>(draft.people.map(p => ({ name: p.name, email: p.email ?? '', status: p.email ? 'invite' : 'pending', candidates: p.candidates })));
 const [typed, setTyped] = useState<Record<number, string>>({});
 const [extra, setExtra] = useState('');
 const [editing, setEditing] = useState(!draft.title || !draft.date);
 const [touched, setTouched] = useState(false);
 const [busy, setBusy] = useState(false);
 const [conflicts, setConflicts] = useState<string[]>([]);

 const when = { date: date || null, endDate: allDay ? endDate || date || null : date || null, allDay, start: allDay ? null : start || null, end: allDay ? null : end || null };
 const problem = draftProblem({ title, ...when });
 const guests = people.filter(p => p.status === 'invite' && validEmail(p.email)).map(p => p.email.trim().toLowerCase());
 const undecided = people.filter(p => p.status === 'pending');
 const calendar = draft.calendars.find(c => c.id === calendarId);
 const ready = !problem && !!calendar;

 useEffect(() => {
  if (allDay || !date || !start || !end || end <= start) { setConflicts([]); return; }
  let alive = true;
  const timer = window.setTimeout(() => { checkRef.current({ data: { date, start, end } }).then(r => { if (alive) setConflicts(r.conflicts); }).catch(() => { if (alive) setConflicts([]); }); }, 300);
  return () => { alive = false; window.clearTimeout(timer); };
 }, [allDay, date, start, end]);

 const setPerson = (index: number, change: Partial<Person>) => setPeople(list => list.map((p, i) => i === index ? { ...p, ...change } : p));
 function mention(index: number) {
  const person = people[index];
  if (!person) return;
  // Someone who is only mentioned stays in the title and receives nothing.
  if (!person.name.includes('@') && !title.toLowerCase().includes(person.name.toLowerCase())) setTitle(t => `${t.trim()} con ${person.name}`.trim());
  setPerson(index, { status: 'mention', email: '' });
 }
 function invite(index: number, email: string) {
  if (!validEmail(email)) { toast.error('Escribe un correo válido.'); return; }
  setPerson(index, { status: 'invite', email: email.trim().toLowerCase() });
 }
 function addGuest() {
  if (!validEmail(extra)) { toast.error('Escribe un correo válido.'); return; }
  const email = extra.trim().toLowerCase();
  if (!people.some(p => p.email === email)) setPeople(list => [...list, { name: email, email, status: 'invite' as const, candidates: [] }].slice(0, MAX_GUESTS));
  setExtra('');
 }
 async function confirm(withGuests: boolean) {
  if (!ready || !calendar || !when.date) return;
  setBusy(true);
  try {
   const { action: next } = await create({ data: { messageId, event: { calendarId: calendar.id, title: title.trim(), date: when.date, endDate: when.endDate, allDay, start: when.start, end: when.end, location: location.trim() || null, description: description.trim() || null, guests: withGuests ? guests : [] } } });
   onResult(next);
   if (next.status === 'done') toast.success(next.type === 'event' && next.result?.guests.length ? 'Evento creado e invitaciones enviadas.' : 'Evento creado en Google Calendar.');
  } catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }

 async function discard() {
  setBusy(true);
  try { onResult(await discardDraft(messageId, action)); }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }

 return <section className="save-draft" aria-label="Borrador de evento">
  <div className="save-draft-head"><strong>Borrador de evento</strong><span className="text-xs text-muted-foreground">No se crea nada hasta que lo confirmes.</span></div>
  <label className="save-field"><span>Calendario</span><select value={calendarId} onChange={e => setCalendarId(e.target.value)} disabled={busy}><option value="">Elige un calendario…</option>{draft.calendars.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
  {editing ? <>
   <label className="save-field"><span>Título</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder="Escribe el título"/></label>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="save-field"><span>{allDay ? 'Primer día' : 'Fecha'}</span><input type="date" value={date} onChange={e => { setDate(e.target.value); if (!allDay || endDate < e.target.value) setEndDate(e.target.value); setTouched(true); }}/></label>
    {allDay && <label className="save-field"><span>Último día</span><input type="date" value={endDate} min={date} onChange={e => { setEndDate(e.target.value); setTouched(true); }}/></label>}
   </div>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allDay} onChange={e => { setAllDay(e.target.checked); setTouched(true); }}/>Todo el día</label>
   {!allDay && <div className="grid gap-2 sm:grid-cols-2">
    <label className="save-field"><span>Hora de inicio</span><input type="time" value={start} onChange={e => { setStart(e.target.value); setTouched(true); }}/></label>
    <label className="save-field"><span>Hora de fin</span><input type="time" value={end} onChange={e => { setEnd(e.target.value); setTouched(true); }}/></label>
   </div>}
   <label className="save-field"><span>Lugar o dirección (opcional)</span><input value={location} onChange={e => setLocation(e.target.value)} maxLength={500}/></label>
   <label className="save-field"><span>Descripción (opcional)</span><textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} maxLength={8000}/></label>
   <div className="save-field"><span>Añadir invitado (correo)</span><div className="flex gap-2"><input type="email" aria-label="Correo del invitado" value={extra} onChange={e => setExtra(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addGuest(); } }}/><Button type="button" size="sm" variant="outline" onClick={addGuest}>Añadir</Button></div></div>
  </> : <div className="save-preview">
   <p className="font-medium">{title || 'Sin título'}</p>
   <p className="text-sm font-medium">{draftWhen(when)}</p>
   {location && <p className="text-sm break-words"><span className="text-muted-foreground">Lugar: </span>{location}</p>}
   {description && <p className="whitespace-pre-wrap text-sm break-words"><span className="text-muted-foreground">Descripción: </span>{description}</p>}
  </div>}
  {!touched && draft.timeMissing && allDay && <p className="text-xs text-muted-foreground">No has dicho hora: propongo «todo el día». Pulsa Editar si quieres ponerle una hora.</p>}
  {!touched && draft.endProposed && !allDay && <p className="text-xs text-muted-foreground">No has dicho hora de fin: propongo 1 hora. Pulsa Editar para cambiarla.</p>}
  {!touched && draft.part && !allDay && <p className="text-xs text-muted-foreground">He tomado «{draft.part.split(' (')[0]}» como {draft.part.split(' (')[1]?.replace(')', '')}. Pulsa Editar para cambiarlo.</p>}
  {conflicts.length > 0 && <p className="flex items-start gap-2 text-sm" role="status"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-primary"/><span className="min-w-0 break-words">Coincide con: {conflicts.join('; ')}. Puedes crearlo igualmente.</span></p>}
  {people.length > 0 && <div className="grid gap-2" aria-label="Invitados">
   <span className="text-xs text-muted-foreground">Invitados</span>
   {people.map((person, index) => <div key={`${person.name}-${index}`} className="save-preview text-sm">
    {person.status === 'invite' ? <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-all">{person.name !== person.email ? `${person.name} · ` : ''}{person.email}</span><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => mention(index)}>No invitar</Button></div>
    : person.status === 'mention' ? <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words">{person.name}: no se le invita{person.name.includes('@') ? '' : '; aparece en el título'}.</span><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPerson(index, { status: 'pending' })}>Cambiar</Button></div>
    : <>
     {person.candidates.length === 1 && person.candidates[0] ? <p className="break-words">{candidateQuestion(person.name, person.candidates[0])}</p>
      : person.candidates.length > 1 ? <p>¿Quién es {person.name}? Elige su correo:</p>
      : <p className="break-words">No encuentro a {person.name} entre los asistentes de tus eventos. Escribe su correo para invitarle.</p>}
     <div className="flex flex-wrap gap-2">{person.candidates.map(c => <Button key={c.email} type="button" size="sm" variant="outline" className="h-auto min-w-0 whitespace-normal break-all text-left" disabled={busy} onClick={() => invite(index, c.email)}>{person.candidates.length === 1 ? 'Sí, invitar' : `${c.email}${c.name ? ` · ${c.name}` : ''} · ${c.events} ${c.events === 1 ? 'evento' : 'eventos'}`}</Button>)}</div>
     <div className="flex flex-wrap gap-2"><input type="email" className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm" aria-label={`Correo de ${person.name}`} placeholder={person.candidates.length ? 'Otro correo…' : 'correo@ejemplo.com'} value={typed[index] ?? ''} onChange={e => setTyped(t => ({ ...t, [index]: e.target.value }))}/><Button type="button" size="sm" variant="outline" disabled={busy || !(typed[index] ?? '').trim()} onClick={() => invite(index, typed[index] ?? '')}>Invitar</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => mention(index)}>No invitar, solo mencionar</Button></div>
    </>}
   </div>)}
  </div>}
  {guests.length > 0 && <p className="flex items-start gap-2 text-sm font-medium" role="alert"><Mail size={15} className="mt-0.5 shrink-0 text-primary"/><span className="min-w-0 break-all">Al guardar, Google enviará una invitación por correo a: {guests.join(', ')}</span></p>}
  {undecided.length > 0 && <p className="text-xs text-muted-foreground">Falta decidir si invitas a {undecided.map(p => p.name).join(', ')}.</p>}
  {problem && <p className="text-xs text-muted-foreground">{problem}</p>}
  {!problem && !calendar && <p className="text-xs text-muted-foreground">Elige en qué calendario se crea.</p>}
  {action.status === 'failed' && <p className="draft-error" role="alert">{action.error ?? 'No se ha podido crear el evento. No se ha creado nada.'}</p>}
  <div className="flex flex-wrap gap-2">
   {guests.length > 0 ? <>
    <Button size="sm" onClick={() => confirm(true)} disabled={!ready || busy || undecided.length > 0}><Mail/>{busy ? 'Creando…' : 'Crear y enviar invitaciones'}</Button>
    <Button size="sm" variant="outline" onClick={() => confirm(false)} disabled={!ready || busy}><CalendarPlus/>Crear sin invitar a nadie</Button>
   </> : <Button size="sm" onClick={() => confirm(false)} disabled={!ready || busy || undecided.length > 0}><CalendarPlus/>{busy ? 'Guardando…' : 'Guardar'}</Button>}
   <Button size="sm" variant="outline" onClick={() => setEditing(v => !v)} disabled={busy}><Pencil/>{editing ? 'Ver borrador' : 'Editar'}</Button>
   <Button size="sm" variant="ghost" onClick={discard} disabled={busy}><X/>Descartar</Button>
  </div>
 </section>;
}

/**
 * Draft that lists several events with one title and one calendar (the sessions or the walk an alert proposed):
 * a single confirmation creates them all, and nothing is created before it.
 */
export function EventsDraftCard({ messageId, action, onResult }: { messageId: string; action: EventAction; onResult: (action: ChatAction) => void }) {
 const draft: EventDraft = action.draft;
 const create = useServerFn(createEventsFromDraft);
 const [title, setTitle] = useState(draft.title);
 const [calendarId, setCalendarId] = useState(draft.calendarId ?? '');
 const [events, setEvents] = useState<DraftEvent[]>(draft.events ?? []);
 const [editing, setEditing] = useState(false);
 const [busy, setBusy] = useState(false);
 const calendar = draft.calendars.find(c => c.id === calendarId);
 const problem = events.length === 0 ? 'No queda ningún evento en el borrador.' : events.map(event => draftProblem({ title, date: event.date, endDate: event.date, allDay: false, start: event.start, end: event.end })).find(Boolean) ?? null;
 const ready = !problem && !!calendar;
 const count = events.length === 1 ? '1 evento' : `${events.length} eventos`;
 const patch = (index: number, change: Partial<DraftEvent>) => setEvents(list => list.map((event, i) => i === index ? { ...event, ...change } : event));

 async function confirm() {
  if (!ready || !calendar) return;
  setBusy(true);
  try {
   const { action: next } = await create({ data: { messageId, draft: { calendarId: calendar.id, title: title.trim(), events } } });
   onResult(next);
   if (next.status === 'done') toast.success(events.length === 1 ? 'Evento creado en Google Calendar.' : 'Eventos creados en Google Calendar.');
  } catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }
 async function discard() {
  setBusy(true);
  try { onResult(await discardDraft(messageId, action)); }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }

 return <section className="save-draft" aria-label="Borrador de eventos">
  <div className="save-draft-head"><strong>{events.length === 1 ? 'Borrador de evento' : `Borrador de ${count}`}</strong><span className="text-xs text-muted-foreground">No se crea nada hasta que lo confirmes.</span></div>
  <label className="save-field"><span>Calendario</span><select value={calendarId} onChange={e => setCalendarId(e.target.value)} disabled={busy}><option value="">Elige un calendario…</option>{draft.calendars.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
  {editing ? <>
   <label className="save-field"><span>Título</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder="Escribe el título"/></label>
   <ul className="draft-events-edit" aria-label="Eventos del borrador">{events.map((event, index) => <li key={index}>
    <label className="save-field"><span>Fecha</span><input type="date" value={event.date} onChange={e => patch(index, { date: e.target.value })}/></label>
    <label className="save-field"><span>Inicio</span><input type="time" value={event.start} onChange={e => patch(index, { start: e.target.value })}/></label>
    <label className="save-field"><span>Fin</span><input type="time" value={event.end} onChange={e => patch(index, { end: e.target.value })}/></label>
    <Button type="button" size="icon" variant="ghost" disabled={busy} aria-label={`Quitar el evento ${index + 1}`} title="Quitar este evento" onClick={() => setEvents(list => list.filter((_, i) => i !== index))}><X/></Button>
   </li>)}</ul>
  </> : <div className="save-preview">
   <p className="font-medium">{title || 'Sin título'}</p>
   <ul className="draft-events" aria-label="Eventos del borrador">{events.map((event, index) => <li key={index}>{draftEventLine(event)}</li>)}</ul>
  </div>}
  {problem && <p className="text-xs text-muted-foreground">{problem}</p>}
  {!problem && !calendar && <p className="text-xs text-muted-foreground">Elige en qué calendario se {events.length === 1 ? 'crea' : 'crean'}.</p>}
  {action.status === 'failed' && <p className="draft-error" role="alert">{action.error ?? 'No se han podido crear los eventos. No se ha creado nada.'}</p>}
  <div className="flex flex-wrap gap-2">
   <Button size="sm" onClick={confirm} disabled={!ready || busy}><CalendarPlus/>{busy ? 'Creando…' : `Crear ${count}`}</Button>
   <Button size="sm" variant="outline" onClick={() => setEditing(v => !v)} disabled={busy}><Pencil/>{editing ? 'Ver borrador' : 'Editar'}</Button>
   <Button size="sm" variant="ghost" onClick={discard} disabled={busy}><X/>Descartar</Button>
  </div>
 </section>;
}
