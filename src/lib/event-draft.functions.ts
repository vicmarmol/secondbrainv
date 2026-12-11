import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { createEventSchema, createEventsSchema, draftEventLine, draftWhen, type EventIntent } from './event-draft';
import type { ChatAction } from './chat-action';

/** Reads a message that may ask for a new event and returns a draft. Nothing is created here. */
export const interpretEventRequest = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ message: z.string().trim().min(1).max(2000) })).handler(async ({ context, data }): Promise<EventIntent> => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const apiKey = process.env['LOVABLE_API_KEY'];
 if (!apiKey) throw new Error('Lovable AI no está configurada.');
 const { interpretEvent } = await import('./event-draft.server');
 return interpretEvent(context.supabase, context.userId, data.message, apiKey, new Date());
});

/** Events that overlap the hours of the draft, for its warning. */
export const eventDraftConflicts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }))
 .handler(async ({ context, data }) => {
  const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
  const { draftConflicts } = await import('./event-draft.server');
  return { conflicts: await draftConflicts(context.supabase, data) };
 });

/**
 * Creates the event the user confirmed in the draft message of their conversation, which becomes the confirmation or the
 * error. Guests are invited only when the confirmed draft carries them.
 */
export const createEventFromDraft = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ messageId: z.string().min(1).max(100), event: createEventSchema })).handler(async ({ context, data }): Promise<{ action: ChatAction }> => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { createCalendarEvent, EventWriteError } = await import('./event-draft.server');
 const { runAction, ActionError } = await import('./chat-action.server');
 const fallback = 'No se ha podido crear el evento. No se ha creado nada.';
 try {
  return { action: await runAction(context.supabase, data.messageId, 'event', fallback, async stored => {
   let created;
   try { created = await createCalendarEvent(context.supabase, context.userId, data.event); }
   catch (error) { throw new ActionError(error instanceof EventWriteError ? error.message : fallback); }
   const calendar = stored.draft.calendars.find(item => item.id === data.event.calendarId)?.label ?? 'Google Calendar';
   return { type: 'event', status: 'done', draft: stored.draft, result: { url: created.url, calendar, title: data.event.title, when: draftWhen(data.event), guests: created.invited ? data.event.guests : [], indexed: created.indexed } };
  }) };
 } catch (error) { throw new Error(error instanceof ActionError ? error.message : fallback); }
});

/**
 * Creates, one after another, the events of a draft that lists several (the sessions or the walk an alert proposed),
 * after its single confirmation. Events are never deleted, so when one fails the ones already created stay and the
 * message says which were created and which were not; with none created the draft stays open to try again.
 */
export const createEventsFromDraft = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ messageId: z.string().min(1).max(100), draft: createEventsSchema })).handler(async ({ context, data }): Promise<{ action: ChatAction }> => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { createCalendarEvent, EventWriteError } = await import('./event-draft.server');
 const { runAction, ActionError } = await import('./chat-action.server');
 const fallback = 'No se han podido crear los eventos. No se ha creado nada.';
 try {
  return { action: await runAction(context.supabase, data.messageId, 'event', fallback, async stored => {
   if (!stored.draft.events) throw new ActionError('Este borrador es de un solo evento. No se ha creado nada.');
   const created: { url: string; line: string; indexed: boolean }[] = [], missed: string[] = [];
   let reason = fallback;
   for (const event of data.draft.events) {
    try {
     const done = await createCalendarEvent(context.supabase, context.userId, { calendarId: data.draft.calendarId, title: data.draft.title, date: event.date, endDate: event.date, allDay: false, start: event.start, end: event.end, location: null, description: null, guests: [] });
     created.push({ url: done.url, line: draftEventLine(event), indexed: done.indexed });
    } catch (error) { missed.push(draftEventLine(event)); if (error instanceof EventWriteError) reason = error.message; }
   }
   const first = created[0];
   if (!first) throw new ActionError(reason);
   const calendar = stored.draft.calendars.find(item => item.id === data.draft.calendarId)?.label ?? 'Google Calendar';
   return { type: 'event', status: 'done', draft: stored.draft, result: { url: first.url, calendar, title: data.draft.title, when: first.line, guests: [], indexed: created.every(item => item.indexed), created: created.map(item => item.line), ...(missed.length ? { missed } : {}) } };
  }) };
 } catch (error) { throw new Error(error instanceof ActionError ? error.message : fallback); }
});
