# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A personal-finance app built on a **triple-entry bookkeeping** model (Next.js 16 App Router on Node, React 19, Prisma 7, Postgres), run as **one process on one server**: the cache lives in process memory and attachments on local disk. `README.md` is the reference for the domain model — the null-remainder storage scheme, transaction invariants, XIRR, cache keys, cron jobs. Read it before touching transaction, balance, or pricing code. This file covers commands, conventions, and the wiring that spans files.

## Commands

Package manager is **pnpm** (pinned `pnpm@12.14.0` via `packageManager`), on the Node version in `.nvmrc`. Always `pnpm <script>` / `pnpm exec <bin>`. Packages allowed to run install scripts are listed in `pnpm-workspace.yaml`. The app ran on Bun for a while (Nov 2026) and moved back: under Bun, Turbopack's `next dev` can't load its hashed external modules (`pino-<hash>`), because Bun caches the missing `.next/dev/node_modules` before Turbopack creates it.

```bash
pnpm dev                       # next dev
pnpm build                     # prisma generate && next build
pnpm typecheck                 # tsc --noEmit with TypeScript 7 (native)
pnpm lint                      # eslint
pnpm format                    # prettier --write .
```

There is no test suite and no CI. A pre-commit hook (simple-git-hooks + lint-staged) runs prettier+eslint on staged files; run typecheck, lint, `format:check` and build before deploying.

**Local stack**: `docker compose up -d postgres` (Postgres 17), copy `example.env` → `.env`. Nothing else needs to run.

## One server

- **Cache**: `lib/cache.ts` holds the one `MemoryCache` (`lib/memory_cache.ts`) on `globalThis`, so every Next bundle sees the same keys. It speaks the slice of the Redis command set the app uses (`get`/`mget`/`set`/`setex`/`del`/`incr`/`pipeline`…). Everything in it is recomputable or short-lived, except the `auth:revoke_before:<uid>` marker, which a restart forgets until the old tokens expire. **Single-process only.** `app/_actions/auth.ts` imports it as `kv`, since React's `cache` is in scope there.
- **Attachments** live on disk under `BLOB_FS_DIR`. **`lib/blob_store.ts` is the only place that knows where** — call sites never touch the filesystem. `lib/blob_fs.ts` rejects any path resolving outside the root. Files sit at `attachments/<user_id>/<ts>-<rand>-<name>`; the user-id prefix is the ownership check for `GET /api/files/[...pathname]`, which serves an upload before its attachment row exists. The browser uploads via `POST /api/upload`; saved attachments are served by `/api/attachments/[id]`. Rows from the previous hosting keep an https url whose path is the pathname on disk.
- **Env**: `DATABASE_URL`, `JWT_SECRET`, `CRON_SECRET`, `BLOB_FS_DIR`, optional VAPID keys. System cron calls `/api/cron/sync-nav` (daily) and `/api/cron/cleanup-orphan-blobs` (weekly) with `Authorization: Bearer $CRON_SECRET`.
- **Deploy: `scripts/deploy.sh [git-ref]`** (default `HEAD`; the commit must be on `origin/main`). It builds a standalone `linux/arm64` release on the Mac, in a `node:<VM version>` container, ships it to `~/ledger/releases/<sha>/` on the VM, smoke-tests it on `:3100` (`~/bin/ledger-warmup.py --check`), then flips `~/ledger/current` and restarts the service (an unhealthy restart flips back). `--rollback` swaps `current`/`previous`; `--list` shows releases. **`MIGRATE=1`** applies new migrations through an SSH tunnel _before_ the switch, so a migration must keep the live release working.

## Prisma

- Generated client is at **`generated/prisma`**, imported as `@/generated/prisma/client` / `@/generated/prisma/enums`.
- **Never hand-write migrations** — `pnpm exec prisma migrate dev --name <name>`.
- All DB names are `snake_case` (tables, columns, and by convention functions/actions too).
- `prisma/schema.prisma` is canonical; the README's schema block is simplified.
- Use the singleton in `lib/prisma.ts`; never construct a second `PrismaClient`.

