import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import type { Document, DocumentType, Source } from '@/types/second-brain';
import { eventDay, eventDetailsOf } from '@/lib/calendar-events';
import { activityDetailsOf } from '@/lib/garmin-activities';

type Row = Database['public']['Tables']['documents']['Row'];
const sourceLabel: Record<Row['source'], Source> = { notion: 'Notion', drive: 'Drive', calendar: 'Calendar', dropbox: 'Dropbox', granola: 'Granola', garmin: 'Garmin', gmail: 'Gmail' };
const typeLabel: Record<Row['type'], DocumentType> = { nota: 'nota', pdf: 'PDF', reunion: 'reunión', entreno: 'entreno', documento: 'documento', presentacion: 'presentación', transcripcion: 'transcripción', presentacion_html: 'presentación HTML', evento: 'evento', actividad: 'actividad' };
const statusLabel: Record<Row['status'], Document['status']> = { indexado: 'Indexado', procesando: 'Procesando', error: 'Error', sin_texto: 'Sin texto', revisar: 'Revisar' };

export function toDocument(row: Row): Document {
 const modified = row.source_modified_at ?? row.updated_at;
 // An event's date is the day it starts (as written for all-day events, in Spain's time otherwise).
 const event = row.type === 'evento' ? eventDetailsOf(row.event) : null;
 // An activity's date is the local day it started, wherever it was.
 const activityDay = row.type === 'actividad' ? activityDetailsOf(row.activity)?.startLocal.slice(0, 10) : undefined;
 return { ...(event ? { event } : {}), id: row.id, title: row.title, source: sourceLabel[row.source], type: typeLabel[row.type], status: row.inaccessible ? 'Sin acceso' : statusLabel[row.status], inaccessible: row.inaccessible, date: event ? eventDay(event) : activityDay ?? modified.slice(0, 10), summary: row.summary, tags: row.tags, content: row.content, externalUrl: row.external_url, folderPath: row.folder_path, originalName: row.original_name, statusReason: row.status_reason, sessionDate: row.type === 'presentacion_html' && row.source_modified_at !== null && Date.parse(row.source_modified_at) !== Date.parse((row.source_version ?? '').split('|')[0] ?? ''), excluded: row.excluded, createdAt: row.created_at, updatedAt: row.updated_at, chunks: [{ id: `chunk-${row.id}`, text: row.content }] };
}

/** Snapshot kept in a message's citation when its document was removed from the index (see keep_removed_citations). */
export interface RemovedSnapshot { title?: string; source?: string; type?: string; url?: string; date?: string }
export function removedDocument(id: string, snapshot: RemovedSnapshot): Document {
 return { id, title: snapshot.title || 'Documento eliminado', source: sourceLabel[snapshot.source as Row['source']] ?? 'Subidos manualmente', type: typeLabel[snapshot.type as Row['type']] ?? 'nota', status: 'Indexado', date: (snapshot.date ?? '').slice(0, 10), summary: '', tags: [], chunks: [], ...(snapshot.url ? { externalUrl: snapshot.url } : {}) };
}

const PAGE = 1000;
/**
 * Index entries; excluded ones are left out unless requested. Calendar events and Garmin activities are separate views (`events: true`, `activities: true`)
 * and never part of the normal one, so hundreds of events cannot crowd documents out. Read in pages, so nothing is cut off.
 */
export async function getDocuments(options: { includeExcluded?: boolean; includeInaccessible?: boolean; events?: boolean; /** Garmin activities, also a separate view. */ activities?: boolean } = {}): Promise<Document[]> {
 const rows: Row[] = [];
 for (let from = 0; ; from += PAGE) {
  let query = supabase.from('documents').select('*').order('source_modified_at', { ascending: false }).order('id').range(from, from + PAGE - 1);
  query = options.events ? query.eq('source', 'calendar') : options.activities ? query.eq('source', 'garmin') : query.neq('source', 'calendar').neq('source', 'garmin');
  if (!options.includeExcluded) query = query.eq('excluded', false);
  if (!options.includeInaccessible) query = query.eq('inaccessible', false);
  const { data, error } = await query;
  if (error) throw new Error('No se ha podido cargar la biblioteca.');
  rows.push(...(data ?? []));
  if ((data?.length ?? 0) < PAGE) break;
 }
 return rows.map(toDocument);
}

export async function searchDocuments(text: string, options: { includeExcluded?: boolean; includeInaccessible?: boolean } = {}) {
 const q = text.toLocaleLowerCase('es');
 return (await getDocuments(options)).filter(d => `${d.title} ${d.summary} ${d.tags.join(' ')}`.toLocaleLowerCase('es').includes(q));
}

export const normalizeTags = (tags: string[]) => [...new Set(tags.map(t => t.trim()).filter(Boolean))];

export async function updateDocumentTags(id: string, tags: string[]) {
 const { data, error } = await supabase.from('documents').update({ tags: normalizeTags(tags) }).eq('id', id).select('*').single();
 if (error || !data) throw new Error('No se han podido guardar las etiquetas.');
 return toDocument(data);
}

export async function setDocumentExcluded(id: string, excluded: boolean) {
 const { data, error } = await supabase.from('documents').update({ excluded }).eq('id', id).select('*').single();
 if (error || !data) throw new Error('No se ha podido actualizar el documento.');
 return toDocument(data);
}
