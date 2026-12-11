import { useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { getSyncHealthConnections } from '@/services/sync-status';
import { firstSyncPending, syncHealth } from '@/lib/sync-status';
import { timeAgo } from '@/lib/relative-time';
import { Skeleton } from '@/components/ui/skeleton';

export function SyncIndicator({ loading = false }: { loading?: boolean }) {
 const navigate = useNavigate();
 const q = useQuery({ queryKey: ['sync-health'], queryFn: () => getSyncHealthConnections(), refetchInterval: query => (query.state.data?.some(c => c.running) ? 5000 : 30000), refetchOnWindowFocus: true });
 const conns = q.data ?? [];
 if (loading || (!q.data && !q.isError)) return <Skeleton className="sync-status-skeleton" role="status" aria-label="Cargando estado de las fuentes"/>;
 if (!q.data) return <span role="status">No se ha podido comprobar el estado.</span>;
 const health = syncHealth(conns);
 return <div className="sync-indicator">
  <button type="button" className="sync-indicator-btn" data-kind={health.kind} onClick={() => navigate({ to: '/conexiones' })} aria-label={`Estado de sincronización: ${health.label}. Ir a Conexiones`} aria-describedby="sync-health-detail"><span className="status-dot"/><span>{health.label}</span></button>
  <div className="sync-detail" id="sync-health-detail" role="tooltip">
   {conns.length ? conns.map(c => {
    const stale = syncHealth([c]).kind === 'stale';
    const issue = c.attention || c.lastError || (c.failed ? 'La conexión requiere atención. Revisa su estado en Conexiones.' : firstSyncPending(c) ? 'Primera sincronización en curso.' : stale ? 'Han pasado más de 2 horas desde la última sincronización correcta.' : null);
    return <div key={c.id} className="sync-detail-row"><strong>{c.name}</strong><span>Última sincronización: {c.lastOk ? timeAgo(c.lastOk) : firstSyncPending(c) ? 'todavía ninguna' : 'sin sincronizaciones correctas'}</span>{issue && <span>{issue}</span>}</div>;
   }) : <div className="sync-detail-row"><span>No hay conexiones activas.</span></div>}
   <button type="button" className="sync-detail-link" onClick={() => navigate({ to: '/conexiones' })}>Ir a Conexiones →</button>
  </div>
 </div>;
}