## Architecture conventions

- **Server-wrapper pattern**: each route is `page.tsx` (server component, data only) delegating to `ClientPage.tsx` (all UI/state/effects).
- **Server actions** live in `app/_actions/*` when shared; an action used by one page is colocated in that route folder (e.g. `transactions/[id]/update/transactions_update.ts`, `settings/flush.ts`). Business logic lives in `app/_core/*` on an explicit `user_id`, so the web actions and the MCP tools share one implementation.
- **Results**: actions return `ActionResult<T>` from `_result.ts` — `ok(data, msg)` / `err(code, msg)`. In catch blocks use `reportActionError(error, { action, entity? })` (`lib/action_error.ts`); it maps Prisma P2002/P2003/P2025, treats `ActionError`/Zod errors as expected, and logs unexpected ones once — don't also log separately. Expectedness is judged on the **error**, never on the `fallback` code. Inside `$transaction`, throw `ActionError(code, msg)` to abort.
- **Auth & scoping**: `proxy.ts` (Next 16's middleware) verifies the JWT cookie and stamps a trusted `x-user-id` (stripping any client value), forwards `iat` as `x-token-iat`, and sets a nonce-based CSP. Get the caller via `get_current_user_id()` / `get_current_user()` from `_actions/auth.ts`. Tokens issued before `auth:revoke_before:<uid>` (set on password change) are rejected. `lib/rate_limit.ts` caps login (10/min per IP, 5/5 min per username) and signup (5/hr per IP). **Every query is scoped to `user_id`**; updates/deletes use `where: { id, user_id }`.
- **Pure domain logic** sits in `app/_utils/*` with no DB access (`normalize_txn.ts`, `validate_line_items.ts`, `fifo.ts`, `xirr_calculator.ts`, …). Null-remainder normalization and invariant checks belong there.
- **Decimals**: money/quantity columns are `Decimal(14,4)`; convert with `toDecimal` (`app/_utils/decimal.ts`), never JS floats. It drops float noise; `validate_line_items` rejects anything finer than 4 places, which Postgres would otherwise round after validation.
- **Overlapping writes**: a write that reads a transaction or link and then acts on it takes row locks first — `lock_transactions_and_links`, or `lock_request` for a request (`app/_utils/links.ts`). Order is always my transactions by id, then links by id; never lock a counterparty's transaction.
- **Caching ledger-derived data**: read `ledger_version` _before_ the database query and store it with the result (balances, XIRR cashflows), or re-check it after storing (`store_frozen` in `value_timeseries.ts`). Otherwise a write that lands mid-computation leaves the old figure cached.
- **Env**: import `env` from `lib/env.ts` (zod, `server-only`) instead of reading `process.env`. Exceptions: `next.config.ts` (can't import a `server-only` module) and client components' inlined `NEXT_PUBLIC_*`.
- **Dates are IST**: `USER_TIMEZONE = 'Asia/Kolkata'` in `lib/config.ts`.

## Cross-user linked accounts & approvals

An `account` head can carry `linked_user_id`. A transaction touching it is **shared**: each side keeps its own balanced copy, mirrored on the reciprocal head with **sign-flipped** `quantity`/`txn_value` (description/datetime copied), and each user picks their own balancing lines. **Any transaction create/update/delete can have approval side effects on a counterparty — account for that whenever you touch a transaction write path.**

- **State machine**: `transaction_link` — `txn_a_id`/`txn_b_id` (nullable: a side may delete its copy while the link lives), `pending_status` (`pending`|`approved`|`rejected`), `pending_kind` (`change`|`deletion`), and `pending_by`, which **always names whoever must act next** (null iff approved).
- **All link logic is in `app/_utils/links.ts`**, operating on a passed `$transaction` client. Hooks: create → `create_links_for_transaction`; update → `sync_links_after_update` (re-opens only links whose `linked_signature` changed; editing shared lines is blocked while a request awaits _you_); delete → `prepare_links_for_delete` (approved links become `deletion` requests); linking an account → `backfill_links_for_account`.
- **Actions**: `app/_actions/approvals.ts` (approve / reject / revert / cancel / `accept_all_from`). Approving rebuilds the actor's copy via `build_actor_copy` — mirrored lines are server-derived, the actor's own lines go through `validate_line_items`. Every transition invalidates balances for **both** users.
- **UI**: `app/requests/` — inbox (`get_inbox`) and outbox (`get_outbox`); the home page lists the inbox too. On phones the inbox is a swipe deck (`SwipeStack.tsx`). Approving an edit while keeping your own lines dry-runs first via `plan_keep_lines_approval` (precomputed as `keeps_lines_ok`; MCP `approve_request` `keep_my_lines`).

## Push notifications

Web Push for the approval workflow. **VAPID keys are optional — unset means sending is a silent no-op.** `send_push_to_user` (`app/_utils/push.ts`) fans out to a user's `push_subscription` rows, prunes dead ones, and never throws. Each send writes a `push_delivery` row per device and carries its random `delivery` token; `public/sw.js` posts it to the public `/api/push/ack` when shown and when tapped. Rows prune after 30 days. `get_outbox` attaches a per-request delivery summary (`summarize_deliveries`). Domain wrappers are `notify_request_pending` / `notify_request_rejected` (`app/_utils/notify_events.ts`), fired without awaiting. Subscription CRUD and test/nudge sends are in `app/_actions/notifications.ts`, rate-limited. `/sw.js`, the manifest and `/api/push/ack` are whitelisted in `proxy.ts`.

## Remote MCP server

`app/api/mcp/route.ts` is a **Model Context Protocol** server that lets AI clients read and write the ledger as the user. Every tool calls the same `app/_core/*` functions as the web UI — it is just another surface. Built on `mcp-handler` 2 / MCP SDK v2: stateless Streamable HTTP, no sessions. Files: `route.ts` (handler + core tools), `_helpers.ts` (auth, formatting, name resolution), `_extra_tools.ts` (heads/assets/templates/settings/attachments/tags), `upload/[token]/route.ts` (attachment bytes).

- **Parity is the goal**: if a page can read or do it, MCP should too (auth/password changes excluded). Heavy payloads sit behind opt-in flags (`include_line_items`, `include_timeseries`, …).
- **Tool catalog**: every tool's `title` and hints come from **`lib/mcp/tool_catalog.ts`** via the `registerTool` wrapper — never set `annotations` at a call site; a tool missing from the catalog throws at registration. `kind` is `read` / `write` (additive) / `destructive`. No tool name should read as moving money (`record_payment`, not `pay`).
- **Agent ergonomics — keep these when adding tools**: every emitted `datetime` is paired with `datetime_ist` (`text()` in `_helpers.ts`); line items accept `head` as well as `account`, and `quantity: null` as well as omitted, so read output can be copied into a write; dates accept dd-MM-yyyy or yyyy-MM-dd (`parse_day`); head/asset args accept an id or a name (exact, then unique substring), and a miss returns a "Did you mean" suggestion. The user id comes only from `get_uid` in `_helpers.ts`.
- **Agent safety**: creates accept `idempotency_key` (unique per user; a replay returns the existing txn); a near-duplicate guard (`find_possible_duplicate`: same account, same net flow, ±36h) rejects unless `force: true`; `dry_run: true` validates without writing; mutating tools return post-write balances; deletes return a re-creatable snapshot.
- **Attachments**: a tool argument can't carry a real file, so `add_attachment` refuses inline content above 64 KB. `request_attachment_upload` mints a one-time URL (sha256-hashed grant, 10-minute expiry, single-use, bound to one user + transaction; a failed claim is released so it can retry) and returns a `curl_command`. Content type is decided by **sniffing magic bytes** (`app/_utils/attachment_content.ts`); text/JSON are validated by strict decode. `/api/mcp/upload/` is whitelisted in `proxy.ts` **as its own narrow prefix** — never widen it to `/api/mcp`.
- **Auth is self-hosted OAuth 2.1 + PKCE** (`lib/mcp/oauth.ts`): dynamic client registration, codes and tokens stored sha256-hashed, 1h access tokens with 90-day rotating refresh tokens. A replayed refresh token revokes every token for that user+client. `change_password_core` revokes the user's MCP tokens in the same transaction. Endpoints: `app/.well-known/oauth-*` (also at the RFC 9728 suffixed path `/.well-known/oauth-protected-resource/api/mcp`) and `app/api/oauth/{register,authorize,token}`; `authorize` reuses the login cookie and shows a CSRF-protected consent page. `/.well-known/*`, `/api/oauth/*` and `/api/mcp` are whitelisted in `proxy.ts` and do their own auth.

## Ledger features

**Balance on a date**: `closing_balance_core` (`balances_core.ts`) — any head, book value, IST end of day; MCP `get_balances as_of` and the `AsOfBalance` card. A cutoff in the future includes scheduled transactions dated before it.

**Head scope**: `?scope=subtree` re-scopes a head page to the head plus its descendants (totals, FIFO, holdings, line items, XIRR, chart, future sufficiency); `?scope=self` forces the head alone. A parent with no line items of its own defaults to the subtree (`default_scope` in `app/heads/[type]/[id]/page.tsx`). It's a URL param because each scope is a different server query. The details card shows exactly one scope's figures. `own_total` (head-only) is used for UPI settlement. FIFO queues are keyed by head _and_ asset. A subtree chart series is cached under its own `<head_id>:subtree` key, so **`invalidate_timeseries` climbs ancestors** (`get_ancestor_head_ids`). MCP: `include_subheads` on `get_head`/`get_balances`.

**Reconciliation lock**: `accounting_head.lock_date` (accounts only) rejects any write touching that account on/before the lock's IST day (`assert_no_locked_lines`, `app/_utils/lock_date.ts`). Enforced in all `transactions_core` write paths **and** in approvals (`build_actor_copy`, deletion approvals in `approvals_core.ts`).

**Interest check**: `InterestCheck.tsx` and MCP `get_expected_interest` compute expected savings interest from each IST day's closing balance (`compute_daily_balance_interest` in `savings_interest.ts`, fed by `expected_interest_core`). `InterestConfig` (`interest_config.ts`) covers progressive slabs, day basis and rounding; `validate_interest_config` reads own properties only and is shared by the card, action and tool. The result is never stored; the rate card is saved on the account as `accounting_head.interest_settings` (JSON, validated on write and on read by `parse_saved_interest_settings`) and moves no balance. Rules: only rupee holdings count; days are cut on each line's effective datetime (same as `closing_balance_core`); a day closing below zero earns nothing (`negative_days`). Bank rate cards are never hard-coded. `interest_config.ts` and `interest_periods.ts` stay dependency-free because a client component imports them. JSON columns render as JSON in `sql_dump.ts` and `cell_text` (`csv.ts`) — keep that for any new JSON column.

**Future transactions**: `transaction.is_future` marks a scheduled transaction that affects no balance, net worth, XIRR or income/expense until converted (`convert_future_transaction_core`). Spread `NOT_FUTURE` (`app/_utils/future_txn.ts`) into every query that must exclude them. Lock checks are skipped and link creation is deferred while a transaction is future. `compute_future_sufficiency` (`future_balance.ts`) walks a head's future line items and reports each one's `balance_after`; lines dated before now are "overdue" and skipped. **Due** (`is_future_txn_due`) means dated on or before the end of today IST, computed server-side from one `now` per render. MCP: `is_future` on create/update, `convert_future_transaction`, `list_transactions future`, `get_head include_future_transactions`, and a `due` flag on future rows.

**Spendable**: MCP `get_net_worth` reports `spendable` = net worth − the Investments allocation subtree − allocations in `LOCKED_ALLOCATION_NAMES` (`compute_spendable`, `app/_utils/spendable.ts`; heads matched by name). It is net, not a cash balance. Don't add a Spendable card to the home page unasked.

**Transaction tags**: user-defined labels over whole transactions (`transaction_tag` + `transaction_tag_member`). **Descriptive only** — tag writes never invalidate balances or timeseries; don't wire a tag into a computed figure. Tags are never mirrored across a link. A tag's total is the signed book flow the transactions list shows, excluding future members; `summarize_tag_flow` (`tag_rollup.ts`) and the SQL `tag_rollup_sql` must stay in step. `update_transaction_core`'s `tag_ids`: `undefined` keeps, an array replaces. Delete-undo restores tags (not attachments).

**Income tax**: `/tax` and MCP `get_tax_computation` derive a new-regime liability live from the ledger, never stored. `accounting_head.tax_treatment` (income/expense heads only) classifies each head. `tax_compute.ts` is the pure engine with the year's rules in `FY_2026_27`; `tax_core.ts` is the shared rollup and **normalizes each transaction in full before filtering by effective date**. Unclassified heads with a non-zero net are excluded and reported, never assumed zero.

## Data export & dumps

`app/_utils/db_export.ts` collects; `csv`/`zip`/`xlsx`/`sql_dump.ts` build (hand-rolled, no deps). Table names and `WHERE` clauses are **static literals** with the user id as the only bound param — keep it that way. Routes: `/api/export` (CSV ZIP) and `/api/export/xlsx` drop `password_hash`; `/api/dump` is the **caller-scoped** SQL dump; `/api/admin/dump` is the whole DB behind `require_admin`. Never add an unscoped data route.

## Logging & health

Pino JSON to stdout (journald); no third-party error tracker. Successful mutations call `audit()` (`lib/logger.ts`) with a hashed `actor_ref` and only non-sensitive metadata. **Never log** raw user IDs, usernames, IPs, descriptions, amounts, account/asset names, filenames, URLs or credentials, and never bypass redaction. If an error tracker is ever added: no session replay, no console capture, every PII option off, and check a real event.

`GET /api/health` is liveness — public, uncached, touches **no** dependency. `GET /api/health/ready` probes Postgres, rate limited rather than cached. Neither returns credentials, connection details or raw errors.

## Visual system ("ledger paper")

Palette, fonts and radii live in **`app/globals.css`** — read its header before styling. Use the **semantic tokens** (`bg-paper`/`raised`/`sunken`, `text-ink`/`ink-2`/`ink-3`, `border-rule`/`rule-strong`, `accent*`, `pos`, `neg`, `warn`); they flip with the theme, so never add a `dark:` twin, and don't use raw `slate`/`blue`/`green`/`red`/`amber` ramps in new code. Every amount is `num` (Geist Mono, tabular) — `MaskedAmount` applies it. Ordinary spending is `ink`; `neg` is for overdrawn/failing, `pos` for money in. No gradients, near-square radii. **Paper has no boxes**: a section is `sheet` (`<Card>`), lists are rows on hairlines, holdings are a table (`HoldingsGrid`), status tags are small outlined labels. Chart libraries need literal colours: keep `app/_utils/chart_palette.ts`, `THEME_COLOR`, the manifest colours and `public/offline.html` in step with the tokens. Home-screen icons sit on dark grey `#171717` (the owner chose dark); redraw them from `icon-512.png` (72% of the tile for iOS, 60% for maskable).

## Code style

Prettier: no semicolons, single quotes, `arrowParens: avoid`, `printWidth: 150`. `@/*` maps to the repo root.

**Two TypeScripts, on purpose.** `typescript` stays on 6.x because typescript-eslint and `next build` load its JavaScript API, which TypeScript 7 no longer exports. TypeScript 7 is installed as the `typescript-7` alias and `pnpm typecheck` runs it by explicit path. Collapse to one when both tools support 7.
