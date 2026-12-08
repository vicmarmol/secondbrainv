import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { createEventSchema, type EventIntent } from './event-draft';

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

/** Creates the event the user confirmed in the draft. Guests are invited only when the confirmed draft carries them. */
export const createEventFromDraft = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(createEventSchema).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { createCalendarEvent, EventWriteError } = await import('./event-draft.server');
 try { return await createCalendarEvent(context.supabase, context.userId, data); }
 catch (error) { throw new Error(error instanceof EventWriteError ? error.message : 'No se ha podido crear el evento. No se ha creado nada.'); }
});
