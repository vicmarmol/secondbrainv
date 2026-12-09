import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { goalSettingsSchema } from './goals';

// The weekly training goal: every figure is computed on the server from the caller's own stored activities and events.
export const getGoal = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { goalState } = await import('./goals.server');
 return goalState(context.supabase, context.userId);
});
export const saveGoalSettings = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ active: z.boolean(), settings: goalSettingsSchema })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { saveGoal } = await import('./goals.server');
 return saveGoal(context.supabase, context.userId, data);
});
export const runGoalNow = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { goalState, runGoal } = await import('./goals.server');
 await runGoal(context.supabase, context.userId, new Date());
 return goalState(context.supabase, context.userId);
});
