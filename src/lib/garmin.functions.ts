import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { GARMIN_NAME, garminKeySchema } from './garmin';

export const getGarminState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { garminState } = await import('./garmin.server');
 return garminState(context.supabase, context.userId);
});

/** Connect and "Reemplazar clave" are the same call: the key is checked with Garmin before anything is stored. */
export const saveGarminKey = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(garminKeySchema).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { saveGarminKey: save } = await import('./garmin.server');
 return save(context.supabase, context.userId, data.key);
});

/** `keep` leaves the stored activities in Second Brain; the key and its tokens are always erased. */
export const disconnectGarmin = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ keep: z.boolean().default(false) }).default({})).handler(async ({ context, data }) => {
 const { forgetGarmin } = await import('./garmin.server');
 const { disconnectSource } = await import('./sync/disconnect.server');
 return disconnectSource(context.supabase, context.userId, { source: 'garmin', name: GARMIN_NAME, forget: () => forgetGarmin(context.userId), keepDocuments: data.keep });
});
