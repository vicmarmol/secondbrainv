export const CONVERSATION_TITLE_MAX_LENGTH = 120;

/** Titles always start at the first non-whitespace character of the message. */
export function conversationTitle(message: string): string {
 return message.trim().slice(0, CONVERSATION_TITLE_MAX_LENGTH);
}

/** Restores the last open conversation, falling back to the most recently updated one. */
export function resolveLastConversationId<T extends { id: string }>(conversations: T[], lastId: string | null): string | null {
 if (lastId && conversations.some(conversation => conversation.id === lastId)) return lastId;
 return conversations[0]?.id ?? null;
}
