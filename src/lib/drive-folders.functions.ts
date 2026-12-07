import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { DRIVE_ID_PATTERN, MAX_DRIVE_FOLDERS, type FolderTarget } from './drive-folders';
import type { Db } from './sync/types';

const driveId = z.string().regex(DRIVE_ID_PATTERN);
const target = z.discriminatedUnion('kind', [
 z.object({ kind: z.literal('children'), parentId: z.union([z.literal('root'), driveId]), driveId: driveId.optional() }),
 z.object({ kind: z.literal('shared') }),
 z.object({ kind: z.literal('drives') }),
 z.object({ kind: z.literal('search'), term: z.string().trim().min(2).max(100) }),
]);

/** Same gates as connecting: active access, the temporary admin-only rollout and a connected Drive. */
async function driveConnection(db: Db, userId: string) {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(db);
 const { requireDriveAllowed } = await import('./drive.server'); await requireDriveAllowed(db, userId);
 const { data: row, error } = await db.from('connections').select('id,status').eq('user_id', userId).eq('source', 'drive').single();
 if (error || !row || row.status !== 'conectado') throw new Error('Conecta tu cuenta de Google Drive.');
 return row;
}

export const listDriveFolders = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ target, pageToken: z.string().min(1).max(2000).optional() }))
 .handler(async ({ context, data }) => {
  await driveConnection(context.supabase, context.userId);
  const { listFolders } = await import('./drive-folders.server');
  const t = data.target;
  const clean: FolderTarget = t.kind === 'children' ? { kind: 'children', parentId: t.parentId, ...(t.driveId ? { driveId: t.driveId } : {}) } : t;
  return listFolders(context.supabase, context.userId, clean, data.pageToken);
 });

export const resolveDriveFolder = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ id: driveId }))
 .handler(async ({ context, data }) => {
  await driveConnection(context.supabase, context.userId);
  const { resolveFolder } = await import('./drive-folders.server');
  return resolveFolder(context.supabase, context.userId, data.id);
 });

export const saveDriveFolders = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ folders: z.array(z.object({ id: driveId, name: z.string().min(1).max(500), path: z.string().min(1).max(4000) })).max(MAX_DRIVE_FOLDERS) }))
 .handler(async ({ context, data }) => {
  const connection = await driveConnection(context.supabase, context.userId);
  const { verifyFolders } = await import('./drive-folders.server');
  const saved = await context.supabase.from('connection_folders').select('folder_id').eq('connection_id', connection.id);
  if (saved.error) throw new Error('No se han podido leer tus carpetas.');
  const known = new Set(saved.data.map(row => row.folder_id));
  // Only folders being added are checked against Drive; the rest were checked when first saved.
  const names = await verifyFolders(context.supabase, context.userId, [...new Set(data.folders.map(f => f.id).filter(id => !known.has(id)))]);
  const folders = data.folders.map(f => ({ id: f.id, name: names.get(f.id) ?? f.name, path: f.path }));
  const { error } = await context.supabase.rpc('replace_connection_folders', { _connection_id: connection.id, _folders: folders });
  if (error) throw new Error('No se han podido guardar las carpetas.');
  return { folders };
 });
