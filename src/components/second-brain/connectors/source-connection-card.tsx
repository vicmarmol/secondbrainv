import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { CheckCircle2, FolderOpen, KeyRound, Loader2, Plug, RefreshCw, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { runSourceSync, type SyncProgress } from '@/services/source-sync';
import { getSyncHistory, type SyncHistoryLine } from '@/services/sync-history';
import { countSourceDocuments } from '@/services/connections';
import { disconnectWarning } from '@/lib/disconnect';
import { syncResultMessage } from '@/lib/library-links';
import { shortDate, timeAgo } from '@/lib/relative-time';
import type { Connection } from '@/types/second-brain';
import { DocumentCountLink } from '../document-count-link';
import { SourceLogo } from '../source-logo';
import { SyncHistory } from '../sync-history';
import { AuthorizeCancelled } from './authorize';
import { AuthorizeNoticeDialog } from './authorize-notice';
import { IndexingDone, IndexingProgress } from './indexing-progress';
import type { SourceNotice, UseSourceIntegration } from './types';

const fullDate = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Nunca';

/**
 * The one connection card and the one connection flow for every source:
 * Conectar → autorizar → elegir qué indexar → indexando → chat. See README.md in this folder.
 */
export function SourceConnectionCard({ connection, useIntegration, onRefresh }: { connection: Connection; useIntegration: UseSourceIntegration; onRefresh: () => Promise<void> }) {
 const navigate = useNavigate();
 const [busy, setBusy] = useState(false);
 const [syncing, setSyncing] = useState(false);
 const [progress, setProgress] = useState<SyncProgress | null>(null);
 /** The sync shown is the first read of this source: it uses the indexing block instead of the regular line. */
 const [first, setFirst] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [confirmOpen, setConfirmOpen] = useState(false);
 /** Only for sources with `keepOption`: the box "Borrar también…" is ticked by default. */
 const [erase, setErase] = useState(true);
 /** Exact number of documents the disconnection removes, read when the confirmation opens. */
 const [toRemove, setToRemove] = useState<{ visible: number; hidden: number } | 'error' | null>(null);
 const [showAll, setShowAll] = useState(false);
 /** Which authorisation is waiting behind the integration's notice. */
 const [noticeFor, setNoticeFor] = useState<'connect' | 'reauthorize' | null>(null);
 const [history, setHistory] = useState<SyncHistoryLine[]>([]);
 const [historyError, setHistoryError] = useState(false);
 const refreshHistory = useCallback(async () => {
  try { setHistory(await getSyncHistory(connection.id)); setHistoryError(false); }
  catch { setHistoryError(true); }
 }, [connection.id]);
 useEffect(() => { void refreshHistory(); }, [refreshHistory, connection.lastSync]);

 const saved = useRef<() => void>(() => undefined);
 const onSelectionSaved = useCallback(() => saved.current(), []);
 const lastRun = history.find(line => line.run.status === 'completada')?.run ?? null;
 const integration = useIntegration({ connection, lastRun, onSelectionSaved });
 const { name } = integration;

 async function refresh() { await Promise.all([integration.reload(), onRefresh(), refreshHistory()]); }
 async function sync() {
  setFirst(integration.askReady !== false && !connection.lastSync && !lastRun); setSyncing(true); setError(null); setProgress(null);
  try {
   const result = await runSourceSync(integration.begin, integration.step, setProgress);
   toast.success(syncResultMessage(result.newDocuments, result.updatedDocuments), { action: { label: 'Ver en Biblioteca', onClick: () => navigate({ to: '/biblioteca', search: { fuente: integration.libraryParam } }) } });
  } catch (e) {
   setProgress(null);
   setError(e instanceof Error ? e.message : `No se ha podido sincronizar ${name}.`);
   toast.error('No se pudo sincronizar', { action: { label: 'Reintentar', onClick: () => { void sync(); } } });
  } finally {
   await Promise.all([integration.reload().catch(() => undefined), onRefresh().catch(() => undefined), refreshHistory()]);
   setSyncing(false);
  }
 }
 // Step "elegir qué indexar" finished (in the provider's window or in the integration's picker): indexing starts by itself.
 useEffect(() => { saved.current = () => { if (integration.syncReady !== false) void sync(); }; });

 async function connect(mode: 'connect' | 'reauthorize') {
  setBusy(true); setError(null);
  let authorized = false;
  try {
   await integration.authorize(mode); await refresh(); authorized = true;
   toast.success(mode === 'reauthorize' ? integration.reauth?.done ?? `Permisos de ${name} actualizados` : `Conectado a tu cuenta de ${name}`);
  } catch (e) {
   if (e instanceof AuthorizeCancelled) return;
   const message = e instanceof Error ? e.message : `No se ha podido conectar ${name}.`;
   setError(mode === 'reauthorize' ? `${message} Se mantiene el permiso actual.` : message);
  } finally { setBusy(false); }
  if (!authorized || mode !== 'connect') return;
  if (integration.selection === 'picker') void integration.editSelection();
  else if (integration.selection === 'provider' ? integration.syncReady !== false : integration.syncReady === true) void sync();
 }
 /** Step "autorizar": through the integration's notice first, when it has one. */
 function startConnect(mode: 'connect' | 'reauthorize') { if (integration.authorizeNotice) setNoticeFor(mode); else void connect(mode); }
 async function edit() {
  setError(null); setBusy(true);
  try { await integration.editSelection(); }
  catch (e) { setError(`${e instanceof Error ? e.message : `No se ha podido cambiar qué se indexa en ${name}.`} Se mantiene la selección actual.`); }
  finally { setBusy(false); }
 }
 function askDisconnect() {
  setToRemove(null); setErase(true); setConfirmOpen(true);
  countSourceDocuments(integration.libraryParam).then(setToRemove).catch(() => setToRemove('error'));
 }
 async function unlink() {
  setConfirmOpen(false); setBusy(true); setError(null);
  try { await (keeping && integration.disconnectKeeping ? integration.disconnectKeeping() : integration.disconnect()); setProgress(null); await refresh(); toast.success(`${name} desconectado`); }
  catch (e) { setError(e instanceof Error ? e.message : `No se ha podido desconectar ${name}.`); }
  finally { setBusy(false); }
 }

 const { connected, needsReauth, indexed } = integration;
 const working = busy || syncing;
 /** A source that is only connected so far has no selection to show; one that is not read yet has no documents or history. */
 const selects = integration.selection !== 'none';
 const indexes = selects ? integration.syncReady !== false : integration.syncReady === true;
 /** The user unticked "Borrar también…": what is saved stays. */
 const keeping = !!integration.keepOption && !erase;
 const resumable = history[0]?.run.status === 'en_curso';
 const notices: SourceNotice[] = [
  ...(connected ? integration.notices : []),
  ...(needsReauth ? [{ id: 'reauth', text: integration.reauth?.text ?? `Tu acceso a ${name} necesita renovarse.`, tone: 'danger' as const }]
   : connection.attention ? [{ id: 'attention', text: connection.attention, tone: 'danger' as const }] : []),
 ];
 const shown = showAll || !indexed.maxItems ? indexed.items : indexed.items.slice(0, indexed.maxItems);
 const finished = !syncing && progress?.done === true && !progress.error;
 return <li className="min-w-0 rounded-lg border border-border bg-card p-4">
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div className="flex flex-wrap items-center gap-2 font-medium"><SourceLogo source={connection.source} size="md"/>{name}
     {!(needsReauth && integration.reauth) && <span className={`rounded px-1.5 py-0.5 text-[10px] ${connected ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{connected ? 'Conectado' : 'Desconectado'}</span>}
     {(needsReauth || connection.attention) && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">{needsReauth ? integration.reauth?.badge ?? 'Necesita reautorizar' : 'Requiere atención'}</span>}
    </div>
   <div className="flex flex-wrap gap-2">
    {!connected && <Button size="sm" disabled={busy || !integration.loaded} onClick={() => startConnect('connect')}>{busy ? <Loader2 className="animate-spin"/> : <Plug/>}Conectar</Button>}
    {connected && integration.canSync && <Button variant="outline" size="sm" disabled={working || needsReauth} onClick={() => { void sync(); }}>{syncing ? <Loader2 className="animate-spin"/> : <RefreshCw/>}{resumable && !syncing ? 'Reanudar sincronización' : integration.syncLabel ?? 'Sincronizar ahora'}</Button>}
    {connected && <Button variant={needsReauth ? 'default' : 'outline'} size="sm" disabled={working} onClick={() => startConnect('reauthorize')}>{busy ? <Loader2 className="animate-spin"/> : <KeyRound/>}{integration.reauth?.action ?? 'Reautorizar'}</Button>}
    {(connected || integration.canDisconnect) && <Button variant="ghost" size="sm" disabled={working} onClick={askDisconnect}><Unplug/>Desconectar</Button>}
   </div>
  </div>
  <div className="mt-2 min-w-0">
    {connected
     ? <div className="break-words text-xs text-muted-foreground">{integration.account ?? `Cuenta de ${name}`}{integration.connectedAt && <> · <span className="whitespace-nowrap">Conectado el {shortDate(integration.connectedAt)}</span></>}</div>
     : <div className="text-xs text-muted-foreground">{integration.tagline}</div>}
    {!connected && integration.disconnectedNote && <div className="mt-1 text-xs text-muted-foreground">{integration.disconnectedNote}</div>}
    {connected && indexes && <div className="mt-1 text-xs text-muted-foreground"><DocumentCountLink source={connection.source} count={connection.documentCount} {...(integration.itemsLabel ? { items: integration.itemsLabel } : {})}/> · Última sincronización: <span title={fullDate(connection.lastSync)}>{timeAgo(connection.lastSync)}</span>{connection.lastSync && connection.lastSyncTrigger && ` (${connection.lastSyncTrigger === 'automatica' ? 'automática' : 'manual'})`}</div>}
    {notices.map(notice => notice.tone === 'warning'
     ? <p key={notice.id} role="status" className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">{notice.text}</p>
     : <div key={notice.id} className={`mt-1 text-xs ${notice.tone === 'danger' ? 'text-destructive' : 'text-muted-foreground'}`}>{notice.text}{notice.action && <> · <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={notice.action.onClick}>{notice.action.label}</button></>}</div>)}
  </div>
  {connected && selects && <section aria-label="Qué se indexa" className="mt-3 rounded-md border border-border p-3">
   <div className="flex items-center justify-between gap-3">
    <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Qué se indexa</h3>
    {!indexed.prompt && <button type="button" disabled={working || needsReauth} onClick={() => { void edit(); }} className="text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50">Editar</button>}
   </div>
   {indexed.prompt ? <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
    <p className="text-sm">{indexed.prompt.text}</p>
    <Button size="sm" variant="outline" disabled={working || needsReauth} onClick={() => { void edit(); }}><FolderOpen/>{indexed.prompt.action}</Button>
   </div> : indexed.loading ? <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin"/>Cargando…</p>
   : indexed.error ? <p className="mt-2 text-xs text-muted-foreground">{indexed.error}</p> : <>
    <p className="mt-1 text-sm font-medium">{indexed.summary}</p>
    {shown.length > 0 && <ul className="mt-2 space-y-1">{shown.map(item => <li key={item.id} className="truncate text-xs text-muted-foreground" title={item.label}>{item.label}</li>)}</ul>}
    {indexed.maxItems !== undefined && indexed.items.length > indexed.maxItems && <button type="button" className="mt-2 text-xs text-primary underline-offset-2 hover:underline" onClick={() => setShowAll(!showAll)}>{showAll ? 'Ver menos' : 'Ver todas'}</button>}
   </>}
  </section>}
  {connected && indexes && <SyncHistory lines={history} busy={working} onRetry={() => { void sync(); }}/>}
  {connected && indexes && historyError && <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => { void refreshHistory(); }}>No se pudo cargar el historial · Reintentar</Button>}
  {syncing && first && <IndexingProgress indexed={progress?.newDocuments ?? 0}/>}
  {syncing && !first && <div role="status" className="mt-3 space-y-2">
   <div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin"/>{progress ? `${integration.progressLabel(progress)} · ${progress.newDocuments} nuevos · ${progress.updatedDocuments} actualizados` : `Sincronizando ${name}…`}</div>
   {integration.progressMax !== undefined && progress && <progress className="h-1.5 w-full accent-primary" max={integration.progressMax} value={Math.min(progress.processed, integration.progressMax)}/>}
  </div>}
  {finished && progress && first && progress.newDocuments > 0 && <IndexingDone indexed={progress.newDocuments} onChat={() => { void navigate({ to: '/chat' }); }}/>}
  {finished && progress && !(first && progress.newDocuments > 0) && <div role="status" className="mt-3 flex gap-2 text-sm text-muted-foreground"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary"/><ul className="space-y-0.5">{integration.resultLines(progress).map(line => <li key={line}>{line}</li>)}</ul></div>}
  {connected && !syncing && integration.pendingNote && <p className="mt-3 text-sm text-muted-foreground">{integration.pendingNote}</p>}
  {(error ?? integration.loadError) && <p role="alert" className="mt-3 text-sm text-destructive">{error ?? integration.loadError}</p>}
  {integration.extras}
  {integration.authorizeNotice && <AuthorizeNoticeDialog notice={integration.authorizeNotice} open={noticeFor !== null} onOpenChange={open => { if (!open) setNoticeFor(null); }} onContinue={() => { const mode = noticeFor; setNoticeFor(null); if (mode) void connect(mode); }}/>}
  <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
   <AlertDialogContent>
    <AlertDialogHeader>
     <AlertDialogTitle>¿Desconectar {name}?</AlertDialogTitle>
     <AlertDialogDescription>{toRemove === null ? 'Contando tus documentos…' : toRemove === 'error' ? 'No se ha podido contar tus documentos. Cierra este aviso y vuelve a intentarlo.' : `${keeping && integration.keepOption ? integration.keepOption.keptText : disconnectWarning(name, toRemove.visible, toRemove.hidden, integration.removedItems)}${integration.disconnectNote ? ` ${integration.disconnectNote}` : ''}`}</AlertDialogDescription>
    </AlertDialogHeader>
    {integration.keepOption && <label className="flex items-center gap-2 text-sm"><Checkbox checked={erase} onCheckedChange={value => setErase(value === true)}/>{integration.keepOption.label}</label>}
    <AlertDialogFooter>
     <AlertDialogCancel>Cancelar</AlertDialogCancel>
     <AlertDialogAction disabled={toRemove === null || toRemove === 'error'} onClick={() => { void unlink(); }}>Desconectar</AlertDialogAction>
    </AlertDialogFooter>
   </AlertDialogContent>
  </AlertDialog>
 </li>;
}
