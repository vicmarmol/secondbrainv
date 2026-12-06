import { describe, expect, it } from 'vitest';
import { conversationTitle, resolveLastConversationId } from './conversation';

describe('conversationTitle', () => {
 it('keeps the first character of Guarda en Notion', () => {
  expect(conversationTitle('Guarda en Notion: [Proyecto]')).toBe('Guarda en Notion: [Proyecto]');
 });

 it('trims surrounding whitespace without removing the first message character', () => {
  expect(conversationTitle('  ¿Qué decidimos?  ')).toBe('¿Qué decidimos?');
 });

 it('limits titles to 120 characters', () => {
  expect(conversationTitle(`Guarda ${'x'.repeat(150)}`)).toHaveLength(120);
 });
});

describe('resolveLastConversationId', () => {
 const conversations = [{ id: 'recent' }, { id: 'previous' }];

 it('restores the last open conversation when it still exists', () => {
  expect(resolveLastConversationId(conversations, 'previous')).toBe('previous');
 });

 it('uses the most recent conversation when there is no valid saved id', () => {
  expect(resolveLastConversationId(conversations, null)).toBe('recent');
  expect(resolveLastConversationId(conversations, 'deleted')).toBe('recent');
 });

 it('opens a blank chat when there are no conversations', () => {
  expect(resolveLastConversationId([], null)).toBeNull();
 });
});
