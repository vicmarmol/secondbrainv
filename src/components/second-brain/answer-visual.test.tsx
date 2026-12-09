import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AssistantMessage } from './message';
import type { Citation, Message } from '@/types/second-brain';

const doc = (id: string, title: string) => ({ document: { id, title, source: 'Garmin', type: 'entreno', date: '2026-09-10' }, chunkId: `chunk-${id}` }) as unknown as Citation;
const base = { title: 'Actividades en bici', period: 'del 1 de enero de 2026 al 9 de diciembre de 2026', synced: null, zoneNote: false, unit: '', axis: '', points: [], more: 0 };
const message = (over: Partial<Message>): Message => ({ id: 'm', role: 'assistant', content: 'Respuesta.', citations: [doc('a', 'Superbagneres'), doc('b', 'Bonaigua')], ...over });

describe('Fuentes de una respuesta sobre actividades', () => {
 it('en una tabla no hay tarjetas de fuentes: el nombre de cada actividad abre su fuente', () => {
  const onCitation = vi.fn();
  render(<AssistantMessage animate={false} onCitation={onCitation} onFeedback={() => {}} message={message({ visual: { ...base, kind: 'table', columns: ['Actividad', 'Fecha'], rows: [['Superbagneres', '10 sept 2026'], ['Bonaigua', '2 ago 2026']], rowIds: ['a', 'b'] } })}/>);
  expect(screen.queryByText(/fuentes consultadas/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Bonaigua' }));
  expect(onCitation).toHaveBeenCalledWith(expect.objectContaining({ chunkId: 'chunk-b' }));
 });
 it('una respuesta de texto con un dato concreto mantiene sus tarjetas de fuentes', () => {
  render(<AssistantMessage animate={false} onCitation={() => {}} onFeedback={() => {}} message={message({ visual: { ...base, kind: 'none', columns: [], rows: [] } })}/>);
  expect(screen.getByText('2 fuentes consultadas')).toBeTruthy();
 });
});
