import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { startNotionConnect, completeNotionConnect } from '@/services/notion';
import { authorizeNotion } from './notion-authorize';

export function InaccessibleHelpDialog({ open, onOpenChange, onReauthorize }: { open: boolean; onOpenChange: (open: boolean) => void; onReauthorize?: () => Promise<void> | void }) {
 const startConnect = useServerFn(startNotionConnect);
 const completeConnect = useServerFn(completeNotionConnect);
 const [busy, setBusy] = useState(false);
 async function reauthorize() {
  setBusy(true);
  try { await authorizeNotion(startConnect, completeConnect, 'reauthorize'); toast.success('Permisos de Notion actualizados'); onOpenChange(false); await onReauthorize?.(); }
  catch (e) { toast.error(`${e instanceof Error ? e.message : 'No se ha podido reautorizar Notion.'} Se mantiene el permiso actual.`); }
  finally { setBusy(false); }
 }
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent>
  <DialogHeader><DialogTitle>Cómo solucionarlo</DialogTitle><DialogDescription>Second Brain solo puede leer las páginas de Notion compartidas con su integración.</DialogDescription></DialogHeader>
  <ol className="list-decimal space-y-2 pl-5 text-sm">
   <li>En Notion, abre la página (o su página padre) que quieres indexar.</li>
   <li>Pulsa ··· (arriba a la derecha) → «Conexiones» y añade la integración de Second Brain.</li>
   <li>Vuelve aquí y pulsa «Sincronizar ahora» en Conexiones.</li>
  </ol>
  <div className="flex justify-end"><Button onClick={reauthorize} disabled={busy}>{busy ? <Loader2 className="animate-spin"/> : <KeyRound/>}Reautorizar y elegir páginas</Button></div>
 </DialogContent></Dialog>;
}
