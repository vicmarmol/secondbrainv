import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, FolderOpen, KeyRound, Loader2, Plug, RefreshCw, Unplug } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { beginDriveSync, completeDriveConnect, disconnectDrive, getDriveState, runSourceSync, startDriveConnect, stepDriveSync, type DriveState } from '@/services/drive';
import { getSyncHistory, type SyncHistoryLine } from '@/services/sync-history';
import { driveSummaryLines, driveSummaryOf, type DriveSummary } from '@/lib/drive-sync';
import { syncResultMessage } from '@/lib/library-links';
import { timeAgo } from '@/lib/relative-time';
import type { Connection } from '@/types/second-brain';
import { DocumentCountLink } from './document-count-link';
import { SyncHistory } from './sync-history';
import { folderCountLabel } from '@/lib/drive-folders';
import { authorizeDrive } from './drive-authorize';
import { DriveFolderPicker } from './drive-folder-picker';

const fmt = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Nunca';
const fmtDate = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'long' }).format(new Date(iso));

/** Connection, folder selection and sync. Sync runs through the same engine as every other source. */
export function DriveConnection({ connection, onRefresh }: { connection: Connection; onRefresh: () => Promise<void> }) {
 const navigate = useNavigate();
 const begin = useServerFn(beginDriveSync);
 const step = useServerFn(stepDriveSync);
 const fetchState = useServerFn(getDriveState);
 const startConnect = useServerFn(startDriveConnect);
 const completeConnect = useServerFn(completeDriveConnect);
 const disconnect = useServerFn(disconnectDrive);
 const [state, setState] = useState<DriveState | null>(null);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [confirmOpen, setConfirmOpen] = useState(false);
 const [pickerOpen, setPickerOpen] = useState(false);
 useEffect(() => { fetchState().then(setState).catch(() => setError('No se ha podido comprobar la conexión de Google Drive.')); }, [fetchState]);
 const [syncing, setSyncing] = useState(false);
 const [found, setFound] = useState<number | null>(null);
 const [history, setHistory] = useState<SyncHistoryLine[]>([]);
 async function refreshHistory() { try { setHistory(await getSyncHistory(connection.id)); } catch { /* the card still works without history */ } }
 useEffect(() => { void refreshHistory(); }, [connection.id, connection.lastSync]);
 async function refresh() { await Promise.all([fetchState().then(setState), onRefresh(), refreshHistory()]); }
 async function sync() {
  setSyncing(true); setError(null); setFound(null);
  try {
   const result = await runSourceSync(begin, step, progress => setFound(progress.processed));
   toast.success(syncResultMessage(result.newDocuments, result.updatedDocuments), { action: { label: 'Ver en Biblioteca', onClick: () => navigate({ to: '/biblioteca', search: { fuente: 'drive' } }) } });
  } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido sincronizar Google Drive.'); toast.error('No se pudo sincronizar', { action: { label: 'Reintentar', onClick: () => { void sync(); } } }); }
  finally {
   await Promise.all([fetchState().then(setState).catch(() => undefined), onRefresh().catch(() => undefined), refreshHistory()]);
   setSyncing(false);
  }
 }
 async function connect(reauthorize: boolean) {
  setBusy(true); setError(null);
  try { await authorizeDrive(startConnect, completeConnect); await refresh(); toast.success(reauthorize ? 'Permisos de Google Drive actualizados' : 'Conectado a tu cuenta de Google Drive'); }
  catch (e) { const message = e instanceof Error ? e.message : 'No se ha podido conectar Google Drive.'; setError(reauthorize ? `${message} Se mantiene el permiso actual.` : message); }
  finally { setBusy(false); }
 }
 async function unlink() {
  setConfirmOpen(false); setBusy(true); setError(null);
  try { await disconnect(); await refresh(); toast.success('Google Drive desconectado'); }
  catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido desconectar Google Drive.'); }
  finally { setBusy(false); }
 }
 const connected = state?.connected === true;
 const needsReauth = state?.needsReauth === true;
 const folders = state?.folders ?? [];
 const working = busy || syncing;
 const lastRun = history.find(line => line.run.status === 'completada')?.run;
 const summary: DriveSummary | null = lastRun ? driveSummaryOf(lastRun.progress) : null;
 const resumable = history[0]?.run.status === 'en_curso';
 return <li className="rounded-lg border border-border bg-card p-4">
  <div className="flex flex-wrap items-center gap-4">
   <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
    <div className="flex items-center gap-2 font-medium">Google Drive
     <span className={`rounded px-1.5 py-0.5 text-[10px] ${connected ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{connected ? 'Conectado' : 'Desconectado'}</span>
     {needsReauth && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">Necesita reautorizar</span>}
    </div>
    {connected
     ? <div className="mt-1 truncate text-xs text-muted-foreground">{state?.email ?? 'Cuenta de Google'}{state?.connectedAt && ` · Conectado el ${fmtDate(state.connectedAt)}`}</div>
     : <div className="mt-1 text-xs text-muted-foreground">Tus documentos y PDFs · Solo lectura</div>}
    {connected && folders.length > 0 && <div className="mt-1 text-xs text-muted-foreground"><DocumentCountLink source="Drive" count={connection.documentCount}/> · Última sincronización: <span title={fmt(connection.lastSync)}>{timeAgo(connection.lastSync)}</span>{connection.lastSync && connection.lastSyncTrigger && ` (${connection.lastSyncTrigger === 'automatica' ? 'automática' : 'manual'})`}</div>}
    {needsReauth && <div className="mt-1 text-xs text-destructive">Tu acceso a Google Drive necesita renovarse.</div>}
    {!needsReauth && connection.attention && <div className="mt-1 text-xs text-destructive">{connection.attention}</div>}
   </div>
   <div className="flex flex-wrap gap-2">
    {!connected && <Button size="sm" disabled={busy || !state} onClick={() => connect(false)}>{busy ? <Loader2 className="animate-spin"/> : <Plug/>}Conectar</Button>}
    {connected && folders.length > 0 && <Button variant="outline" size="sm" disabled={working || needsReauth} onClick={() => { void sync(); }}>{syncing ? <Loader2 className="animate-spin"/> : <RefreshCw/>}{resumable && !syncing ? 'Reanudar sincronización' : 'Sincronizar ahora'}</Button>}
    {connected && <Button variant={needsReauth ? 'default' : 'outline'} size="sm" disabled={working} onClick={() => connect(true)}>{busy ? <Loader2 className="animate-spin"/> : <KeyRound/>}Reautorizar</Button>}
    {connected && <Button variant="ghost" size="sm" disabled={working} onClick={() => setConfirmOpen(true)}><Unplug/>Desconectar</Button>}
   </div>
  </div>
  {connected && folders.length === 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
   <p className="text-sm">Elige qué carpetas quieres indexar</p>
   <Button size="sm" variant="outline" disabled={working || needsReauth} onClick={() => setPickerOpen(true)}><FolderOpen/>Elegir carpetas</Button>
  </div>}
  {connected && folders.length > 0 && <div className="mt-3 rounded-md border border-border p-3">
   <div className="flex items-center justify-between gap-3 text-sm">
    <span className="font-medium">{folderCountLabel(folders.length)}</span>
    <button type="button" disabled={working || needsReauth} onClick={() => setPickerOpen(true)} className="text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50">Editar</button>
   </div>
   <ul className="mt-2 space-y-1">
    {folders.map(folder => <li key={folder.id} className="truncate text-xs text-muted-foreground" title={folder.path}>{folder.path}</li>)}
   </ul>
  </div>}
  {connected && <SyncHistory lines={history} busy={working} onRetry={() => { void sync(); }}/>}
  {syncing && <p role="status" className="mt-3 flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin"/>{found === null ? 'Sincronizando Google Drive…' : `Sincronizando Google Drive… ${found} ${found === 1 ? 'archivo revisado' : 'archivos revisados'}`}</p>}
  {!syncing && connected && summary && <div role="status" className="mt-3 flex gap-2 text-sm text-muted-foreground"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary"/><ul className="space-y-0.5">{driveSummaryLines(summary).map(line => <li key={line}>{line}</li>)}</ul></div>}
  {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  {connected && <DriveFolderPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={folders} onSaved={saved => { setState(current => current ? { ...current, folders: saved } : current); toast.success(saved.length ? 'Carpetas guardadas. Sincronizando…' : 'Sin carpetas seleccionadas'); void sync(); }}/>}
  <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
   <AlertDialogContent>
    <AlertDialogHeader>
     <AlertDialogTitle>¿Desconectar Google Drive?</AlertDialogTitle>
     <AlertDialogDescription>Se retirará el permiso de Second Brain en tu cuenta de Google{state?.email ? ` (${state.email})` : ''} y se borrará de aquí. Tus archivos de Drive no se modifican.</AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
     <AlertDialogCancel>Cancelar</AlertDialogCancel>
     <AlertDialogAction onClick={() => { void unlink(); }}>Desconectar</AlertDialogAction>
    </AlertDialogFooter>
   </AlertDialogContent>
  </AlertDialog>
 </li>;
}
