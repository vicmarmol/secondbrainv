import { beginNotionSync, getNotionShared, getNotionState, stepNotionSync } from '@/lib/notion.functions';
export { startNotionConnect, completeNotionConnect, disconnectNotion } from '@/lib/notion-oauth.functions';

export type NotionState = Awaited<ReturnType<typeof getNotionState>>;
export type NotionProgress = Awaited<ReturnType<typeof stepNotionSync>>;
export { runSourceSync as syncNotion } from './source-sync';
export type NotionShared = Awaited<ReturnType<typeof getNotionShared>>;
export { beginNotionSync, getNotionShared, getNotionState, stepNotionSync };