import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

export interface DisconnectTarget {
 /** `connections.source` / `documents.source` value. */
 source: string;
 /** App User Connector id that holds this user's permission, for sources authorised through a provider. */
 connectorId?: string;
 gatewayBaseUrl?: string;
 /** For sources that keep their own credential (a pasted key): erases it completely. */
 forget?: () => Promise<void>;
 /** The user chose to keep what is already saved: the connection and its key go, the documents stay. */
 keepDocuments?: boolean;
 /** Display name for messages. */
 name: string;
}

/**
 * The one way a source is disconnected, whatever the connector: revoke the user's permission at the provider,
 * forget its key, then remove everything indexed from it (documents and their chunks, the selection of what to
 * index and its sync state) in a single transaction. Reconnecting therefore always reindexes from scratch.
 */
export async function disconnectSource(db: SupabaseClient<Database>, userId: string, target: DisconnectTarget) {
 const { getConnectionKeyForUser, deleteConnectionKeyForUser } = await import('../appUserConnections.server');
 const { disconnectAppUser } = await import('@/integrations/lovable/appUserConnector');
 const { data: row, error: readError } = await db.from('connections').select('id,needs_reauth').eq('user_id', userId).eq('source', target.source).single();
 if (readError || !row) throw new Error('No se ha podido leer tu conexión.');
 const { connectorId, gatewayBaseUrl } = target;
 if (connectorId && gatewayBaseUrl) {
  const connectionAPIKey = await getConnectionKeyForUser(userId, connectorId);
  if (connectionAPIKey) {
   try { await disconnectAppUser({ gatewayBaseUrl, connectorId, connectionAPIKey }); }
   catch (e) {
    // A permission the provider already cancelled cannot be revoked again; anything else must not leave a live grant behind.
    if (!row.needs_reauth) { console.error(`${target.source} disconnect failed`, e instanceof Error ? e.message : ''); throw new Error(`No se ha podido retirar el permiso en ${target.name}. Inténtalo de nuevo.`); }
   }
  }
  await deleteConnectionKeyForUser(userId, connectorId);
 }
 if (target.forget) await target.forget();
 if (target.keepDocuments) {
  const { data: kept, error } = await db.rpc('disconnect_source_keeping', { _source: target.source });
  if (error) throw new Error(`No se ha podido desconectar ${target.name}.`);
  return { ok: true as const, removed: 0, kept: kept ?? 0 };
 }
 const { data: removed, error } = await db.rpc('disconnect_source', { _source: target.source });
 if (error) throw new Error(`No se ha podido desconectar ${target.name}.`);
 return { ok: true as const, removed: removed ?? 0, kept: 0 };
}
