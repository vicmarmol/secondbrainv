import { useEffect, useState } from 'react';
import { RefreshCw, Plug, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getConnections, setConnected, syncNow } from '@/services';
import { timeAgo } from '@/lib/relative-time';
import type { Connection, Source } from '@/types/second-brain';
import { NotionConnection } from './notion-connection';
import { DriveConnection } from './drive-connection';
import { driveAvailableFor } from '@/services/drive';
import { DocumentCountLink } from './document-count-link';
import { syncResultMessage, sourceParam } from '@/lib/library-links';
import { useNavigate } from '@tanstack/react-router';

const fmt = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Nunca';

type ConnectionSource = {
 source: Source;
 name: string;
 description: string;
 available: boolean;
};

const connectionSources: ConnectionSource[] = [
 { source: 'Notion', name: 'Notion', description: '', available: true },
 { source: 'Drive', name: 'Google Drive', description: 'Tus documentos y PDFs', available: false },
 { source: 'Granola', name: 'Granola', description: 'Notas de tus reuniones', available: false },
 { source: 'Dropbox', name: 'Dropbox', description: 'Tus archivos', available: false },
 { source: 'Garmin', name: 'Garmin / Strava', description: 'Tu actividad deportiva', available: false },
 { source: 'Gmail', name: 'Gmail', description: 'Tus correos', available: false },
 { source: 'WhatsApp', name: 'WhatsApp', description: 'Tus mensajes', available: false },
];

export function ConnectionsView({ admin = false }: { admin?: boolean }) {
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
 function availableCard(source: ConnectionSource) {
  const c = items?.find(item => item.source === source.source);
  if (!c) return null;
  if (c.source === 'Drive') return <DriveConnection key={c.id} connection={c} onRefresh={async () => setItems(await getConnections())}/>;
  if (c.source === 'Notion') return <NotionConnection key={c.id} connection={c} onRefresh={async () => setItems(await getConnections())}/>;
  const on = c.status === 'Conectado';
  return <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-4">
   <div className="min-w-0 flex-1">
    <div className="flex items-center gap-2 font-medium">{source.name}<span className={`rounded px-1.5 py-0.5 text-[10px] ${on ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{c.status}</span></div>
    <div className="mt-1 text-xs text-muted-foreground"><DocumentCountLink source={c.source} count={c.documentCount}/> · Última sincronización: <span title={fmt(c.lastSync)}>{timeAgo(c.lastSync)}</span>{c.lastSync && c.lastSyncTrigger && ` (${c.lastSyncTrigger === 'automatica' ? 'automática' : 'manual'})`}</div>
   </div>
   <div className="flex gap-2">
    {on && <Button variant="outline" size="sm" disabled={busy === c.id} onClick={() => sync(c)}><RefreshCw/>Sincronizar ahora</Button>}
    <Button variant={on ? 'ghost' : 'default'} size="sm" disabled={busy === c.id} onClick={() => run(c.id, () => setConnected(c.id, !on), on ? `${source.name} desconectado` : `${source.name} conectado`)}>{on ? <><Unplug/>Desconectar</> : <><Plug/>Conectar</>}</Button>
   </div>
  </li>;
 }
 if (error) return <div className="future-page"><p>{error}</p></div>;
 if (!items) return <div className="future-page"><p>Cargando conexiones…</p></div>;
 // Drive is temporarily admin-only (DRIVE_ADMIN_ONLY in src/lib/drive.ts); the same single flag still decides the group.
 const sources = connectionSources.map(source => source.source === 'Drive' ? { ...source, available: driveAvailableFor(admin) } : source);
 const available = sources.filter(source => source.available);
 const upcoming = sources.filter(source => !source.available);
 return <div className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
  <h1 className="text-2xl font-semibold">Conexiones</h1>
  <p className="mt-1 text-sm text-muted-foreground">Tus fuentes de información, en un solo lugar.</p>
  <section aria-labelledby="available-connections" className="mt-6">
   <h2 id="available-connections" className="text-sm font-semibold">Disponibles</h2>
   <ul className="mt-3 grid gap-3">{available.map(availableCard)}</ul>
  </section>
  <section aria-labelledby="upcoming-connections" className="mt-8">
   <h2 id="upcoming-connections" className="text-sm font-semibold">Próximamente</h2>
   <ul className="mt-3 grid gap-2">{upcoming.map(source => <li key={source.source} className="rounded-lg border border-border bg-muted/20 p-4 text-muted-foreground">
    <div className="flex items-center gap-2 text-sm font-medium">{source.name}<span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">Próximamente</span></div>
    <p className="mt-1 text-xs">{source.description}</p>
   </li>)}</ul>
  </section>
 </div>;
}
