import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Moon, Sun, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { loadSampleData, deleteSampleData } from '@/services';
import { getIndexingCounts } from '@/services/indexing';
import { setViewAs, type ViewAs } from '@/lib/view-as';
import { ApprovalRequests } from './approval-requests';
import { TestAccountsPanel } from './test-accounts';
import { InvitePanel } from './invite-panel';

type SettingsViewProps = {
 admin?: boolean;
 dark: boolean;
 onDarkChange: (dark: boolean) => void;
 pendingCount?: number;
};

export function SettingsView({ admin = false, dark, onDarkChange, pendingCount = 0 }: SettingsViewProps) {
 const [busy, setBusy] = useState(false);
 const queryClient = useQueryClient();
 const sampleQuery = useQuery({
  queryKey: ['settings-sample-documents'],
  queryFn: async () => (await getIndexingCounts()).sampleDocuments,
 });
 async function load() {
  setBusy(true);
  try { await loadSampleData(); toast.success('Datos de ejemplo cargados'); setTimeout(() => window.location.assign('/biblioteca'), 600); }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }
 async function remove() {
  if (!window.confirm('¿Eliminar todos los datos de ejemplo? Tus datos reales no se tocan.')) return;
  setBusy(true);
  try {
   await deleteSampleData();
   toast.success('Datos de ejemplo eliminados');
   await queryClient.invalidateQueries({ queryKey: ['settings-sample-documents'] });
  }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(false); }
 }
 return <div className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
  <h1 className="text-2xl font-semibold">Ajustes</h1>
  <p className="mt-1 text-sm text-muted-foreground">Configura tu espacio personal.</p>
  <Tabs key={admin ? 'admin' : 'general'} defaultValue="general">
   <TabsList className="mt-6">
    <TabsTrigger value="general">General</TabsTrigger>
    {admin && <TabsTrigger value="administracion">Administración{pendingCount > 0 && <span className="ml-1 text-xs font-semibold text-primary" aria-label={`${pendingCount} solicitudes pendientes`}>{pendingCount}</span>}</TabsTrigger>}
   </TabsList>
   <TabsContent value="general">
    <section className="mt-6 rounded-lg border border-border bg-card p-4">
     <h2 className="font-medium">Apariencia</h2>
     <div className="theme-picker mt-4" aria-label="Apariencia"><Button variant="ghost" aria-pressed={!dark} onClick={() => onDarkChange(false)}><Sun/>Claro</Button><Button variant="ghost" aria-pressed={dark} onClick={() => onDarkChange(true)}><Moon/>Oscuro</Button></div>
    </section>
    {(sampleQuery.data ?? 0) > 0 && <section className="mt-6 rounded-lg border border-border bg-card p-4">
     <h2 className="font-medium">Datos de ejemplo</h2>
     <p className="mt-1 text-sm text-muted-foreground">Añade 20 documentos y 5 conversaciones de ejemplo para explorar la aplicación. No cambia tus conexiones y puedes eliminarlos cuando quieras. Solo tú podrás verlos.</p>
     <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={remove} disabled={busy}><Trash2/>Eliminar datos de ejemplo</Button></div>
    </section>}
   </TabsContent>
   {admin && <TabsContent value="administracion">
    <ApprovalRequests/><InvitePanel/><TestAccountsPanel/>
    <section className="mt-6 rounded-lg border border-border bg-card p-4">
     <label className="view-as"><span>Ver como</span><select aria-label="Ver como" value="" onChange={e => { const v = e.target.value; const next: ViewAs = v === 'expired' ? { kind: 'expired' } : v ? { kind: 'trial', days: Number(v) as 1 | 3 | 7 } : null; setViewAs(next); }}><option value="">Admin (mi vista normal)</option><option value="7">Usuario en prueba · 7 días</option><option value="3">Usuario en prueba · 3 días</option><option value="1">Usuario en prueba · 1 día</option><option value="expired">Usuario con prueba vencida</option></select></label>
    </section>
    <section className="mt-6 rounded-lg border border-border bg-card p-4">
     <h2 className="font-medium">Datos de ejemplo</h2>
     <p className="mt-1 text-sm text-muted-foreground">Añade 20 documentos y 5 conversaciones de ejemplo para explorar la aplicación. No cambia tus conexiones y puedes eliminarlos cuando quieras. Solo tú podrás verlos.</p>
     <div className="mt-4 flex flex-wrap gap-2"><Button onClick={load} disabled={busy}><Database/>{busy ? 'Cargando…' : 'Cargar'}</Button>
     <Button variant="outline" onClick={remove} disabled={busy}><Trash2/>Eliminar</Button></div>
    </section>
   </TabsContent>}
  </Tabs>
 </div>;
}
