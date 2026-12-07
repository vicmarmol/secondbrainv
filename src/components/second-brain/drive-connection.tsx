import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { KeyRound, Loader2, Plug, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { completeDriveConnect, disconnectDrive, getDriveState, startDriveConnect, type DriveState } from '@/services/drive';
import { authorizeDrive } from './drive-authorize';

const fmtDate = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'long' }).format(new Date(iso));

/** Connection only: authorise, reauthorise and disconnect. Folder selection and sync arrive in later steps. */
export function DriveConnection({ onRefresh }: { onRefresh: () => Promise<void> }) {
 const fetchState = useServerFn(getDriveState);
 const startConnect = useServerFn(startDriveConnect);
 const completeConnect = useServerFn(completeDriveConnect);
 const disconnect = useServerFn(disconnectDrive);
 const [state, setState] = useState<DriveState | null>(null);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [confirmOpen, setConfirmOpen] = useState(false);
 useEffect(() => { fetchState().then(setState).catch(() => setError('No se ha podido comprobar la conexión de Google Drive.')); }, [fetchState]);
 async function refresh() { await Promise.all([fetchState().then(setState), onRefresh()]); }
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
    {needsReauth && <div className="mt-1 text-xs text-destructive">Tu acceso a Google Drive necesita renovarse.</div>}
   </div>
   <div className="flex flex-wrap gap-2">
    {!connected && <Button size="sm" disabled={busy || !state} onClick={() => connect(false)}>{busy ? <Loader2 className="animate-spin"/> : <Plug/>}Conectar</Button>}
    {connected && <Button variant={needsReauth ? 'default' : 'outline'} size="sm" disabled={busy} onClick={() => connect(true)}>{busy ? <Loader2 className="animate-spin"/> : <KeyRound/>}Reautorizar</Button>}
    {connected && <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmOpen(true)}><Unplug/>Desconectar</Button>}
   </div>
  </div>
  {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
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
