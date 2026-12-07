import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { driveSummaryOf, unsupportedLabel } from '@/lib/drive-sync';
import { shortSyncDate, syncTimeRange, type SyncHistoryLine } from '@/services/sync-history';

export function SyncHistory({ lines, busy, onRetry }: { lines: SyncHistoryLine[]; busy: boolean; onRetry: () => void }) {
 const id = useId();
 const latest = lines[0]?.run;
 const [toggle, setToggle] = useState<{ runId: string; open: boolean } | null>(null);
 if (!latest) return null;
 const open = toggle?.runId === latest.id ? toggle.open : latest.status === 'error';
 return <div className="mt-1">
  <Button variant="link" size="sm" className="h-6 px-0 text-xs" aria-expanded={open} aria-controls={id} onClick={() => setToggle({ runId: latest.id, open: !open })}>
   {open ? 'Ocultar historial' : 'Ver historial'}{open ? <ChevronUp/> : <ChevronDown/>}
  </Button>
  {open && <ul id={id} className="mt-1 space-y-1.5 border-l border-border pl-3">
   {lines.map(({ run, count, oldest }) => <li key={run.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <span className="text-muted-foreground">{shortSyncDate(run.started_at)}</span>
    <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{run.trigger === 'automatica' ? 'Automática' : 'Manual'}</span>
    {run.status === 'error' ? <>
     <span className="rounded bg-danger/10 px-1.5 py-0.5 text-danger">Con error</span>
     <span className="max-w-full break-words text-danger" title={run.error_message ?? undefined}>{(run.error_message || 'No se pudo sincronizar.').slice(0, 180)}{(run.error_message?.length ?? 0) > 180 ? '…' : ''}</span>
     {run.id === latest.id && <Button variant="outline" size="sm" className="h-6 text-danger" disabled={busy} onClick={onRetry}><RefreshCw/>Reintentar</Button>}
    </> : run.status === 'en_curso' ? <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">En curso</span> : <>
     {run.new_documents > 0 && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">+{run.new_documents} nuevos</span>}
     {run.updated_documents > 0 && <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{run.updated_documents} actualizados</span>}
     {(driveSummaryOf(run.progress)?.unsupported ?? 0) > 0 && count === 1 && <span className="text-muted-foreground">{unsupportedLabel(driveSummaryOf(run.progress)?.unsupported ?? 0)}</span>}
     {run.new_documents === 0 && run.updated_documents === 0 && <span className="text-muted-foreground">Sin cambios{count > 1 && ` · ${count} sincronizaciones (${syncTimeRange({ run, count, oldest })})`}</span>}
    </>}
   </li>)}
  </ul>}
 </div>;
}