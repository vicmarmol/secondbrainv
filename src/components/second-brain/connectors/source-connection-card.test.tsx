import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '@/types/second-brain';
import type { SyncProgress } from '@/services/source-sync';
import { SourceConnectionCard } from './source-connection-card';
import type { SourceIntegration, UseSourceIntegration } from './types';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate, Link: ({ children }: { children: React.ReactNode }) => <a href="/biblioteca">{children}</a> }));
vi.mock('@/services/sync-history', () => ({ getSyncHistory: async () => [], shortSyncDate: () => '', syncTimeRange: () => '' }));
vi.mock('@/services/connections', () => ({ countSourceDocuments: async () => ({ visible: 6, hidden: 0 }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const progress = (over: Partial<SyncProgress>): SyncProgress => ({ done: false, processed: 0, newDocuments: 0, updatedDocuments: 0, inaccessibleDocuments: 0, hasMore: false, error: null, ...over });
const connection = (over: Partial<Connection> = {}): Connection => ({ id: 'c1', name: 'Fuente', source: 'Drive', status: 'Desconectado', lastSync: null, documentCount: 0, ...over });

/** A made-up integration: only data and calls, like a real one. `release` lets the test hold the sync mid-way. */
function fakeIntegration(selection: 'provider' | 'picker' | 'none', start: { connected: boolean; chosen: boolean }, notice = false) {
 const calls: string[] = [];
 let release: () => void = () => undefined;
 const held = new Promise<void>(resolve => { release = resolve; });
 const use: UseSourceIntegration = ({ onSelectionSaved }) => {
  const [connected, setConnected] = useState(start.connected);
  const [chosen, setChosen] = useState(start.chosen);
  const [picker, setPicker] = useState(false);
  const integration: SourceIntegration = {
   name: 'Fuente', libraryParam: 'fuente', tagline: 'Tus cosas', loaded: true, loadError: null, connected, canDisconnect: connected,
   account: 'Cuenta de prueba', connectedAt: '2026-12-07T19:35:20Z', needsReauth: false,
   notices: [{ id: 'n', text: '3 archivos no compatibles', action: { label: 'Ver cuáles', onClick: () => calls.push('notice') } }],
   indexed: chosen ? { summary: '1 carpeta seleccionada', items: [{ id: 'f', label: 'Mi unidad / Actas' }] } : { summary: null, items: [], prompt: { text: 'Elige qué carpetas quieres indexar', action: 'Elegir carpetas' } },
   selection, canSync: chosen,
   progressLabel: p => `${p.processed} revisados`, resultLines: p => [`${p.newDocuments} nuevos`],
   ...(notice ? { authorizeNotice: { title: 'Vas a conectar Fuente', text: 'Verás un aviso.', how: 'Pulsa «Continuar».', confirm: 'Continuar a Fuente' } } : {}),
   async authorize(mode) { calls.push(`authorize:${mode}`); setConnected(true); if (selection === 'provider') setChosen(true); },
   editSelection() { calls.push('edit'); setPicker(true); },
   async begin() { calls.push('begin'); return 'run'; },
   async step() { calls.push('step'); if (calls.filter(c => c === 'step').length === 1) return progress({ processed: 2, newDocuments: 2 }); await held; return progress({ done: true, processed: 4, newDocuments: 4 }); },
   async disconnect() { calls.push('disconnect'); setConnected(false); },
   async reload() { calls.push('reload'); },
   extras: picker ? <button type="button" onClick={() => { setPicker(false); setChosen(true); onSelectionSaved(); }}>Guardar selección</button> : null,
  };
  return integration;
 };
 return { use, calls, release: () => release() };
}
const renderCard = (use: UseSourceIntegration, over: Partial<Connection> = {}) => render(<ul><SourceConnectionCard connection={connection(over)} useIntegration={use} onRefresh={async () => undefined}/></ul>);

describe('Tarjeta y recorrido de conexión comunes', () => {
 it('con selector propio: conectar → autorizar → elegir → indexando → chat', async () => {
  const fake = fakeIntegration('picker', { connected: false, chosen: false });
  renderCard(fake.use);
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  // The picker opens by itself after authorising; nothing is synced before a selection is saved.
  const save = await screen.findByRole('button', { name: 'Guardar selección' });
  expect(fake.calls).toEqual(expect.arrayContaining(['authorize:connect', 'edit']));
  expect(fake.calls).not.toContain('begin');
  fireEvent.click(save);
  expect(await screen.findByText('Estamos leyendo tus documentos')).toBeTruthy();
  expect(await screen.findByText('2 documentos indexados')).toBeTruthy();
  fake.release();
  expect(await screen.findByText('Listo: 4 documentos indexados')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Empezar a preguntar' }));
  expect(navigate).toHaveBeenCalledWith({ to: '/chat' });
 });
 it('con selección en la ventana de la herramienta: la indexación empieza al volver de autorizar', async () => {
  const fake = fakeIntegration('provider', { connected: false, chosen: false });
  renderCard(fake.use);
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  expect(await screen.findByText('Estamos leyendo tus documentos')).toBeTruthy();
  expect(fake.calls).not.toContain('edit');
  fake.release();
  expect(await screen.findByText('Listo: 4 documentos indexados')).toBeTruthy();
 });
 it('conectada: mismo orden de líneas, recuadro y acciones; una sincronización posterior no repite la bienvenida', async () => {
  const fake = fakeIntegration('picker', { connected: true, chosen: true });
  renderCard(fake.use, { status: 'Conectado', lastSync: '2026-12-07T21:00:00Z', documentCount: 6, lastSyncTrigger: 'automatica' });
  const text = document.body.textContent ?? '';
  const order = ['Cuenta de prueba', 'Conectado el 7 dic 2026', '6 documentos', 'Última sincronización', '(automática)', '3 archivos no compatibles', 'Ver cuáles', 'Qué se indexa', 'Editar', '1 carpeta seleccionada', 'Mi unidad / Actas'].map(part => text.indexOf(part));
  expect(order.every(index => index >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(screen.getAllByRole('button').map(b => b.textContent).filter(label => ['Sincronizar ahora', 'Reautorizar', 'Desconectar'].includes(label ?? ''))).toEqual(['Sincronizar ahora', 'Reautorizar', 'Desconectar']);
  fireEvent.click(screen.getByRole('button', { name: 'Sincronizar ahora' }));
  expect(await screen.findByText(/2 revisados · 2 nuevos/)).toBeTruthy();
  expect(screen.queryByText('Estamos leyendo tus documentos')).toBeNull();
  fake.release();
  expect(await screen.findByText('4 nuevos')).toBeTruthy();
 });
 it('desconectar siempre pide confirmación con el número exacto de documentos', async () => {
  const fake = fakeIntegration('picker', { connected: true, chosen: true });
  renderCard(fake.use, { status: 'Conectado', lastSync: '2026-12-07T21:00:00Z' });
  fireEvent.click(screen.getByRole('button', { name: 'Desconectar' }));
  expect(fake.calls).not.toContain('disconnect');
  expect(await screen.findByText('Se quitarán 6 documentos de tu biblioteca. Tus archivos en Fuente no se tocan.')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Desconectar' }));
  await waitFor(() => expect(fake.calls).toContain('disconnect'));
 });
 it('con aviso previo: no se va a autorizar hasta pulsar continuar, y cancelar no conecta', async () => {
  const fake = fakeIntegration('picker', { connected: false, chosen: false }, true);
  renderCard(fake.use);
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  expect(await screen.findByText('Vas a conectar Fuente')).toBeTruthy();
  expect(screen.getByText('Pulsa «Continuar».')).toBeTruthy();
  expect(fake.calls).not.toContain('authorize:connect');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  await waitFor(() => expect(screen.queryByText('Vas a conectar Fuente')).toBeNull());
  expect(fake.calls).not.toContain('authorize:connect');
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Continuar a Fuente' }));
  await screen.findByRole('button', { name: 'Guardar selección' });
  expect(fake.calls).toContain('authorize:connect');
 });
 it('fuente solo conectada: conectar no sincroniza nada y la tarjeta no muestra documentos ni selección', async () => {
  const fake = fakeIntegration('none', { connected: false, chosen: false }, true);
  renderCard(fake.use);
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Continuar a Fuente' }));
  expect(await screen.findByText(/Cuenta de prueba/)).toBeTruthy();
  await waitFor(() => expect(fake.calls).toContain('reload'));
  expect(fake.calls).not.toContain('begin');
  expect(fake.calls).not.toContain('edit');
  expect(screen.queryByText('Qué se indexa')).toBeNull();
  expect(screen.queryByText(/Última sincronización/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sincronizar ahora' })).toBeNull();
  expect(screen.getAllByRole('button').map(b => b.textContent).filter(label => ['Reautorizar', 'Desconectar'].includes(label ?? ''))).toEqual(['Reautorizar', 'Desconectar']);
 });
 it('fuente que aún no se lee: se elige qué indexar igual, pero guardar no sincroniza', async () => {
  const fake = fakeIntegration('picker', { connected: false, chosen: false });
  renderCard(input => ({ ...fake.use(input), syncReady: false, pendingNote: 'La lectura todavía no está activa.' }));
  fireEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Guardar selección' }));
  expect(await screen.findByText('1 carpeta seleccionada')).toBeTruthy();
  expect(screen.getByText('Qué se indexa')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
  expect(screen.getByText('La lectura todavía no está activa.')).toBeTruthy();
  expect(fake.calls).not.toContain('begin');
  expect(screen.queryByText(/Última sincronización/)).toBeNull();
 });
 it('una fuente con clave propia muestra su estado y su botón, y cancelar el formulario no da error', async () => {
  const { AuthorizeCancelled } = await import('./authorize');
  const use: UseSourceIntegration = () => ({
   name: 'Fuente', libraryParam: 'fuente', tagline: 'Tus cosas', loaded: true, loadError: null, connected: true, canDisconnect: true,
   account: 'Clave ••••1234', connectedAt: '2026-12-07T19:35:20Z', needsReauth: true,
   reauth: { badge: 'Caducada', action: 'Reemplazar clave', text: 'Tu clave ha caducado.', done: 'Clave reemplazada' },
   notices: [{ id: 'w', text: 'Tu clave caduca pronto.', tone: 'warning' }], indexed: { summary: null, items: [] }, selection: 'none', canSync: false,
   progressLabel: () => '', resultLines: () => [],
   async authorize() { throw new AuthorizeCancelled(); }, editSelection() { /* nothing */ },
   async begin() { return 'run'; }, async step() { return progress({ done: true }); }, async disconnect() { /* nothing */ }, async reload() { /* nothing */ },
  });
  renderCard(use, { status: 'Conectado' });
  expect(screen.getByText('Caducada')).toBeTruthy();
  expect(screen.queryByText('Conectado')).toBeNull();
  expect(screen.getByText('Tu clave ha caducado.')).toBeTruthy();
  expect(screen.getByText('Tu clave caduca pronto.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Reemplazar clave' }));
  await waitFor(() => expect((screen.getByRole('button', { name: 'Reemplazar clave' }) as HTMLButtonElement).disabled).toBe(false));
  expect(screen.queryByRole('alert')).toBeNull();
 });
 it('una fuente que deja conservar lo guardado: por defecto se borra todo; al desmarcar la casilla se conserva', async () => {
  const calls: string[] = [];
  const use: UseSourceIntegration = () => ({
   name: 'Fuente', libraryParam: 'fuente', tagline: 'Tus cosas', loaded: true, loadError: null, connected: true, canDisconnect: true,
   account: 'Clave ••••1234', connectedAt: '2026-12-07T19:35:20Z', needsReauth: false, notices: [], indexed: { summary: null, items: [] },
   selection: 'none', syncReady: true, canSync: true, itemsLabel: 'actividades',
   keepOption: { label: 'Borrar también las actividades y los datos de salud guardados', keptText: 'Se conservan tus 6 actividades guardadas.' },
   async disconnectKeeping() { calls.push('keep'); },
   progressLabel: () => '', resultLines: () => [],
   async authorize() { /* nothing */ }, editSelection() { /* nothing */ },
   async begin() { return 'run'; }, async step() { return progress({ done: true }); }, async disconnect() { calls.push('erase'); }, async reload() { /* nothing */ },
  });
  renderCard(use, { status: 'Conectado', documentCount: 6 });
  // A source with nothing to choose still shows its count, last sync and "Sincronizar ahora", without the box "Qué se indexa".
  expect(screen.getByText(/Última sincronización/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sincronizar ahora' })).toBeTruthy();
  expect(screen.queryByText('Qué se indexa')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Desconectar' }));
  const box = await screen.findByRole('checkbox');
  expect(box.getAttribute('aria-checked')).toBe('true');
  expect(await screen.findByText(/Se quitarán 6 documentos de tu biblioteca/)).toBeTruthy();
  fireEvent.click(box);
  expect(screen.getByText(/Se conservan tus 6 actividades guardadas\./)).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: 'Desconectar' }).at(-1)!);
  await waitFor(() => expect(calls).toEqual(['keep']));
 });
});
