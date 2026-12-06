import { useEffect, useState } from 'react';
import { RefreshCw, Plug, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getConnections, setConnected, syncNow } from '@/services';
import { timeAgo } from '@/lib/relative-time';
import type { Connection } from '@/types/second-brain';
import { NotionConnection } from './notion-connection';
import { DocumentCountLink } from './document-count-link';
import { syncResultMessage, sourceParam } from '@/lib/library-links';
import { useNavigate } from '@tanstack/react-router';

const fmt = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Nunca';

export function ConnectionsView() {
 const [items, setItems] = useState<Connection[] | null>(null);
 const [error, setError] = useState<string | null>(null);
 const [busy, setBusy] = useState<string | null>(null);
 const navigate = useNavigate();
 useEffect(() => { getConnections().then(setItems).catch((e: Error) => setError(e.message)); }, []);
 async function run(id: string, action: () => Promise<Connection>, ok: string) {
  setBusy(id);
  try { const c = await action(); setItems(prev => prev?.map(i => i.id === c.id ? c : i) ?? prev); toast.success(ok); }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(null); }
 }
 async function sync(c: Connection) {
  setBusy(c.id);
  try { const u = await syncNow(c.id); setItems(prev => prev?.map(i => i.id === u.id ? u : i) ?? prev); toast.success(syncResultMessage(0, 0), { action: { label: 'Ver en Biblioteca', onClick: () => navigate({ to: '/biblioteca', search: { fuente: sourceParam(c.source) } }) } }); }
  catch { toast.error('No se pudo sincronizar', { action: { label: 'Reintentar', onClick: () => { void sync(c); } } }); }
  finally { setBusy(null); }
 }
 if (error) return <div className="future-page"><p>{error}</p></div>;
 if (!items) return <div className="future-page"><p>Cargando conexiones…</p></div>;
 return <div className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
  <h1 className="text-2xl font-semibold">Conexiones</h1>
  <p className="mt-1 text-sm text-muted-foreground">Tus fuentes de información, en un solo lugar.</p>
  <ul className="mt-6 grid gap-3">{items.map(c => {
   if (c.source === 'Notion') return <NotionConnection key={c.id} connection={c} onRefresh={async () => setItems(await getConnections())}/>;
   const soon = c.status === 'Próximamente', on = c.status === 'Conectado';
   return <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-4">
    <div className="min-w-0 flex-1">
     <div className="flex items-center gap-2 font-medium">{c.name}<span className={`rounded px-1.5 py-0.5 text-[10px] ${on ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{c.status}</span></div>
     <div className="mt-1 text-xs text-muted-foreground"><DocumentCountLink source={c.source} count={c.documentCount}/> · Última sincronización: <span title={fmt(c.lastSync)}>{timeAgo(c.lastSync)}</span>{c.lastSync && c.lastSyncTrigger && ` (${c.lastSyncTrigger === 'automatica' ? 'automática' : 'manual'})`}</div>
    </div>
    {!soon && <div className="flex gap-2">
     {on && <Button variant="outline" size="sm" disabled={busy === c.id} onClick={() => sync(c)}><RefreshCw/>Sincronizar ahora</Button>}
     <Button variant={on ? 'ghost' : 'default'} size="sm" disabled={busy === c.id} onClick={() => run(c.id, () => setConnected(c.id, !on), on ? `${c.name} desconectado` : `${c.name} conectado`)}>{on ? <><Unplug/>Desconectar</> : <><Plug/>Conectar</>}</Button>
    </div>}
   </li>; })}</ul>
 </div>;
}
