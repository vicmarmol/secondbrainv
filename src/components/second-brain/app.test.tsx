import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Conversation } from '@/types/second-brain';
import { SecondBrainApp } from './app';

const mocks = vi.hoisted(() => ({
 getConversations: vi.fn(), createConversation: vi.fn(), sendMessage: vi.fn(), saveMessage: vi.fn(), discardDraft: vi.fn(), getChatHome: vi.fn(), navigate: vi.fn(),
 looksLikeEventRequest: vi.fn(), interpretEventRequest: vi.fn(), createEventFromDraft: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({ Link: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => <a onClick={onClick}>{children}</a>, useNavigate: () => mocks.navigate, useRouter: () => null }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/services', () => ({ ...mocks, groupFor: () => 'Hoy', getCurrentEmail: async () => 'prueba@example.com', signOut: vi.fn(), renameConversation: vi.fn(), deleteConversation: vi.fn() }));
vi.mock('@/services/billing', () => ({ getBilling: async () => ({ freeAccess: false, hasAccess: true, approvalStatus: 'aprobado' }) }));
vi.mock('@/services/approval', () => ({ pendingApprovalsOptions: { queryKey: ['approvals'], queryFn: async () => [] } }));
vi.mock('@/services/chat-home', () => ({ getChatHome: () => mocks.getChatHome(), getChatUserName: async () => 'Víctor' }));
vi.mock('@/services/source-write', () => ({ SAVE_PATTERN: /^guardar /, interpretSaveRequest: vi.fn(), saveToSource: vi.fn() }));
vi.mock('@/lib/view-as', () => ({ useViewAs: () => null, setViewAs: vi.fn(), viewAsLabel: vi.fn() }));
vi.mock('./settings', () => ({ SettingsView: () => null }));
vi.mock('./connections', () => ({ ConnectionsView: () => null }));
vi.mock('./library', () => ({ LibraryView: () => null }));
vi.mock('./billing', () => ({ BillingView: () => null }));
vi.mock('./alerts', () => ({ AlertsView: () => null }));
vi.mock('@/services/alerts', () => ({ getUnreadAlerts: async () => 0 }));
vi.mock('./sync-indicator', () => ({ SyncIndicator: () => null }));
vi.mock('@/services/event-draft', () => ({ looksLikeEventRequest: (text: string) => mocks.looksLikeEventRequest(text), interpretEventRequest: (input: unknown) => mocks.interpretEventRequest(input), createEventFromDraft: (input: unknown) => mocks.createEventFromDraft(input), eventDraftConflicts: async () => ({ conflicts: [] }) }));

function deferred<T>() {
 let resolve: (value: T) => void = () => { throw new Error('Deferred promise not initialized'); };
 const promise = new Promise<T>(done => { resolve = done; });
 return { promise, resolve };
}

const question = '¿Qué tengo mañana?';
const answer = 'Mañana tienes una reunión a las 10:00.';
const oldConversation: Conversation = { id: 'old', title: 'Anterior', group: 'Hoy', messages: [{ id: 'old-message', role: 'assistant', content: 'Respuesta anterior', citations: [] }] };

function renderChat(view: 'chat' | 'connections' = 'chat') {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 const tree = (next: 'chat' | 'connections') => <QueryClientProvider client={client}><SecondBrainApp view={next}/></QueryClientProvider>;
 const rendered = render(tree(view));
 return { enterChat: () => rendered.rerender(tree('chat')) };
}

describe('chat while initial conversation history is pending', () => {
 beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.getChatHome.mockResolvedValue({ hasDocuments: true, connectedSources: ['calendar'], suggestions: [{ kind: 'AGENDA', label: question, input: question, sources: ['calendar'] }] });
  mocks.createConversation.mockResolvedValue(undefined);
  mocks.looksLikeEventRequest.mockReturnValue(false);
 });

 it.each(['before-answer', 'after-answer', 'suggestion', 'start-asking'] as const)('keeps the sent turn selected when history arrives: %s', async entry => {
  const history = deferred<Conversation[]>();
  const generation = deferred<void>();
  let saved: Conversation | undefined;
  mocks.getConversations.mockImplementationOnce(() => history.promise).mockImplementation(async () => saved ? [saved, oldConversation] : [oldConversation]);
  mocks.sendMessage.mockImplementation(async (id: string, text: string, messageId: string, partial: (text: string) => void) => {
   partial('Mañana tienes');
   await generation.promise;
   saved = { id, title: text, group: 'Hoy', messages: [{ id: messageId, role: 'user', content: text, citations: [] }, { id: 'answer', role: 'assistant', content: answer, citations: [] }] };
  });
  const rendered = renderChat(entry === 'start-asking' ? 'connections' : 'chat');
  if (entry === 'start-asking') {
   // The connector's "Empezar a preguntar" enters the same shell with view="chat".
   mocks.getConversations.mockImplementationOnce(() => history.promise);
   rendered.enterChat();
  }
  if (entry === 'suggestion') {
   fireEvent.click(await screen.findByRole('button', { name: /Qué tengo mañana/ }));
   expect(mocks.sendMessage).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  }
  else {
   fireEvent.change(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' }), { target: { value: question } });
   fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  }
  await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledOnce());
  expect(screen.getByText(question, { selector: '.user-message' })).toBeVisible();
  if (entry === 'after-answer') {
   await act(async () => generation.resolve());
   expect(await screen.findByText(answer)).toBeVisible();
  }
  // This snapshot predates creation of the conversation, even if it arrives after generation.
  await act(async () => history.resolve([oldConversation]));
  expect(screen.getByText(question, { selector: '.user-message' })).toBeVisible();
  if (entry !== 'after-answer') {
   expect(screen.getByText('Mañana tienes')).toBeVisible();
   await act(async () => generation.resolve());
  }
  expect(await screen.findByText(answer)).toBeVisible();
  const selected = screen.getByRole('button', { name: question, pressed: true });
  expect(selected).toBeVisible();
  expect(screen.queryByText('Respuesta anterior')).not.toBeInTheDocument();
  expect(localStorage.getItem('second-brain.last-conversation')).toBe(saved?.id);
 });

 it('starts empty on app entry even with a remembered conversation', async () => {
  mocks.getConversations.mockResolvedValue([oldConversation]);
  localStorage.setItem('second-brain.last-conversation', 'old');
  renderChat();
  await screen.findByRole('button', { name: 'Anterior', pressed: false });
  expect(screen.queryByText('Respuesta anterior')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' })).toHaveValue('');
  expect(mocks.createConversation).not.toHaveBeenCalled();
  expect(localStorage.getItem('second-brain.last-conversation')).toBe('old');
 });

 it('still opens the last conversation from Chat and clears it from Nueva conversación', async () => {
  mocks.getConversations.mockResolvedValue([oldConversation]);
  localStorage.setItem('second-brain.last-conversation', 'old');
  renderChat();
  await screen.findByRole('button', { name: 'Anterior', pressed: false });
  fireEvent.click(screen.getByText('Chat', { selector: 'a' }));
  expect(await screen.findByText('Respuesta anterior')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Anterior', pressed: true })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Nueva conversación' }));
  expect(screen.queryByText('Respuesta anterior')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' })).toHaveValue('');
 });

 it('honors an explicit Chat destination when entering from another app screen', async () => {
  mocks.getConversations.mockResolvedValue([oldConversation]);
  localStorage.setItem('second-brain.last-conversation', 'old');
  const rendered = renderChat('connections');
  await screen.findByText('Anterior', { selector: 'a span' });
  fireEvent.click(screen.getByText('Chat', { selector: 'a' }));
  rendered.enterChat();
  expect(await screen.findByText('Respuesta anterior')).toBeVisible();
 });

 it.each([
  { kind: 'AGENDA', label: question, input: question, sources: ['calendar'] },
  { kind: 'GUARDA', label: 'Guarda una nota en Notion', input: 'Guarda en Notion: ', sources: ['notion'] },
 ])('only fills and focuses the composer on suggestion selection: $kind', async suggestion => {
  mocks.getChatHome.mockResolvedValue({ hasDocuments: false, connectedSources: suggestion.sources, suggestions: [suggestion] });
  mocks.getConversations.mockResolvedValue([]);
  renderChat();
  fireEvent.click(await screen.findByRole('button', { name: suggestion.label }));
  const textbox = screen.getByRole('textbox', { name: 'Pregunta a Second Brain' }) as HTMLTextAreaElement;
  await waitFor(() => expect(textbox).toHaveFocus());
  expect(textbox.value).toBe(suggestion.input);
  expect(textbox.selectionStart).toBe(suggestion.input.length);
  expect(textbox.selectionEnd).toBe(suggestion.input.length);
  expect(mocks.sendMessage).not.toHaveBeenCalled();
  expect(mocks.createConversation).not.toHaveBeenCalled();
  expect(mocks.saveMessage).not.toHaveBeenCalled();
 });

 it.each([true, false])('waits for source data before exposing real suggestions: hasDocuments=%s', async hasDocuments => {
  const home = deferred<{ hasDocuments: boolean; connectedSources: string[]; suggestions: { kind: 'AGENDA'; label: string; input: string; sources: string[] }[] }>();
  mocks.getChatHome.mockReturnValue(home.promise);
  mocks.getConversations.mockResolvedValue([]);
  renderChat();
  await screen.findByRole('status', { name: 'Cargando tus fuentes' });
  expect(screen.queryByRole('button', { name: question })).not.toBeInTheDocument();
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' }), { target: { value: 'Mi pregunta' } });
  // Unknown document availability is not treated as an empty library.
  expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeEnabled();
  await act(async () => home.resolve({ hasDocuments, connectedSources: hasDocuments ? ['calendar'] : [], suggestions: hasDocuments ? [{ kind: 'AGENDA', label: question, input: question, sources: ['calendar'] }] : [] }));
  await waitFor(() => expect(screen.queryByRole('status', { name: 'Cargando tus fuentes' })).not.toBeInTheDocument());
  if (hasDocuments) expect(screen.getByRole('button', { name: question })).toBeEnabled();
  else expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled();
  expect(mocks.navigate).not.toHaveBeenCalled();
 });

 it('does not interpret a failed source read as an empty library', async () => {
  mocks.getChatHome.mockRejectedValue(new Error('Read failed'));
  mocks.getConversations.mockResolvedValue([]);
  renderChat();
  await screen.findByRole('alert');
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' }), { target: { value: 'Mi pregunta' } });
  expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeEnabled();
 });
});

describe('creating from the chat happens inside the conversation', () => {
 const request = 'apúntame Prueba Second Brain mañana a las 8';
 const draft = { title: 'Prueba Second Brain', date: '2026-12-09', endDate: '2026-12-09', allDay: false, start: '08:00', end: '09:00', endProposed: true, timeMissing: false, part: null, location: null, description: null, people: [], calendars: [{ id: 'vicmarmol@gmail.com', label: 'vicmarmol@gmail.com' }], calendarId: 'vicmarmol@gmail.com' };
 const result = { url: 'https://calendar.google.com/x', calendar: 'vicmarmol@gmail.com', title: 'Prueba Second Brain', when: 'miércoles, 9 de diciembre de 2026 · 08:00–09:00', guests: [], indexed: true };
 beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.getChatHome.mockResolvedValue({ hasDocuments: true, connectedSources: [], suggestions: [] });
  mocks.getConversations.mockResolvedValue([]);
  mocks.createConversation.mockResolvedValue(undefined);
  mocks.saveMessage.mockResolvedValue(undefined);
  mocks.looksLikeEventRequest.mockImplementation((text: string) => text === request);
  mocks.interpretEventRequest.mockResolvedValue({ kind: 'draft', draft });
 });
 async function ask() {
  renderChat();
  await waitFor(() => expect(mocks.getConversations).toHaveBeenCalled());
  fireEvent.change(screen.getByRole('textbox', { name: 'Pregunta a Second Brain' }), { target: { value: request } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  return screen.findByRole('region', { name: 'Borrador de evento' });
 }

 it('shows the request as a message, answers with the draft and saves both in the history', async () => {
  const card = await ask();
  expect(screen.getByText(request, { selector: '.user-message' })).toBeVisible();
  expect(card.closest('.assistant-message')).not.toBeNull();
  expect(card.closest('.composer-wrap')).toBeNull();
  expect(screen.getByRole('button', { name: request, pressed: true })).toBeVisible();
  await waitFor(() => expect(mocks.saveMessage).toHaveBeenCalledTimes(2));
  expect(mocks.saveMessage.mock.calls[0]?.[1]).toMatchObject({ role: 'user', content: request });
  expect(mocks.saveMessage.mock.calls[1]?.[1]).toMatchObject({ role: 'assistant', action: { type: 'event', status: 'pending', draft } });
  expect(mocks.sendMessage).not.toHaveBeenCalled();
  expect(mocks.createEventFromDraft).not.toHaveBeenCalled();
 });

 it('turns the same message into the confirmation when saved', async () => {
  mocks.createEventFromDraft.mockResolvedValue({ action: { type: 'event', status: 'done', draft, result } });
  await ask();
  await waitFor(() => expect(mocks.saveMessage).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText(/^Evento creado en vicmarmol@gmail\.com: «Prueba Second Brain» · miércoles, 9 de diciembre de 2026 · 08:00–09:00\./)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Abrir en Google Calendar' })).toHaveAttribute('href', result.url);
  expect(screen.queryByRole('region', { name: 'Borrador de evento' })).not.toBeInTheDocument();
  const sent = mocks.createEventFromDraft.mock.calls[0]?.[0] as { data: { messageId: string } };
  expect(sent.data.messageId).toBe((mocks.saveMessage.mock.calls[1]?.[1] as { id: string }).id);
 });

 it('leaves "Borrador descartado" when discarded', async () => {
  mocks.discardDraft.mockImplementation(async (_id: string, action: object) => ({ ...action, status: 'discarded' }));
  await ask();
  await waitFor(() => expect(mocks.saveMessage).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
  expect(await screen.findByText('Borrador descartado.')).toBeVisible();
  expect(screen.getByText(request, { selector: '.user-message' })).toBeVisible();
  expect(mocks.createEventFromDraft).not.toHaveBeenCalled();
 });

 it('keeps the error in the message when saving fails', async () => {
  mocks.createEventFromDraft.mockResolvedValue({ action: { type: 'event', status: 'failed', draft, error: 'Google Calendar no ha podido crear el evento. No se ha creado nada.' } });
  await ask();
  await waitFor(() => expect(mocks.saveMessage).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Google Calendar no ha podido crear el evento. No se ha creado nada.')).toBeVisible();
 });

 it('shows a reopened pending draft ready to save or discard', async () => {
  mocks.getConversations.mockResolvedValue([{ id: 'c1', title: request, group: 'Hoy', messages: [{ id: 'u1', role: 'user', content: request, citations: [] }, { id: 'a1', role: 'assistant', content: 'Borrador', citations: [], action: { type: 'event', status: 'pending', draft } }] }]);
  renderChat();
  fireEvent.click(await screen.findByRole('button', { name: request, pressed: false }));
  expect(await screen.findByRole('region', { name: 'Borrador de evento' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Descartar' })).toBeEnabled();
 });
});

