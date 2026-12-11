import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Keeps work alive after responding (the scheduler hangs up after a few seconds).
async function background(task: Promise<unknown>) {
 try {
  const name = 'cloudflare:workers';
  const mod = await import(/* @vite-ignore */ name) as { waitUntil?: (p: Promise<unknown>) => void };
  if (mod.waitUntil) { mod.waitUntil(task); return; }
 } catch { /* dev server: the promise keeps running on its own */ }
 task.catch(() => undefined);
}

async function drive(origin: string, authorization: string) {
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const { advanceScheduledRuns } = await import('@/lib/sync/scheduler.server');
 const remaining = await advanceScheduledRuns(supabaseAdmin);
 // Each slice is its own short invocation; chain the next one while runs remain.
 if (remaining) await fetch(`${origin}/api/public/jobs/sync-connections`, { method: 'PUT', headers: { authorization }, redirect: 'manual' }).catch(() => undefined);
}

// Alert rules that are due: one stage of one rule per invocation, chained while any remains.
async function alerts(origin: string, authorization: string) {
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const { advanceAlertChecks } = await import('@/lib/alerts-schedule.server');
 const remaining = await advanceAlertChecks(supabaseAdmin);
 if (remaining) await fetch(`${origin}/api/public/jobs/sync-connections`, { method: 'PATCH', headers: { authorization }, redirect: 'manual' }).catch(() => undefined);
}

export const Route = createFileRoute('/api/public/jobs/sync-connections')({
 server: { handlers: {
  // Hourly tick from the managed schedule.
  POST: async ({ request }) => {
   const authFailure = await authenticateCronRequest(request);
   if (authFailure) return authFailure;
   const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
   const { startScheduledRuns } = await import('@/lib/sync/scheduler.server');
   const summary = await startScheduledRuns(supabaseAdmin);
   const origin = new URL(request.url).origin, authorization = request.headers.get('authorization') ?? '';
   // The same tick also checks the alert rules whose date has passed; a problem there never stops the sync.
   const { prepareAlertChecks } = await import('@/lib/alerts-schedule.server');
   const alertsDue = await prepareAlertChecks(supabaseAdmin).catch(e => { console.error('alert checks could not be prepared', e instanceof Error ? e.message : e); return false; });
   const kick = alertsDue ? fetch(`${origin}/api/public/jobs/sync-connections`, { method: 'PATCH', headers: { authorization }, redirect: 'manual' }).catch(() => undefined) : Promise.resolve();
   await background(Promise.all([drive(origin, authorization), kick]));
   return Response.json({ ...summary, alertsDue });
  },
  // Continuation: takes no input and only advances automatic runs that already exist.
  PUT: async ({ request }) => {
   const authFailure = await authenticateCronRequest(request);
   if (authFailure) return authFailure;
   await background(drive(new URL(request.url).origin, request.headers.get('authorization') ?? ''));
   return new Response(null, { status: 202 });
  },
  // Continuation for alert rules: takes no input and only checks rules that are already due.
  PATCH: async ({ request }) => {
   const authFailure = await authenticateCronRequest(request);
   if (authFailure) return authFailure;
   await background(alerts(new URL(request.url).origin, request.headers.get('authorization') ?? '').catch(e => console.error('scheduled alert checks failed', e instanceof Error ? e.message : e)));
   return new Response(null, { status: 202 });
  },
 } },
});
