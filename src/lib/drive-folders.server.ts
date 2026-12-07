import { DriveError, driveRequest } from './drive.server';
import { DRIVE_FOLDER_PAGE_SIZE, DRIVE_SECTIONS, FOLDER_MIME, folderListParams, joinPath, type DriveFolderItem, type FolderTarget } from './drive-folders';
import type { Db } from './sync/types';

const text = (value: unknown) => typeof value === 'string' && value ? value : null;
const toItem = (raw: { id?: unknown; name?: unknown; driveId?: unknown }): DriveFolderItem[] => {
 const id = text(raw.id); if (!id) return [];
 const driveId = text(raw.driveId);
 return [{ id, name: text(raw.name) ?? 'Sin nombre', ...(driveId ? { driveId } : {}) }];
};

/** One page of one level. Only folder names and ids are requested; no file is listed or read. */
export async function listFolders(db: Db, userId: string, target: FolderTarget, pageToken?: string) {
 const params = new URLSearchParams({ pageSize: String(DRIVE_FOLDER_PAGE_SIZE) });
 if (pageToken) params.set('pageToken', pageToken);
 if (target.kind === 'drives') {
  params.set('fields', 'nextPageToken,drives(id,name)');
  const body = await (await driveRequest(db, userId, `/drive/v3/drives?${params}`)).json() as { drives?: { id?: unknown; name?: unknown }[]; nextPageToken?: unknown };
  return { folders: (body.drives ?? []).flatMap(drive => toItem({ ...drive, driveId: drive.id })), nextPageToken: text(body.nextPageToken) };
 }
 for (const [key, value] of Object.entries(folderListParams(target))) params.set(key, value);
 const body = await (await driveRequest(db, userId, `/drive/v3/files?${params}`)).json() as { files?: { id?: unknown; name?: unknown; driveId?: unknown }[]; nextPageToken?: unknown };
 return { folders: (body.files ?? []).flatMap(toItem), nextPageToken: text(body.nextPageToken) };
}

interface FolderMeta { id: string; name: string; isFolder: boolean; trashed: boolean; parent: string | null; driveId: string | null }
async function folderMeta(db: Db, userId: string, id: string): Promise<FolderMeta | null> {
 const response = await driveRequest(db, userId, `/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,trashed,parents,driveId&supportsAllDrives=true`, { allowMissing: true });
 if (!response.ok) return null;
 const raw = await response.json() as { id?: unknown; name?: unknown; mimeType?: unknown; trashed?: unknown; parents?: unknown; driveId?: unknown };
 const realId = text(raw.id); if (!realId) return null;
 const parents = Array.isArray(raw.parents) ? raw.parents : [];
 return { id: realId, name: text(raw.name) ?? 'Sin nombre', isFolder: raw.mimeType === FOLDER_MIME, trashed: raw.trashed === true, parent: text(parents[0]), driveId: text(raw.driveId) };
}
const UNAVAILABLE = 'Esa carpeta ya no está disponible en Google Drive.';

/** Confirms with Drive that each id is a live folder the user can see, and takes its name from Drive. */
export async function verifyFolders(db: Db, userId: string, ids: string[]): Promise<Map<string, string>> {
 const names = new Map<string, string>();
 for (let i = 0; i < ids.length; i += 10) {
  const metas = await Promise.all(ids.slice(i, i + 10).map(id => folderMeta(db, userId, id)));
  metas.forEach((meta, index) => {
   if (!meta || !meta.isFolder || meta.trashed) throw new DriveError(UNAVAILABLE);
   names.set(ids[i + index] ?? meta.id, meta.name);
  });
 }
 return names;
}

/** Where a folder found by search lives: walks up its parents, stopping where the user's access ends. */
export async function resolveFolder(db: Db, userId: string, id: string) {
 const folder = await folderMeta(db, userId, id);
 if (!folder || !folder.isFolder || folder.trashed) throw new DriveError(UNAVAILABLE);
 const chain: FolderMeta[] = [folder];
 for (let depth = 0; depth < 20; depth++) {
  const parentId = chain[chain.length - 1]?.parent; if (!parentId) break;
  const parent = await folderMeta(db, userId, parentId); if (!parent) break;
  chain.push(parent);
 }
 const top = chain[chain.length - 1] ?? folder;
 const above = chain.slice(1).reverse();
 let names: string[];
 if (top.driveId) names = [DRIVE_SECTIONS.drives, ...above.map(f => f.name)];
 else {
  const root = top.parent ? null : await folderMeta(db, userId, 'root');
  names = root?.id === top.id ? [DRIVE_SECTIONS.mine, ...above.slice(1).map(f => f.name)] : [DRIVE_SECTIONS.shared, ...above.map(f => f.name)];
 }
 return { id: folder.id, name: folder.name, path: joinPath([...names, folder.name]), ancestors: above.map(f => f.id) };
}
