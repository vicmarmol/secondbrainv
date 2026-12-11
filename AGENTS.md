<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Prototype architecture
- Render assistant text (including streaming) with the shared react-markdown renderer and skipHtml; keep user messages plain text to avoid executing raw HTML.
- UI components consume `src/services` only; services read Lovable Cloud tables, mapping lowercase DB enums to display labels in `src/types`, so the UI stays independent of storage.
- Every app table carries `user_id` (default `auth.uid()`) and RLS limits authenticated users to their own rows; anon has no access. App pages live under `src/routes/_authenticated/` so they require a session.
- New users get one connections row per source from an `auth.users` trigger; example data is inserted per user only by `load_sample_data()`, flagged `is_sample` on documents/conversations/messages/sync_runs, never touches connections rows, and is removed by `delete_sample_data()`, which recalculates connection counts from real documents.
- Use the shared SecondBrainApp shell for all content routes; the chat is the implemented first stage and the other destinations explicitly represent future stages.
- Keep all visual tokens and reusable layouts in `src/styles.css`; the light/dark selector switches the document class without external persistence.
- Notion uses App User Connector OAuth through authenticated server functions, a one-time user-bound nonce, and encrypted server-only connection keys keyed by user/connector; never fall back to project provider credentials. Sync uses short persisted steps and per-user cursors to avoid long invocations.
- Persist the complete Notion discovery inventory across 50-page batches; reconcile inaccessible documents atomically with successful full-scan completion, never on partial/error runs. Keep owner-readable rows, hide them by default in Library, and filter both chat retrieval RPCs and full-content reads.

- Chat answers use the authenticated `/api/chat-answer` route with independent bilingual OR words and explicitly identified name phrases against the title-weighted Spanish invoker search; retry empty results with non-stopwords from the standalone question, preserving date bounds, and persist query/count attempts alongside exact context for auditing without exposing other users’ documents.
- Temporal chat queries use a separate invoker RPC sorted by source_modified_at, optional topic OR filter and Europe/Madrid calendar periods (Monday weeks); leave ordinary document retrieval unchanged and include each cited document's source modification date.
- Resolve follow-ups server-side from the last four persisted messages in the same authenticated conversation before topic/date retrieval; preserve the original user message and pass recent history to answering so references stay coherent without trusting browser-supplied history.

- Billing uses approval-anchored per-user trials and server-owned Stripe subscription rows; restrictive RLS and server checks enforce access independently of the UI. Only live subscriptions grant paid access; test purchases never unlock production data.
- Keep roles in protected user_roles with own-row SELECT only and no app writes; resolve has_role only server-side and return a free-access entitlement, never role rows, to presentation code. Signup triggers create the default role and pending approval; admin-only invoker RPC decisions atomically start the trial on approval. has_app_access and scheduled sync require approval for non-admins without widening data ownership.
- Payments use the shared gateway Stripe client, signed public webhooks and authenticated embedded checkout; user identity and price are derived server-side to prevent tampering.
- "Ver como" (admin preview) is in-memory UI state in src/lib/view-as.ts, applied only when server billing reports freeAccess; it never changes queries, roles or RLS.
- Source sync goes through one connector interface (src/lib/sync): each source registers a resumable `step`; the shared engine (leases, errors, attention flag) serves both manual sync and the hourly managed job, so new sources only add and register a connector.
- Connectors declare capabilities (read, optional create); chat saving goes through the generic src/lib/source-write layer, which stores created documents with the same external_id/hash as sync and rolls back the source write if the local insert fails, so chat holds no source-specific logic.

- Account approvals live in an owner-readable, write-protected table; pending email lists require server-verified admin before privileged auth reads, and decisions use a locked admin-checked database function to prevent trial resets.
- Invitation codes and usage history are admin-only; code management is an atomic RPC with a single-active index and expected-id confirmation, and recipient emails require server-verified admin before privileged auth reads.
- Redemption serializes per user, persists failed attempts without submitted codes, and uses the same private approval/trial helper as manual decisions; its failure DTO commits attempt accounting.
- Scheduled sync POST, PUT and PATCH all use managed cron authentication; continuations forward only the validated bearer to the same origin without following redirects, keeping credentials server-only. Alert-rule checks ride the same hourly schedule (PATCH chain) so there is one scheduler and one credential.
- The public SSR home at / redirects sessions client-side to protected /chat; /login uses the unchanged auth form and /auth redirects to /login for existing links and managed guards. This keeps the landing crawlable without weakening app access.
- Public landing styles are scoped under .landing-page in the shared stylesheet so app presentation stays unchanged.
- Consume invitations before access reads; notices stay in the root. Welcome uses owner counts and existing OAuth/sample services, not new auth.
- /bienvenida/indexando: only for new spaces (src/lib/onboarding.ts); reuses the Notion sync loop.
- Agenda range retrieval and daily counts share the pure overlapsRange rule for indexed and live events; all-day stored ends are inclusive and timed ends exclusive, so multi-day events cannot disappear on intermediate days.
- Initial chat history defaults to an empty conversation unless navigation explicitly selects the last or a specific conversation; it preserves newer sent turns and selection so late reads cannot reset chat.
- Empty-chat suggestions use a pure template builder with newest-first owner documents and connected sources; selecting one only fills and focuses the composer, so no inference or persisted turn starts before explicit submission.
- Empty-chat source-dependent content uses the chat-home query's loading/error/data states, with a separate account greeting; sync health never interprets missing query data as no connections.

- The landing chat demo uses visibility-gated client timers and keeps all final content in layout; this prevents page shifts and supports a static reduced-motion view.
- The full-screen session loading view covers only the first session check and a real sign-in (user id change), keeping SSR content mounted but hidden; same-user auth events (focus, token refresh) never touch the UI, and a lost session navigates protected routes to the landing. This prevents landing flashes without unmounting the app on tab return.
- The brand lockup and symbol render only through HiloLogo (variant full/mark, inline SVG following text colour) and public/favicon.svg plus apple-touch-icon.png; never a lucide icon as logo, so the identity changes in one place.
- Waiting states (session check, assistant reply, source sync in progress) render through HiloLoader; skeletons and in-button spinners stay as they are, so the loading identity changes in one place.
