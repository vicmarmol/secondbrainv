import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Loader2, RefreshCw, Plug, Unplug, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from '@tanstack/react-router';
import { DocumentCountLink } from './document-count-link';
import { authorizeNotion } from './notion-authorize';
import { InaccessibleHelpDialog } from './inaccessible-help';
import { supabase } from '@/integrations/supabase/client';
import { syncResultMessage } from '@/lib/library-links';
import { Button } from '@/components/ui/button';
import { beginNotionSync, getNotionState, stepNotionSync, syncNotion, startNotionConnect, completeNotionConnect, disconnectNotion, type NotionState, type NotionProgress } from '@/services/notion';
import { timeAgo } from '@/lib/relative-time';
import { getSyncHistory, type SyncHistoryLine } from '@/services/sync-history';
import { SyncHistory } from './sync-history';
import type { Connection } from '@/types/second-brain';

const fmt = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Nunca';
export function NotionConnection({ connection, onRefresh }: { connection: Connection; onRefresh: () => Promise<void> }) {
 const navigate = useNavigate();
 const fetchState = useServerFn(getNotionState);
 const begin = useServerFn(beginNotionSync);
 const step = useServerFn(stepNotionSync);
 const startConnect = useServerFn(startNotionConnect);
 const completeConnect = useServerFn(completeNotionConnect);
 const disconnect = useServerFn(disconnectNotion);
 const [state, setState] = useState<NotionState | null>(null);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [progress, setProgress] = useState<NotionProgress | null>(null);
 const [inaccessible, setInaccessible] = useState(0);
 const [helpOpen, setHelpOpen] = useState(false);
 const [history, setHistory] = useState<SyncHistoryLine[]>([]);
 const [historyError, setHistoryError] = useState(false);
 async function refreshHistory() {
  try { setHistory(await getSyncHistory(connection.id)); setHistoryError(false); }
  catch { setHistoryError(true); }
 }
 useEffect(() => { void refreshHistory(); }, [connection.id, connection.lastSync]);
 useEffect(() => { void supabase.from('documents').select('id', { count: 'exact', head: true }).eq('source', 'notion').eq('inaccessible', true).then(({ count }) => setInaccessible(count ?? 0)); }, [connection.documentCount, connection.lastSync]);
 useEffect(() => { fetchState().then(setState).catch(() => setError('No se ha podido comprobar la conexión de Notion.')); }, [fetchState]);
 async function refresh() { await Promise.all([fetchState().then(setState), onRefresh(), refreshHistory()]); }
 async function connect(mode: 'connect' | 'reauthorize' = 'connect') {
  setBusy(true); setError(null);
  try { await authorizeNotion(startConnect, completeConnect, mode); await refresh(); toast.success(mode === 'reauthorize' ? 'Permisos de Notion actualizados' : 'Conectado a tu cuenta de Notion'); }
  catch (e) { setError(mode === 'reauthorize' ? `${e instanceof Error ? e.message : 'No se ha podido reautorizar Notion.'} Se mantiene el permiso actual.` : e instanceof Error ? e.message : 'No se ha podido conectar Notion.'); }
  finally { setBusy(false); }
 }
 async function unlink() {
  setBusy(true); setError(null);
  try { await disconnect(); setProgress(null); await refresh(); toast.success('Notion desconectado'); }
  catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido desconectar Notion.'); }
  finally { setBusy(false); }
 }
 async function run() {
  setBusy(true); setError(null); setProgress(null);
  try {
   const result = await syncNotion(begin, step, setProgress);
   toast.success(syncResultMessage(result.newDocuments, result.updatedDocuments), { action: { label: 'Ver en Biblioteca', onClick: () => navigate({ to: '/biblioteca', search: { fuente: 'notion' } }) } });
  } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido sincronizar Notion.'); toast.error('No se pudo sincronizar', { action: { label: 'Reintentar', onClick: () => { void run(); } } }); }
  finally {
   await Promise.all([fetchState().then(setState).catch(() => undefined), onRefresh().catch(() => undefined), refreshHistory()]);
   setBusy(false);
  }
 }
 const active = state?.runs.some(r => r.status === 'en_curso');
 const connected = connection.status === 'Conectado' && state?.configured === true;
 return <li className="rounded-lg border border-border bg-card p-4">
  <div className="flex flex-wrap items-center gap-4">
   <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
     <div className="flex items-center gap-2 font-medium">Notion <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">{connection.status}</span>{connection.attention && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">Requiere atención</span>}</div>
    <div className="mt-1 text-xs text-muted-foreground"><DocumentCountLink source="Notion" count={connection.documentCount}/> · Última sincronización: <span title={fmt(connection.lastSync)}>{timeAgo(connection.lastSync)}</span>{connection.lastSync && connection.lastSyncTrigger && ` (${connection.lastSyncTrigger === 'automatica' ? 'automática' : 'manual'})`}</div>
    {inaccessible > 0 && <div className="mt-1 text-xs text-muted-foreground">{inaccessible} {inaccessible === 1 ? 'página' : 'páginas'} sin acceso · <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => setHelpOpen(true)}>Cómo solucionarlo</button></div>}
    {connection.attention && <div className="mt-1 text-xs text-destructive">{connection.attention}</div>}
   </div>
    <div className="flex flex-wrap gap-2">
     {connected && <Button variant="outline" size="sm" disabled={busy} onClick={run}>{busy ? <Loader2 className="animate-spin"/> : <RefreshCw/>}{active ? 'Reanudar sincronización' : state?.hasMore ? 'Continuar sincronización' : 'Sincronizar ahora'}</Button>}
     {!connected && <Button size="sm" disabled={busy || !state} onClick={() => connect()}>{busy ? <Loader2 className="animate-spin"/> : <Plug/>}Conectar</Button>}
     {connected && <Button variant="outline" size="sm" disabled={busy || active} onClick={() => connect('reauthorize')}><KeyRound/>Reautorizar</Button>}
      {(connected || connection.status === 'Conectado') && <Button variant="ghost" size="sm" disabled={busy} onClick={unlink}><Unplug/>Desconectar</Button>}
    </div>
  </div>
  <SyncHistory lines={history} busy={busy} onRetry={() => { void run(); }}/>
  {historyError && <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={refreshHistory}>No se pudo cargar el historial · Reintentar</Button>}
   {busy && progress && <div role="status" className="mt-4 space-y-2"><div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin"/>{`${progress.processed} de un máximo de 50 páginas · ${progress.newDocuments} nuevos · ${progress.updatedDocuments} actualizados`}</div><progress className="h-1.5 w-full accent-primary" max={50} value={progress.processed}/></div>}
  {progress?.done && !progress.error && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="size-4 shrink-0"/>{progress.newDocuments} documentos nuevos · {progress.updatedDocuments} actualizados · {progress.inaccessibleDocuments} sin acceso</p>}
  {(state?.hasMore || progress?.hasMore) && <p className="mt-3 text-sm text-muted-foreground">Quedan páginas por revisar. Continúa en la siguiente sincronización.</p>}
  {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
 <InaccessibleHelpDialog open={helpOpen} onOpenChange={setHelpOpen} onReauthorize={refresh}/>
 </li>;
}