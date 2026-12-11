import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SyncHealthConnection } from '@/lib/sync-status';
import { SyncIndicator } from './sync-indicator';

const mocks = vi.hoisted(() => ({ read: vi.fn(), navigate: vi.fn() }));
vi.mock('@/services/sync-status', () => ({ getSyncHealthConnections: () => mocks.read() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => mocks.navigate }));

describe('source health loading', () => {
 it('does not expose an empty source state before the read completes', async () => {
  let finish: (rows: SyncHealthConnection[]) => void = () => { throw new Error('Not initialized'); };
  mocks.read.mockReturnValue(new Promise<SyncHealthConnection[]>(resolve => { finish = resolve; }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(<QueryClientProvider client={client}><SyncIndicator/></QueryClientProvider>);
  expect(container.querySelector('[data-kind="none"]')).toBeNull();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  await act(async () => finish([]));
  await waitFor(() => expect(container.querySelector('[data-kind="none"]')).not.toBeNull());
 });

 it('keeps health hidden while chat source data is still pending', async () => {
  mocks.read.mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container, rerender } = render(<QueryClientProvider client={client}><SyncIndicator loading/></QueryClientProvider>);
  await waitFor(() => expect(client.getQueryData(['sync-health'])).toEqual([]));
  expect(container.querySelector('[data-kind="none"]')).toBeNull();
  rerender(<QueryClientProvider client={client}><SyncIndicator/></QueryClientProvider>);
  expect(container.querySelector('[data-kind="none"]')).not.toBeNull();
 });
});