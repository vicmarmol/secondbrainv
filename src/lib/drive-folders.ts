/** Folder selection for Google Drive: pure rules shared by the server and the picker. No file is read here. */
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const MAX_DRIVE_FOLDERS = 50;
export const DRIVE_FOLDER_PAGE_SIZE = 50;
export const DRIVE_SECTIONS = { mine: 'Mi unidad', shared: 'Compartido conmigo', drives: 'Unidades compartidas' } as const;
export type DriveSection = keyof typeof DRIVE_SECTIONS;
export const DRIVE_ID_PATTERN = /^[A-Za-z0-9_-]{5,200}$/;

export interface DriveFolderItem { id: string; name: string; driveId?: string }
/** A chosen folder. `ancestors` (ids above it) is known only while picking and is never stored. */
export interface DriveFolderChoice { id: string; name: string; path: string; ancestors?: string[] }
export type FolderTarget =
 | { kind: 'children'; parentId: string; driveId?: string }
 | { kind: 'shared' }
 | { kind: 'drives' }
 | { kind: 'search'; term: string };

export const joinPath = (parts: string[]) => parts.join(' / ');
export const escapeQueryValue = (value: string) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** Drive query for one level: folders only, never the bin, including folders owned by other people. */
export function folderListParams(target: Exclude<FolderTarget, { kind: 'drives' }>): Record<string, string> {
 const base = `mimeType = '${FOLDER_MIME}' and trashed = false`;
 const params: Record<string, string> = { fields: 'nextPageToken,files(id,name,driveId)', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' };
 if (target.kind === 'shared') return { ...params, q: `sharedWithMe = true and ${base}`, orderBy: 'name_natural' };
 if (target.kind === 'search') return { ...params, q: `name contains '${escapeQueryValue(target.term)}' and ${base}`, corpora: 'allDrives' };
 const scoped = target.driveId ? { corpora: 'drive', driveId: target.driveId } : {};
 return { ...params, ...scoped, q: `'${escapeQueryValue(target.parentId)}' in parents and ${base}`, orderBy: 'name_natural' };
}

/** The chosen folder that already includes this one (itself or a folder above it), if any. */
export function coveringChoice(selection: DriveFolderChoice[], id: string, ancestors: string[]): DriveFolderChoice | null {
 return selection.find(choice => choice.id !== id && ancestors.includes(choice.id)) ?? null;
}
/** Choosing a folder includes all its subfolders, so known descendants already chosen are dropped. */
export function addChoice(selection: DriveFolderChoice[], choice: DriveFolderChoice): DriveFolderChoice[] {
 if (coveringChoice(selection, choice.id, choice.ancestors ?? [])) return selection;
 return [...selection.filter(other => other.id !== choice.id && !other.ancestors?.includes(choice.id)), choice];
}
export const removeChoice = (selection: DriveFolderChoice[], id: string) => selection.filter(choice => choice.id !== id);
export const folderCountLabel = (count: number) => count === 1 ? '1 carpeta seleccionada' : `${count} carpetas seleccionadas`;
