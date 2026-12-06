/** Library source filter carried in the URL (?fuente=notion). */
export const LIBRARY_SOURCES = ['Notion', 'Drive', 'Dropbox', 'Granola', 'Garmin', 'Gmail'] as const;
export type LibrarySource = (typeof LIBRARY_SOURCES)[number];
export const sourceParam = (source: string) => source.toLowerCase();
export const sourceFromParam = (param: unknown): LibrarySource | 'all' =>
 LIBRARY_SOURCES.find(s => typeof param === 'string' && s.toLowerCase() === param.toLowerCase()) ?? 'all';
export function syncResultMessage(newDocs: number, updatedDocs: number) {
 if (!newDocs && !updatedDocs) return 'Todo al día. Sin cambios';
 const parts: string[] = [];
 if (newDocs) parts.push(`${newDocs} ${newDocs === 1 ? 'nuevo' : 'nuevos'}`);
 if (updatedDocs) parts.push(`${updatedDocs} ${updatedDocs === 1 ? 'actualizado' : 'actualizados'}`);
 return parts.join(' · ');
}
