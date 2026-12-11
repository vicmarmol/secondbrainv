import { supabase } from '@/integrations/supabase/client';
import { getAlerts } from '@/lib/alerts.functions';
export { getAlerts, draftAlertRule, createAlert, updateAlertRule, setAlertRuleActive, deleteAlertRule, checkAlertRule, replyToAlert } from '@/lib/alerts.functions';
export { getAlertConversations, markConversationRead } from './chat';
export type AlertsState = Awaited<ReturnType<typeof getAlerts>>;
export type AlertRule = AlertsState['rules'][number];

/** Alert conversations with a message of Second Brain not opened yet: the blue dot next to «Avisos». */
export async function getUnreadAlerts(): Promise<number> {
 const { count, error } = await supabase.from('conversations').select('id', { count: 'exact', head: true }).eq('kind', 'aviso').eq('unread', true);
 if (error) throw new Error('No se han podido consultar tus avisos.');
 return count ?? 0;
}
