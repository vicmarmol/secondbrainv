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

A source with nothing to choose (Garmin Connect: every activity is read) uses `selection: 'none'` with `syncReady: true`:
step 3 is skipped, the first sync starts right after connecting and the card shows count and history without the box "Qué se indexa".

A source built in stages can stop early. With `selection: 'none'` and no `syncReady` it stops after step 2: the card shows only the account,
Reautorizar and Desconectar. With a real selection and `syncReady: false` it stops after step 3:
the box "Qué se indexa" works as in every source, but documents and history are hidden and saving starts no sync.
With `askReady: false` (no source uses it today) step 5 is
skipped: the first sync ends with the regular result lines. `itemsLabel` renames the count on line 2 ("310 eventos →").

A source that is connected with a credential the user pastes (Garmin Connect's personal API key) uses the same card:
its `authorize` opens its own form in `extras` instead of a provider window, resolving when the key is saved and
rejecting with `AuthorizeCancelled` when the user closes it (no error is shown). `reauth` renames the renewal for such a
source (state «Caducada», button «Reemplazar clave») and `disconnectNote` adds what else disconnecting erases.
Notices with `tone: 'warning'` are a highlighted box, for something to act on soon.

## The card (`source-connection-card.tsx`)

1. Line 1: connected account · "Conectado el 7 dic 2026".
2. Line 2: "N documentos →" · "Última sincronización: hace X (automática/manual)".
3. Line 3, only when there is something to say: the integration's `notices` (with an action that opens its own dialog).
4. Box "Qué se indexa" with "Editar" at the top right.
5. Collapsed history (`../sync-history.tsx`): unchanged syncs grouped; per-source details never repeated per line.
6. Actions, in this order: Sincronizar ahora, Reautorizar, Desconectar (always behind a confirmation).

## Disconnecting (the same rule for every source)

1. The card's confirmation states the exact number, read when it opens (`countSourceDocuments` + `disconnectWarning`):
   "Se quitarán N documentos de tu biblioteca. Tus archivos en <fuente> no se tocan." Hidden documents (excluded or
   without access) are removed too and are mentioned apart. An integration does not write its own text.
2. The source's `disconnect` server function only calls `disconnectSource` (`src/lib/sync/disconnect.server.ts`):
   revoke the user's permission, forget its key, then the database function `disconnect_source(source)` removes, in one
   transaction, every document of that source with its chunks, the selection of what to index (chosen folders; for
   provider-side selections the revoked permission), the sync runs and cursors, and resets the connection
   (0 documents, never synced). Library, filters and chat read the database, so they change at once.
3. Conversations stay. The trigger `keep_removed_citations` stores title, source, type, date and source link in every
   citation of a deleted document; the chat shows it as "Ya no está en tu biblioteca" with the link to the original.
4. Reconnecting starts the flow above from step 1 and indexes everything again from scratch.

Exception asked by the owner: Garmin Connect's confirmation has a box "Borrar también las actividades y los datos de salud guardados" (ticked by
default, `keepOption`). Unticked, `disconnectKeeping` runs `disconnectSource` with `keepDocuments`: the connection, key and sync
state go, the activities stay and the chat can still read them; `disconnectedNote` says so on the disconnected card.

Sample data is not part of a source and is left alone. A new source must not delete documents on its own or keep
state outside `connections`, `connection_folders`, `sync_runs` and `documents`; if it needs more, add it to
`disconnect_source` so the rule keeps holding for every source.

## Adding an integration

1. Server: register a connector in `src/lib/sync/registry.server.ts` (sync) and add its authenticated server
   functions (state, connect, disconnect via `disconnectSource`, begin/step). Nothing privileged runs in a loader or on first render.
2. Client: write `use-<source>-integration.tsx` returning a `SourceIntegration` (`types.ts`). It supplies only its
   own data: connected account, what is indexed and how it is edited, notices, labels, and its selection step.
   Its own dialogs go in `extras`; after the selection is saved it calls `onSelectionSaved()`.
3. Add the hook to `registry.ts`. Do not add markup to `connections.tsx`.

If a new source needs something the card cannot express, extend `SourceIntegration` and the shared card so every
source gets it; do not fork the card.
