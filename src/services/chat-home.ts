import { supabase } from '@/integrations/supabase/client';
import { buildSuggestions, type ChatSuggestion } from '@/lib/chat-suggestions';

export interface ChatHome { hasDocuments: boolean; suggestions: ChatSuggestion[]; connectedSources: string[] }

export async function getChatHome(): Promise<ChatHome> {
 const [docs, conns] = await Promise.all([
  // Calendar events stay out of the chat until its date questions are built (Google Calendar step 4).
  supabase.from('documents').select('title').neq('source', 'calendar').eq('excluded', false).eq('inaccessible', false).order('source_modified_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false }).limit(4),
  supabase.from('connections').select('source').eq('status', 'conectado'),
 ]);
 if (docs.error || conns.error) throw new Error('No se han podido cargar las sugerencias.');
 const titles = (docs.data ?? []).map(d => d.title).filter(Boolean);
 const connectedSources = [...new Set((conns.data ?? []).map(c => c.source))];
 return { hasDocuments: titles.length > 0, suggestions: buildSuggestions(titles, connectedSources.includes('notion')), connectedSources };
}
