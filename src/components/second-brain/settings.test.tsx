import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from './settings';

const getIndexingCounts = vi.fn();
const setViewAs = vi.fn();
vi.mock('@/services', () => ({ loadSampleData: vi.fn(), deleteSampleData: vi.fn() }));
vi.mock('@/services/indexing', () => ({ getIndexingCounts: (...args: unknown[]) => getIndexingCounts(...args) }));
vi.mock('@/lib/view-as', () => ({ setViewAs: (...args: unknown[]) => setViewAs(...args) }));
vi.mock('./approval-requests', () => ({ ApprovalRequests: () => <div>Solicitudes pendientes</div> }));
vi.mock('./invite-panel', () => ({ InvitePanel: () => <div>Código de invitación</div> }));
vi.mock('./test-accounts', () => ({ TestAccountsPanel: () => <div>Cuentas de prueba</div> }));

function renderSettings({ admin = false, samples = 0, pendingCount = 0 } = {}) {
 getIndexingCounts.mockResolvedValue({ sampleDocuments: samples });
 const onDarkChange = vi.fn();
 const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 const view = (nextAdmin = admin) => <QueryClientProvider client={queryClient}><SettingsView admin={nextAdmin} dark={false} onDarkChange={onDarkChange} pendingCount={pendingCount}/></QueryClientProvider>;
 const rendered = render(view());
 return { onDarkChange, queryClient, setAdmin: (nextAdmin: boolean) => rendered.rerender(view(nextAdmin)) };
}

describe('Settings access and sample-data visibility', () => {
 beforeEach(() => { vi.clearAllMocks(); });

 it('does not expose Administration to a non-admin', async () => {
  renderSettings();
  expect(screen.queryByRole('tab', { name: /Administración/ })).not.toBeInTheDocument();
  await waitFor(() => expect(getIndexingCounts).toHaveBeenCalledOnce());
  expect(screen.queryByRole('button', { name: 'Eliminar datos de ejemplo' })).not.toBeInTheDocument();
 });

 it('shows Administration and its pending counter only to admin', async () => {
  renderSettings({ admin: true, pendingCount: 2 });
  const tab = screen.getByRole('tab', { name: /Administración 2/ });
  fireEvent.mouseDown(tab);
  expect(screen.getByLabelText('Ver como')).toBeInTheDocument();
  expect(screen.getByText('Solicitudes pendientes')).toBeInTheDocument();
  expect(screen.getByText('Código de invitación')).toBeInTheDocument();
  expect(screen.getByText('Cuentas de prueba')).toBeInTheDocument();
 });

 it('omits the Administration counter when there are no pending requests', () => {
  renderSettings({ admin: true });
  expect(screen.getByRole('tab', { name: 'Administración' })).toBeInTheDocument();
 });

 it('returns to General when Administration is hidden during view-as', () => {
  const { setAdmin } = renderSettings({ admin: true });
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Administración' }));
  expect(screen.getByLabelText('Ver como')).toBeInTheDocument();
  setAdmin(false);
  expect(screen.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('button', { name: 'Claro' })).toBeVisible();
  expect(screen.queryByRole('tab', { name: /Administración/ })).not.toBeInTheDocument();
 });

 it('shows General sample deletion only when sample documents exist', async () => {
  renderSettings({ samples: 20 });
  expect(await screen.findByRole('button', { name: 'Eliminar datos de ejemplo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cargar' })).not.toBeInTheDocument();
 });

 it('keeps the existing appearance control behavior in General', () => {
  const { onDarkChange } = renderSettings();
  fireEvent.click(screen.getByRole('button', { name: 'Oscuro' }));
  expect(onDarkChange).toHaveBeenCalledWith(true);
 });
});
