import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { notionConfigured, notionRequest, notionWorkspaceName } from './notion.server';
import { SHARED_LISTED, SHARED_MAX_REQUESTS, SHARED_PAGE_SIZE, sharedRoots, toSharedItem, type SharedItem } from './notion-shared';
import { startSync, stepSync } from './sync/engine.server';
import type { Database } from '@/integrations/supabase/types';
import type { SupabaseClient } from '@supabase/supabase-js';

type Client = SupabaseClient<Database>;
function checked<T>(result: { data: T; error: unknown }): T {
 if (result.error) throw new Error('No se ha podido guardar la sincronización.');
 return result.data;
}
async function ownedConnection(db: Client, userId: string) {
 const row = checked(await db.from('connections').select('*').eq('user_id', userId).eq('source', 'notion').single());
 if (!row) throw new Error('No se ha encontrado tu conexión de Notion.');
 return row;
}
export const getNotionState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const connection = await ownedConnection(context.supabase, context.userId);
 const runs = checked(await context.supabase.from('sync_runs').select('*').eq('user_id', context.userId).eq('connection_id', connection.id).order('started_at', { ascending: false }).limit(5));
 const configured = connection.status === 'conectado' && await notionConfigured(context.userId);
 let account = connection.account_name;
 // Connections made before the workspace name was stored pick it up the first time the card is opened.
 if (configured && !account) {
  account = await notionWorkspaceName(context.userId).catch(() => null);
  if (account) await context.supabase.from('connections').update({ account_name: account }).eq('id', connection.id).eq('user_id', context.userId);
 }
 return { configured, runs: runs ?? [], hasMore: connection.notion_cursor !== null, account, connectedAt: connection.connected_at };
});
/** What the user shared with the integration, read live from Notion when the card asks for it (never in a loader). */
export const getNotionShared = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const connection = await ownedConnection(context.supabase, context.userId);
 if (connection.status !== 'conectado') throw new Error('Conecta tu cuenta de Notion.');
 const items: SharedItem[] = [];
 let cursor: string | null = null, partial = false;
 for (let request = 0; ; request++) {
  if (request === SHARED_MAX_REQUESTS) { partial = true; break; }
  const page = await notionRequest(context.userId, '/search', { page_size: SHARED_PAGE_SIZE, ...(cursor ? { start_cursor: cursor } : {}) });
  for (const raw of page.results ?? []) { const item = toSharedItem(raw); if (item) items.push(item); }
  if (!page.has_more || !page.next_cursor) break;
  cursor = page.next_cursor;
 }
 const roots = sharedRoots(items);
 return { total: roots.length, partial, pages: roots.slice(0, SHARED_LISTED).map(root => ({ id: root.id, title: root.title, url: root.url })) };
});
// "Sincronizar ahora" uses the same generic engine as the hourly job.
export const beginNotionSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { supabase: db, userId } = context;
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(db);
 const connection = await ownedConnection(db, userId);
 const runId = await startSync(db, userId, connection.id, 'manual');
 if (!runId) throw new Error('No se ha podido iniciar la sincronización.');
 return runId;
});
export const stepNotionSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ runId: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 return stepSync(context.supabase, context.userId, data.runId);
});
