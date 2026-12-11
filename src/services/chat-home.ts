import { supabase } from '@/integrations/supabase/client';
import { buildSuggestions, type ChatSuggestion } from '@/lib/chat-suggestions';

export interface ChatHome { hasDocuments: boolean; suggestions: ChatSuggestion[]; connectedSources: string[]; userName?: string | null }

function firstName(metadata: Record<string, unknown> | undefined): string | null {
 const raw: unknown = metadata?.['full_name'] ?? metadata?.['name'] ?? metadata?.['display_name'];
 return typeof raw === 'string' ? raw.trim().split(/\s+/)[0] || null : null;
}

/** Read the account separately so source reads cannot delay the greeting. */
export async function getChatUserName(): Promise<string | null> {
 const { data } = await supabase.auth.getUser();
 return firstName(data.user?.user_metadata);
}

export async function getChatHome(): Promise<ChatHome> {
 const [docs, conns, events] = await Promise.all([
  // Suggestions name notes and documents; calendar events only add the agenda suggestion.
  supabase.from('documents').select('title, source').neq('source', 'calendar').neq('source', 'garmin').eq('excluded', false).eq('inaccessible', false).order('source_modified_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false }).limit(4),
  supabase.from('connections').select('source').eq('status', 'conectado'),
  supabase.from('documents').select('id', { count: 'exact', head: true }).eq('source', 'calendar').eq('excluded', false).eq('inaccessible', false),
 ]);
 if (docs.error || conns.error || events.error) throw new Error('No se han podido cargar las sugerencias.');
 const titles = (docs.data ?? []).map(d => d.title).filter(Boolean);
 const connectedSources = [...new Set((conns.data ?? []).map(c => c.source))];
 const hasEvents = connectedSources.includes('calendar') && (events.count ?? 0) > 0;
 return { hasDocuments: titles.length > 0 || hasEvents, suggestions: buildSuggestions(docs.data ?? [], connectedSources), connectedSources };
}
