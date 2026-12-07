export type Source = 'Notion' | 'Drive' | 'Dropbox' | 'Granola' | 'Garmin' | 'Gmail' | 'WhatsApp' | 'Subidos manualmente';
export type DocumentType = 'nota' | 'PDF' | 'reunión' | 'entreno' | 'documento' | 'presentación' | 'transcripción';
export interface Chunk { id: string; text: string }
export interface Document { id: string; title: string; source: Source; type: DocumentType; date: string; status: 'Indexado' | 'Procesando' | 'Error' | 'Sin acceso' | 'Sin texto'; summary: string; tags: string[]; chunks: Chunk[]; content?: string; externalUrl?: string; folderPath?: string | null; originalName?: string | null; excluded?: boolean; inaccessible?: boolean; createdAt?: string; updatedAt?: string }
/** `removed`: the cited document is no longer in the library; `document` is the snapshot kept with the message. */
export interface Citation { document: Document; chunkId: string; removed?: true }
export interface Message { id: string; role: 'user' | 'assistant'; content: string; citations: Citation[]; kind?: 'conflict' | 'rides' | undefined; retrieved?: { document_id: string; title: string; source: string; modified_at: string; excerpt: string; rank: number }[]; conflicts?: { document_id: string; version: string }[]; difference?: string; feedback?: 'helpful' | 'unhelpful' | undefined }
export interface Conversation { id: string; title: string; group: 'Hoy' | 'Ayer' | 'Anteriores'; updatedAt?: string; messages: Message[] }
export interface Connection { id: string; name: string; source: Source; status: 'Conectado' | 'Desconectado' | 'Próximamente'; lastSync: string | null; documentCount: number; attention?: string | null; lastSyncTrigger?: 'manual' | 'automatica' | null }
export interface RideWeek { week: string; current: number; previous: number }
