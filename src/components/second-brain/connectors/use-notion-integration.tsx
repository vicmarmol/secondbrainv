import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { beginNotionSync, completeNotionConnect, disconnectNotion, getNotionShared, getNotionState, startNotionConnect, stepNotionSync, type NotionShared, type NotionState } from '@/services/notion';
import { MAX_NOTION_PAGES } from '@/lib/notion';
import { sharedCountLabel } from '@/lib/notion-shared';
import { authorizeNotion } from '../notion-authorize';
import { InaccessibleHelpDialog } from '../inaccessible-help';
import type { SourceIntegration, SourceIntegrationInput } from './types';

/** Notion: what to index is chosen in Notion's own permission window, so "Editar" reopens it. */
export function useNotionIntegration({ connection, onSelectionSaved }: SourceIntegrationInput): SourceIntegration {
 const fetchState = useServerFn(getNotionState);
 const fetchShared = useServerFn(getNotionShared);
 const begin = useServerFn(beginNotionSync);
 const step = useServerFn(stepNotionSync);
 const startConnect = useServerFn(startNotionConnect);
 const completeConnect = useServerFn(completeNotionConnect);
 const disconnect = useServerFn(disconnectNotion);
 const [state, setState] = useState<NotionState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const [shared, setShared] = useState<NotionShared | 'error' | null>(null);
 const [inaccessible, setInaccessible] = useState(0);
 const [helpOpen, setHelpOpen] = useState(false);
 const connected = connection.status === 'Conectado' && state?.configured === true;

 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Notion.')); }, [reload]);
 useEffect(() => { void supabase.from('documents').select('id', { count: 'exact', head: true }).eq('source', 'notion').eq('inaccessible', true).then(({ count }) => setInaccessible(count ?? 0)); }, [connection.documentCount, connection.lastSync]);
 // Read from Notion after the page is on screen, and again whenever a sync or a new authorisation may have changed it.
 useEffect(() => {
  if (!connected) { setShared(null); return; }
  let current = true;
  fetchShared().then(result => { if (current) setShared(result); }).catch(() => { if (current) setShared('error'); });
  return () => { current = false; };
 }, [connected, fetchShared, connection.lastSync, state?.connectedAt]);

 const list = shared && shared !== 'error' ? shared : null;
 return {
  name: 'Notion', libraryParam: 'notion', tagline: 'Tus notas y páginas',
  loaded: state !== null, loadError, connected, canDisconnect: connection.status === 'Conectado',
  account: state?.account ?? null, connectedAt: state?.connectedAt ?? null, needsReauth: false,
  notices: inaccessible > 0 ? [{ id: 'inaccessible', text: `${inaccessible} ${inaccessible === 1 ? 'página' : 'páginas'} sin acceso`, action: { label: 'Cómo solucionarlo', onClick: () => setHelpOpen(true) } }] : [],
  indexed: {
   summary: list ? sharedCountLabel(list.total, list.partial) : null,
   items: (list?.pages ?? []).map(page => ({ id: page.id, label: page.title })),
   maxItems: 5, loading: connected && shared === null,
   error: shared === 'error' ? 'No se ha podido leer la lista de páginas compartidas en Notion.' : null,
  },
  selection: 'provider', canSync: true,
  ...(state?.hasMore ? { syncLabel: 'Continuar sincronización' } : {}),
  pendingNote: state?.hasMore ? 'Quedan páginas por revisar. Continúa en la siguiente sincronización.' : null,
  progressLabel: progress => `${progress.processed} de un máximo de ${MAX_NOTION_PAGES} páginas`,
  progressMax: MAX_NOTION_PAGES,
  resultLines: progress => [`${progress.newDocuments} documentos nuevos · ${progress.updatedDocuments} actualizados · ${progress.inaccessibleDocuments} sin acceso`],
  disconnectDescription: 'Second Brain dejará de leer tu Notion y se retirará su permiso. Tus páginas de Notion no se modifican.',
  authorize: mode => authorizeNotion(startConnect, completeConnect, mode),
  async editSelection() { await authorizeNotion(startConnect, completeConnect, 'reauthorize'); await reload(); onSelectionSaved(); },
  begin, step, disconnect, reload,
  extras: <InaccessibleHelpDialog open={helpOpen} onOpenChange={setHelpOpen} onReauthorize={reload}/>,
 };
}
