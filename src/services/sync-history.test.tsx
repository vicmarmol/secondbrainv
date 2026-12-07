import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getSyncHistory, groupSyncHistory, shortSyncDate, syncTimeRange, type SyncHistoryRun } from './sync-history';
import { SyncHistory } from '@/components/second-brain/sync-history';

const mocks = vi.hoisted(() => ({ range: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
 const query = { select: () => query, eq: () => query, order: () => query, range: mocks.range };
 return query;
} } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function run(id: number, overrides: Partial<SyncHistoryRun> = {}): SyncHistoryRun {
 return { id: String(id), connection_id: 'connection', user_id: 'owner', started_at: new Date(Date.UTC(2026, 11, 6, 17 - id)).toISOString(),
  finished_at: null, status: 'completada', trigger: 'automatica', new_documents: 0, updated_documents: 0, inaccessible_documents: 32,
  error_message: null, lease_until: null, progress: {}, is_sample: false, ...overrides };
}
describe('Compact sync history rules', () => {
 it('groups five consecutive unchanged runs despite inaccessible counts and mixed triggers', () => {
  const lines = groupSyncHistory(Array.from({ length: 5 }, (_, i) => run(i, { trigger: i === 2 ? 'manual' : 'automatica' })));
  expect(lines).toHaveLength(1);
  expect(lines[0]?.count).toBe(5);
  const line = lines[0];
  if (!line) throw new Error('Missing group');
  expect(syncTimeRange(line)).toBe('14:00 – 18:00');
 });
 it('never groups across changes, errors or running syncs', () => {
  const lines = groupSyncHistory([run(0), run(1, { new_documents: 3 }), run(2), run(3, { status: 'error' }), run(4), run(5, { status: 'en_curso' }), run(6)]);
  expect(lines).toHaveLength(7);
  expect(lines.map(line => line.count)).toEqual([1, 1, 1, 1, 1, 1, 1]);
 });
 it('returns the ten latest grouped lines and completes a group across read batches', async () => {
  const rows = Array.from({ length: 9 }, (_, i) => run(i, { new_documents: 1 }));
  rows.push(...Array.from({ length: 110 }, (_, i) => run(i + 9)));
  rows.push(run(119, { updated_documents: 2 }));
  mocks.range.mockImplementation(async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }));
  const lines = await getSyncHistory('connection');
  expect(lines).toHaveLength(10);
  expect(lines[9]?.count).toBe(110);
  expect(lines[0]?.run.id).toBe('0');
  expect(mocks.range).toHaveBeenCalledTimes(2);
 });
 it('uses Madrid calendar days for today, yesterday and older dates', () => {
  const now = new Date('2026-12-06T19:41:00Z');
  expect(shortSyncDate('2026-12-06T17:00:00Z', now)).toBe('Hoy 18:00');
  expect(shortSyncDate('2026-12-05T13:00:00Z', now)).toBe('Ayer 14:00');
  expect(shortSyncDate('2026-11-20T17:00:00Z', now)).toBe('20 nov 18:00');
 });
 it('starts folded and toggles open and closed', () => {
  render(<SyncHistory lines={groupSyncHistory([run(0)])} busy={false} onRetry={vi.fn()}/>);
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
 });
 it('opens the latest error automatically and invokes the existing retry action', () => {
  const retry = vi.fn();
  render(<SyncHistory lines={groupSyncHistory([run(0, { status: 'error', error_message: 'No se pudo leer Notion.' })])} busy={false} onRetry={retry}/>);
  expect(screen.getByRole('button', { name: 'Ocultar historial' }).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(retry).toHaveBeenCalledTimes(1);
 });
 it('groups unchanged Drive syncs in one line and never repeats the unsupported count', () => {
  const progress = { summary: { found: 5, pdfs: 2, unsupported: 3 } };
  const lines = groupSyncHistory([run(0, { progress }), run(1, { progress }), run(2, { progress, new_documents: 2 })]);
  expect(lines.map(line => line.count)).toEqual([2, 1]);
  render(<SyncHistory lines={lines} busy={false} onRetry={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Ver historial' }));
  expect(screen.getByText(/2 sincronizaciones/)).toBeTruthy();
  expect(screen.queryByText(/no compatibles/)).toBeNull();
 });
});
