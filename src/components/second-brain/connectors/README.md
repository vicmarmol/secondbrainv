# Connectors: one card, one connection flow

Every source in Conexiones (Notion, Google Drive and whatever comes next: Granola, Dropbox, Gmail…) uses the
same card and the same steps. A new integration never copies the card or writes its own flow.

## The flow (always in this order)

1. **Conectar** – the button on the card.
2. **Autorizar** – the provider's consent window (`authorize.ts`, exchanged in an authenticated server function).
3. **Elegir qué indexar** – either inside the provider's own window (`selection: 'provider'`, Notion) or in a
   picker of ours (`selection: 'picker'`, Drive's folder panel), which opens by itself after authorising.
4. **Indexando** – the first sync starts by itself and shows `IndexingProgress` (the same block as `/bienvenida/indexando`).
5. **Chat** – `IndexingDone` offers "Empezar a preguntar".

"Editar" in the box "Qué se indexa" re-enters at step 3 and continues with a sync.

## The card (`source-connection-card.tsx`)

1. Line 1: connected account · "Conectado el 7 dic 2026".
2. Line 2: "N documentos →" · "Última sincronización: hace X (automática/manual)".
3. Line 3, only when there is something to say: the integration's `notices` (with an action that opens its own dialog).
4. Box "Qué se indexa" with "Editar" at the top right.
5. Collapsed history (`../sync-history.tsx`): unchanged syncs grouped; per-source details never repeated per line.
6. Actions, in this order: Sincronizar ahora, Reautorizar, Desconectar (always behind a confirmation).

## Adding an integration

1. Server: register a connector in `src/lib/sync/registry.server.ts` (sync) and add its authenticated server
   functions (state, connect, disconnect, begin/step). Nothing privileged runs in a loader or on first render.
2. Client: write `use-<source>-integration.tsx` returning a `SourceIntegration` (`types.ts`). It supplies only its
   own data: connected account, what is indexed and how it is edited, notices, labels, and its selection step.
   Its own dialogs go in `extras`; after the selection is saved it calls `onSelectionSaved()`.
3. Add the hook to `registry.ts`. Do not add markup to `connections.tsx`.

If a new source needs something the card cannot express, extend `SourceIntegration` and the shared card so every
source gets it; do not fork the card.
