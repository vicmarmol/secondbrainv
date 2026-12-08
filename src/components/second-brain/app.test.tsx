import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Conversation } from '@/types/second-brain';
import { SecondBrainApp } from './app';

const mocks = vi.hoisted(() => ({
 getConversations: vi.fn(), createConversation: vi.fn(), sendMessage: vi.fn(), getChatHome: vi.fn(), navigate: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>, useNavigate: () => mocks.navigate }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/services', () => ({ ...mocks, groupFor: () => 'Hoy', getCurrentEmail: async () => 'prueba@example.com', signOut: vi.fn(), renameConversation: vi.fn(), deleteConversation: vi.fn() }));
vi.mock('@/services/billing', () => ({ getBilling: async () => ({ freeAccess: false, hasAccess: true, approvalStatus: 'aprobado' }) }));
vi.mock('@/services/approval', () => ({ pendingApprovalsOptions: { queryKey: ['approvals'], queryFn: async () => [] } }));
vi.mock('@/services/chat-home', () => ({ getChatHome: () => mocks.getChatHome() }));
vi.mock('@/services/source-write', () => ({ SAVE_PATTERN: /^guardar /, interpretSaveRequest: vi.fn() }));
vi.mock('@/lib/view-as', () => ({ useViewAs: () => null, setViewAs: vi.fn(), viewAsLabel: vi.fn() }));
vi.mock('./settings', () => ({ SettingsView: () => null }));
vi.mock('./connections', () => ({ ConnectionsView: () => null }));
vi.mock('./library', () => ({ LibraryView: () => null }));
vi.mock('./billing', () => ({ BillingView: () => null }));
vi.mock('./sync-indicator', () => ({ SyncIndicator: () => null }));
vi.mock('./save-draft', () => ({ SaveDraftCard: () => null }));
vi.mock('@/services/event-draft', () => ({ looksLikeEventRequest: () => false, interpretEventRequest: vi.fn() }));
vi.mock('./event-draft', () => ({ EventDraftCard: () => null }));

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
  mocks.getChatHome.mockResolvedValue({ hasDocuments: true, connectedSources: [], suggestions: [{ kind: 'AGENDA', label: question, autoSend: true }] });
  mocks.createConversation.mockResolvedValue(undefined);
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
  if (entry === 'suggestion') fireEvent.click(await screen.findByRole('button', { name: /Qué tengo mañana/ }));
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

 it('still restores the last conversation when no question was sent', async () => {
  mocks.getConversations.mockResolvedValue([oldConversation]);
  localStorage.setItem('second-brain.last-conversation', 'old');
  renderChat();
  expect(await screen.findByText('Respuesta anterior')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Anterior', pressed: true })).toBeVisible();
 });
});