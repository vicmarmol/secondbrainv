/** "Qué se indexa" in Notion: the top-level pages and databases the user shared; everything below them comes along. */
export type SharedItem = { id: string; alias: string | null; title: string; url: string | null; parentId: string | null; nested: boolean };
export const SHARED_PAGE_SIZE = 100;
export const SHARED_MAX_REQUESTS = 10;
export const SHARED_LISTED = 100;

const str = (value: unknown) => typeof value === 'string' && value ? value : null;
const plain = (rich: unknown) => Array.isArray(rich) ? rich.map(part => str((part as { plain_text?: unknown })?.plain_text) ?? '').join('') : '';
function parentOf(parent: unknown): { id: string | null; nested: boolean } {
 const p = (parent ?? {}) as Record<string, unknown>;
 // A page that lives inside a block of another page is content of that page, not something shared on its own.
 if (p['type'] === 'block_id') return { id: str(p['block_id']), nested: true };
 return { id: str(p['data_source_id']) ?? str(p['database_id']) ?? str(p['page_id']), nested: false };
}
/** Reduces one Notion search result (page or data source) to what the card needs. */
export function toSharedItem(raw: unknown): SharedItem | null {
 const r = (raw ?? {}) as Record<string, unknown>;
 const id = str(r['id']);
 if (!id) return null;
 if (r['object'] === 'data_source') {
  // A database is reached through its container, so rows that name either id find their parent.
  const container = parentOf(r['parent']);
  const above = parentOf(r['database_parent']);
  return { id, alias: container.id, title: plain(r['title']) || 'Base de datos sin título', url: str(r['url']), parentId: above.id, nested: above.nested };
 }
 if (r['object'] !== 'page') return null;
 const title = Object.values((r['properties'] ?? {}) as Record<string, unknown>).map(p => p as { type?: unknown; title?: unknown }).find(p => p?.type === 'title');
 const parent = parentOf(r['parent']);
 return { id, alias: null, title: plain(title?.title) || 'Sin título', url: str(r['url']), parentId: parent.id, nested: parent.nested };
}
/** Top-level items: at the workspace root, or whose parent was not shared with the integration. */
export function sharedRoots(items: readonly SharedItem[]): SharedItem[] {
 const known = new Set(items.flatMap(item => item.alias ? [item.id, item.alias] : [item.id]));
 return items.filter(item => !item.nested && (item.parentId === null || !known.has(item.parentId)));
}
export const sharedCountLabel = (n: number, partial = false) => `${partial ? 'Más de ' : ''}${n} ${n === 1 ? 'página compartida' : 'páginas compartidas'}`;
