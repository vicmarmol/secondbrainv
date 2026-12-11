import { supabase } from '@/integrations/supabase/client';
import { getAlerts } from '@/lib/alerts.functions';
export { getAlerts, draftAlertRule, saveAlertRule, setAlertRuleActive, deleteAlertRule, checkAlertRule, readAlerts } from '@/lib/alerts.functions';
export type AlertsState = Awaited<ReturnType<typeof getAlerts>>;
export type AlertRule = AlertsState['rules'][number];
export type ReceivedAlert = AlertsState['alerts'][number];

/** Alerts the signed-in user has not seen yet: the blue dot next to «Avisos». */
export async function getUnreadAlerts(): Promise<number> {
 const { count, error } = await supabase.from('alerts').select('id', { count: 'exact', head: true }).eq('read', false);
 if (error) throw new Error('No se han podido consultar tus avisos.');
 return count ?? 0;
}
