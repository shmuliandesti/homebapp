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
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Home Base (imported from Tab)

- The app is the original plain-JavaScript code, not React: client in `public/` (`js/app.js`, `styles.css`), server in `src/lib/homebase-worker.server.js`. Change features there, in the original style. Why: the owner asked to keep the original code.
- `src/routes/index.tsx` only stands in for the old `index.html`, and `src/routes/api/$.ts` only passes `/api/*` to the original server code with `public.vaults` as its storage. Why: keeps the original code unchanged.
- Tailwind (`src/styles.css`) is not loaded on any page. Why: its resets would change the original look.
- The original tests are in `test/` and run with `bun run test:homebase` (Node's test runner, not vitest).
- AI features call the Lovable AI Gateway SDK from their own server route (`src/routes/api/brain.ts` with `src/lib/*.server.ts`), not from the original server code, and the route accepts only a family whose vault exists. Why: the key stays on the server and only synced families can spend AI usage.
- Closed-app reminders use standard web push from `src/lib/push.server.ts` (Web Crypto only), with `/api/push` for devices and a managed once-a-minute schedule on `/api/public/jobs/send-reminders`. Pushes carry no content; the service worker fetches reminder text encrypted with the family key. Why: the server must never read family data.
- The assistant's rules (what is sent, what a plan may contain, child limits) live in the pure `public/js/assistant.js`, tested in `test/assistant.test.mjs`; the server repeats the child limit. Why: the rules stay testable and a native app can mirror them.

- Browser package helpers for the original public modules are bundled from `public/js/household-vendor.entry.js` with Bun into `household-vendor.js`; rebuild that bundle when its dependencies change. Why: public scripts cannot resolve bare package imports.
- Notification preferences use one synced `notificationPrefs` record per device; last-shown bookkeeping stays device-local. Why: notification checks must never overwrite family settings.

- Person photos are resized JPEGs embedded in encrypted member records, not public storage URLs. Why: family pictures keep the same private sync boundary as family data.

- Every English wording is wrapped as `_t('English {0}', value)` from `public/js/i18n.js`, with translations in `public/js/lang/*.js`; family data keeps English built-in values, shown through `shown()`/`jewishName()`. Changing the language reloads the page. Why: translations are built in, need no AI, and never touch family data. `bun scripts/language-keys.mjs es` lists missing wording.
- CSS uses logical sides (`margin-inline-start`, `inset-inline-end`), never left/right. Why: Hebrew and Yiddish mirror the page.

- A routine is a `routines` record grouping real `chores` by `routineId`; rules and the one-time split of old step-based chores live in `public/js/routines.js` with fixed ids. Why: every chore keeps one behaviour, and two devices convert the same data identically.

- Family badge rules are pure functions in `public/js/badges.js`; awards and custom badges join the encrypted vault collections with stable IDs. Why: two devices can reconcile the same milestone without duplicate awards.
