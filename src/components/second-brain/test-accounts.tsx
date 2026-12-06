import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { getTestAccounts, resetTestAccount, setTestAccount } from '@/lib/test-accounts.functions';

type FinalState = 'pendiente' | 'aprobado';
const stateLabel: Record<FinalState, string> = { pendiente: 'Pendiente de aprobación', aprobado: 'Aprobado sin fuentes (prueba nueva)' };

export function TestAccountsPanel() {
 const list = useServerFn(getTestAccounts);
 const mark = useServerFn(setTestAccount);
 const reset = useServerFn(resetTestAccount);
 const query = useQuery({ queryKey: ['test-accounts'], queryFn: () => list() });
 const qc = useQueryClient();
 const [busy, setBusy] = useState<string | null>(null);
 const [confirm, setConfirm] = useState<{ userId: string; email: string; state: FinalState } | null>(null);
 async function toggle(userId: string, isTest: boolean) {
  setBusy(userId);
  try { await mark({ data: { userId, isTest } }); await qc.invalidateQueries({ queryKey: ['test-accounts'] }); }
  catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
 }
 async function run() {
  if (!confirm) return;
  const c = confirm; setConfirm(null); setBusy(c.userId);
  try { await reset({ data: { userId: c.userId, finalState: c.state } }); toast.success(`${c.email} reiniciada: ${stateLabel[c.state]}.`); await qc.invalidateQueries({ queryKey: ['test-accounts'] }); await qc.invalidateQueries({ queryKey: ['pending-approvals'] }); }
  catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
 }
 return <section className="mt-6 rounded-lg border border-border bg-card p-4">
  <h2 className="font-medium">Cuentas de prueba</h2>
  <p className="mt-1 text-sm text-muted-foreground">Marca las cuentas que usas para probar. Solo las marcadas se pueden reiniciar.</p>
  {query.isPending ? <p className="mt-3 text-sm text-muted-foreground">Cargando cuentas…</p> : query.error ? <p role="alert" className="mt-3 text-sm">{query.error.message}</p> : !query.data.length ? <p className="mt-3 text-sm text-muted-foreground">No hay cuentas de usuario.</p> :
  <ul className="mt-3 divide-y divide-border">{query.data.map(u => <li key={u.userId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
   <div className="min-w-0"><p className="break-all text-sm font-medium">{u.email}</p><p className="mt-1 text-xs text-muted-foreground">Estado: {u.status}</p></div>
   <div className="flex flex-wrap items-center justify-end gap-2">
    <label className="flex items-center gap-2 text-xs"><Switch checked={u.isTest} disabled={busy !== null} onCheckedChange={v => toggle(u.userId, v)} aria-label={`Cuenta de prueba ${u.email}`}/>Cuenta de prueba</label>
    {u.isTest && <><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirm({ userId: u.userId, email: u.email, state: 'pendiente' })}><RotateCcw/>Reiniciar: pendiente</Button><Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirm({ userId: u.userId, email: u.email, state: 'aprobado' })}><RotateCcw/>Reiniciar: aprobado</Button></>}
   </div>
  </li>)}</ul>}
  <AlertDialog open={!!confirm} onOpenChange={o => { if (!o) setConfirm(null); }}>
   <AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>¿Reiniciar {confirm?.email}?</AlertDialogTitle>
     <AlertDialogDescription asChild><div className="space-y-2 text-sm"><p>Se borrarán de esta cuenta:</p><ul className="list-disc pl-5"><li>Sus conexiones y permisos guardados (Notion no se toca)</li><li>Todos sus documentos, incluidos los de ejemplo</li><li>Sus conversaciones y mensajes</li><li>Sus canjes de código de invitación</li></ul><p>Estado final: <strong>{confirm ? stateLabel[confirm.state] : ''}</strong>. El usuario no se elimina.</p></div></AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={run}>Reiniciar</AlertDialogAction></AlertDialogFooter>
   </AlertDialogContent>
  </AlertDialog>
 </section>;
}
