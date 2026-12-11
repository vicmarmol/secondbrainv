import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { ruleInputSchema } from './alerts';

// «Avisos»: rules and alert conversations of the signed-in user. Every figure is computed on the server from their own stored data.
const id = z.object({ id: z.string().uuid() });
export const getAlerts = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { alertsState } = await import('./alerts.server');
 return alertsState(context.supabase, context.userId);
});
/** Turns the sentence into a draft. Nothing is saved until the draft is confirmed with saveAlertRule. */
export const draftAlertRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ text: z.string().trim().min(3).max(500) })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { draftRule } = await import('./alerts-parse.server');
 return draftRule(data.text);
});
export const saveAlertRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(ruleInputSchema).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { alertsState, createRule } = await import('./alerts.server');
 await createRule(context.supabase, context.userId, data);
 return alertsState(context.supabase, context.userId);
});
export const setAlertRuleActive = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(id.extend({ active: z.boolean() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { alertsState, setRuleActive } = await import('./alerts.server');
 await setRuleActive(context.supabase, context.userId, data.id, data.active);
 return alertsState(context.supabase, context.userId);
});
export const deleteAlertRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(id).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { alertsState, deleteRule } = await import('./alerts.server');
 await deleteRule(context.supabase, context.userId, data.id);
 return alertsState(context.supabase, context.userId);
});
export const checkAlertRule = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(id).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { alertsState, checkRule } = await import('./alerts.server');
 const conversationId = await checkRule(context.supabase, context.userId, data.id);
 return { state: await alertsState(context.supabase, context.userId), conversationId };
});
/** A reply written in the conversation of an alert; it is saved with its answer. */
export const replyToAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ conversationId: z.string().uuid(), message: z.string().trim().min(1).max(2000), messageId: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { replyToAlert: reply } = await import('./alert-reply.server');
 await reply(context.supabase, context.userId, data);
 return { ok: true };
});
