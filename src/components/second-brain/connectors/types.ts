import type { ReactNode } from 'react';
import type { SyncProgress } from '@/services/source-sync';
import type { SyncHistoryRun } from '@/services/sync-history';
import type { Connection } from '@/types/second-brain';

/** Line 3 of the card: shown only when there is something to tell the user. */
export interface SourceNotice { id: string; text: string; /** 'warning' is a highlighted box, for something the user should act on soon. */ tone?: 'muted' | 'danger' | 'warning'; action?: { label: string; onClick: () => void } }

/** Step shown before the provider's consent window, when the user should know what to expect there. */
export interface AuthorizeNotice { title: string; text: string; how: string; confirm: string }

/** Box "Qué se indexa": what the user chose in this source and how to change it. */
export interface SourceIndexed {
 /** "3 carpetas seleccionadas", "12 páginas compartidas"; null while it loads or when nothing is chosen. */
 summary: string | null;
 items: { id: string; label: string }[];
 /** Longer lists are cut and get "Ver todas". */
 maxItems?: number;
 loading?: boolean;
 error?: string | null;
 /** Connected with nothing chosen yet: the box becomes a call to choose. */
 prompt?: { text: string; action: string } | null;
}

/**
 * Everything one integration contributes to the shared card and connection flow.
 * Only data and its own calls: layout, order of steps, history, progress and dialogs live in SourceConnectionCard.
 */
export interface SourceIntegration {
 /** Display name ("Google Drive") and the Library filter value ("drive"). */
 name: string;
 libraryParam: string;
 /** What the source holds, for the disconnect confirmation ("Tus eventos en … no se tocan"); "archivos" when omitted. */
 removedItems?: string;
 /** What the source indexes, for the count on the card ("12 eventos →"); "documentos" when omitted. */
 itemsLabel?: string;
 /** Shown instead of the account while disconnected. */
 tagline: string;
 /** False until the connection state has been read. */
 loaded: boolean;
 loadError: string | null;
 connected: boolean;
 /** A connection that looks connected but lost its credentials can still be disconnected. */
 canDisconnect: boolean;
 /** Line 1: who is connected (workspace name, email…) and since when. */
 account: string | null;
 connectedAt: string | null;
 needsReauth: boolean;
 /**
  * Own wording for a source whose credential is renewed by hand (a pasted key) instead of a provider window:
  * the state shown instead of "Conectado", the button that renews it, the explanation and the confirmation.
  */
 reauth?: { badge: string; action: string; text: string; done: string };
 /** Added to the disconnect confirmation when disconnecting erases something more than documents. */
 disconnectNote?: string;
 /**
  * Only for a source whose owner asked for it (Garmin): the confirmation offers to keep what is already saved.
  * `label` is the ticked-by-default box ("Borrar también…"); `keptText` replaces the count when it is unticked.
  */
 keepOption?: { label: string; keptText: string };
 /** Disconnects through `disconnectSource` with `keepDocuments`; required with `keepOption`. */
 disconnectKeeping?: () => Promise<unknown>;
 /** Shown while disconnected, for a source that kept saved items. */
 disconnectedNote?: string | null;
 notices: SourceNotice[];
 indexed: SourceIndexed;
 /**
  * Where "elegir qué indexar" happens: in the provider's own window during authorisation, or in a picker of ours.
  * 'none' is a source with nothing to choose. With `syncReady: true` it reads everything (Garmin): the first sync starts right after
  * connecting and the card shows count and history without the box "Qué se indexa". Otherwise it is only connected so far: no documents, history or sync.
  */
 selection: 'provider' | 'picker' | 'none';
 /** False for a source built in stages whose reading is not built yet: the selection is saved, but nothing is synced and the card shows no documents or history. */
 syncReady?: boolean;
 /** False while the chat cannot answer from this source yet: its first sync ends with the regular result lines, not with "Empezar a preguntar". */
 askReady?: boolean;
 /** False while there is nothing to sync yet (for example, no folders chosen). */
 canSync: boolean;
 syncLabel?: string;
 pendingNote?: string | null;
 progressLabel(progress: SyncProgress): string;
 progressMax?: number;
 /** Lines shown after a sync started from the card. */
 resultLines(progress: SyncProgress): string[];
 /** When set, the card shows it and only goes to the provider after the user continues. */
 authorizeNotice?: AuthorizeNotice;
 /** Rejecting with AuthorizeCancelled (authorize.ts) means the user backed out: the card shows no error. */
 authorize(mode: 'connect' | 'reauthorize'): Promise<void>;
 /** Opens the selection step ("Editar"). Must call the `onSelectionSaved` it was given once the choice is saved. */
 editSelection(): void | Promise<void>;
 begin: () => Promise<string>;
 step: (input: { data: { runId: string } }) => Promise<SyncProgress>;
 /** Calls the source's server function, which must go through `disconnectSource` (src/lib/sync/disconnect.server.ts). */
 disconnect(): Promise<unknown>;
 reload(): Promise<void>;
 /** Own dialogs: pickers, help, lists. */
 extras?: ReactNode;
}

export interface SourceIntegrationInput {
 connection: Connection;
 /** Latest completed run, for integrations that keep per-run details. */
 lastRun: SyncHistoryRun | null;
 /** Continues the shared flow after the selection step: starts indexing. */
 onSelectionSaved: () => void;
}
export type UseSourceIntegration = (input: SourceIntegrationInput) => SourceIntegration;
