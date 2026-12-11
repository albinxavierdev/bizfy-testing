# PROGRESS.md — lwm-testing (read first; keep current)

Last updated: 2026-12-11. After every feature or decision, update sections 5, 6a and 8.
Never put a password, token, API key or personal email in this file.
Trimmed on 2026-12-09: this file keeps what an agent needs to understand the project, not every past step.

## 1. What this is

A web app where a team writes and runs end-to-end tests (one **YAML file per test case**) without
the nemo repo or any developer setup. Modules hold test cases and their own settings (website
address, optional test-account login, stored AES-256-GCM encrypted, write-only).

- **admin**: one seeded account (`ADMIN_EMAIL`/`ADMIN_PASSWORD`). Creates team members, manages everything.
- **user** (team member): creates modules/cases, edits/deletes their own, runs anyone's.
- Team members also drive it from AI agents through the separate **lwm-testing-mcp** (section 7).

## 2. Hard rules

1. **Independent project**: no import/path/dependency on `/home/ankit/Documents/nemo` at runtime or build time.
2. **Secrets** only from env / git-ignored `.env`; never print, log, commit or return them. Run reports and traces contain tokens: never share them.
3. **Safety (from nemo)**: tests never delete data they did not create; never complete payments or send to real people; tier `smoke` is read-only (no data-creating step, no `track`).
4. **Tests are YAML only**; one engine turns every YAML file into a Playwright test.
5. **Every route declares its access** (`open`/`user`/`admin`); the server enforces it, the web app only greys things out.
6. **Code**: TypeScript `strict`, no `any`, no `as` (except narrowing `unknown`), no `!`, interfaces start with `I`, no `enum`, braces on every `if`, descriptive names, strategy maps over `if` chains, zod for all external input, Prettier.
7. Ask the owner what a module's expected behaviour is; do not invent it.

## 3. Stack and run

NestJS (SWC) server, Vue 3 + Vite + Tailwind 4 web, zod, Playwright engine, PostgreSQL in Docker (`pg` + SQL migrations in `server/core/database.ts`, no ORM). One package, one lockfile.

```bash
pnpm install && cp .env.example .env     # set real values
pnpm db:up                               # Postgres (127.0.0.1:5440)
pnpm exec playwright install chromium    # once per machine
pnpm dev                                 # server :7400 + web :7401
pnpm typecheck && pnpm format:check
```

Layout: `server/` (core, auth, users, cases, runs, common), `web/` (Vue), `shared/` (zod API contract + access rules), `engine/` (copied from nemo: steps, runner, reporters), `docs/nemo-guide.md` (YAML format; ignore parts about removed AI/Hermes/console/CI).

## 3a. UI rules

- Colours: brand purple `#6C3BFF`, white, navy `#17172B` (tokens in `web/src/style.css`). Status colours carry results only: green pass, red fail, amber flaky/stopped, purple running, grey not run. Always icon + word.
- **Sharp and flat**: 0 radius everywhere (only avatars/dots are circles), no shadows, no hover lift.
- **Shell (Render-style, 2026-12-09)**: full-width 56px top bar (wordmark cell = sidebar width so dividers meet, breadcrumb, bordered cells: New test case, user, sign out); sidebar 208px (56px collapsed) with mono uppercase group labels (Testing / Integrations / Workspace), square tinted active row, Collapse at the bottom; content fills the width with 24px padding.
- Modules page = flat card grid; Test cases and Runs = bordered row lists. Small shadcn-style primitives in `web/src/components/ui/`; icons from `@lucide/vue`.
- Web validates every API answer with the zod schemas in `shared/api.ts`.

## 4. How a run works

1. User starts a run for a case or a whole module (module slug = engine environment; login session cached per module).
2. `server/runs/workspace.ts` writes `data/runs/<id>/workspace/` (config + `tests/cases/<module>/<caseId>.test.yaml`).
3. Playwright runs as a child process with only the variables it needs, in its own process group (Stop kills browsers too).
4. The reporter writes `out/events.ndjson` + step screenshots (`out/shots/`, only the latest per test); `GET /api/runs/:id` rebuilds state; the web page polls (no SSE).
5. Saves are validated by the engine's own loader (`server/cases/validate.ts`) and refused if bad. Traces/HTML report are never served.

Known gaps: `track` and `setups` need cleanup gateways (none yet); only the latest screenshot per test is kept.

## 5. Status

| Area                                                                                                                                                      | State                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Sign-in (email+password), admin/user roles, admin accounts                                                                                                | done                                                                                                    |
| Modules (per-module URL/login), test cases (YAML editor, validate on save)                                                                                | done                                                                                                    |
| Runs: live timeline, screenshots, stop, run list/detail                                                                                                   | done                                                                                                    |
| AI test-case writer in the editor (OpenAI key on server only)                                                                                             | done — **app feature; not exposed to the MCP, by decision**                                             |
| API keys (self-service, scoped, expiring), activity logs, idempotency, dry-run                                                                            | done; keys page has a clean access table and connect tabs for Claude Code, Cursor, Copilot, Antigravity |
| UI shell redesign (top bar, sidebar, Modules/Tests lists, API keys page)                                                                                  | done; Runs, Run detail, Test editor, Activity logs, Admin, Module detail still use the old page layouts |
| Test-case metadata + version history (description, notes, preconditions, expected result, priority, status, tags, reference link, stats; every save kept) | done, tested live via API; UI not viewed in a browser                                                   |
| Open issues (report → admin fixes → team retests → verified; full timeline)                                                                               | done, tested live via API (section 6b); UI not viewed in a browser                                      |
| Docker image / deploy                                                                                                                                     | not started (only dev DB is dockerised)                                                                 |

## 6. Agent-friendly API (built 2026-12-09, tested live on the Inbox case)

Built so an AI agent can write correct tests without guessing. The MCP wraps each one (MCP file, section 6).

| Endpoint                                                      | What it does                                                                                                                                 | Code                                 |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `GET /api/modules/:id/snapshot?path=/x`                       | Signs in as the module account, opens the page, returns its accessibility tree (real roles/names)                                            | `server/modules/snapshot.service.ts` |
| `GET /api/cases/reference`                                    | Step/target reference from the engine's own registry                                                                                         | `server/cases/reference.ts`          |
| `POST /api/cases/validate?live=1` (`{yaml, moduleId}`)        | Also checks each target on the real page up to the first click/fill; reports missing or ambiguous targets with the YAML line; clicks nothing | `server/cases/live-validate.ts`      |
| `GET /api/runs/:id?summary=1&wait=60`                         | Short run result (counts, failed step, error, YAML line); `wait` long-polls up to 120 s                                                      | `server/runs/summary.ts`             |
| Module `expectTimeoutSeconds` (default 15), `waitNetworkIdle` | Per-module patience for slow pages (engine `expect_timeout` / `wait_network_idle`)                                                           | module form + engine                 |

Rule: `canManage` on a module means "may change/delete the module itself" (creator or admin). Any member may add cases to any module, edit their own, and run anyone's.

## 6b. Metadata, versions and open issues (built 2026-12-11)

- **Case metadata** (`test_cases` columns, all optional on save; an update that leaves a field out keeps it): `description`, `notes`, `preconditions`, `expectedResult`, `priority` (low..critical), `lifecycle` (draft/active/deprecated), `tags`, `referenceUrl`. Read-only extras on every case: `version`, `stats` (runs, passed, failed, averageMs, lastFailedAt), `openIssues`.
- **Versions**: every create/update that changes something writes a row in `test_case_versions` (full snapshot + `changeNote` + who). `GET /api/cases/:id/versions`. Nothing is ever deleted from it.
- **Issues** (`issues`, `issue_events`; `server/issues/`; routes `/api/issues`): status `open` -> (admin `POST :id/fix`) `fixed` ("Ready to retest") -> `POST :id/retest` passed = `closed` ("Verified"), failed = back to `open` (`reopenCount`+1). Any member reports, comments, retests, reopens; **only an admin marks fixed** (`@Access("admin")`). A retest may give a `runId` (result read from `case_results`; the run must have started after the fix) or a manual `result`. Each step is an `issue_events` row (actor, human or agent, note, run, case version). Issue text survives deletion of its case/module (names are copied).
- **Scopes**: `issues:read`, `issues:write`, `issues:resolve` (fix). Existing keys got `issues:read` only.
- **Web**: sidebar "Open issues" (`IssuesPage`, `IssueDetailPage`), editor panel `CaseDetailsPanel` (Details / Version history / Issues + Report issue).
- Not built: attach a screenshot to an issue, email/Slack notice on fix, edit/delete an issue, restore an old version in one click.

- **Dashboard** (2026-12-11; `server/dashboard/`, `GET /api/dashboard`, `web/src/pages/DashboardPage.vue`, first item of the sidebar and the landing page): headline numbers (7-day pass rate, failing cases, open issues, ready to retest), 14-day results chart, module health, failing now, recent runs, issue activity. Role-aware: an admin sees "Needs your fix" (open issues) plus members / active keys / AI-agent actions; a member sees "Ready for you to retest" and their own open reports. Web only: API keys cannot read it (no scope).

## 6a. Next

1. Restyle the remaining pages to the section 3a pattern: Runs, Run detail, Test editor, Activity logs, Admin, Module detail (API keys is done).
2. Run summary: add the page-snapshot lines around a failure (today only the error's locator/expected/received lines).
3. The app's own `X-Dry-Run` still echoes the body (the MCP builds its own diffs).
4. Screenshot at every step; store the AI conversation per case; re-run button; SSE instead of polling.
5. Cleanup gateways + `setups` (needed for `track` and data-creating tests); shared templates UI.
6. Deploy: app Dockerfile, Playwright browsers on the server, set `MCP_SERVER_URL`.
7. Later, only when the owner asks: approval step before prod, scheduled smoke runs, Slack notice, form builder, failure-only screenshot access for agents (separate scope, off by default).

## 7. MCP link (details in `/home/ankit/Documents/lwm-testing-mcp/PROGRESS.md`)

Members create a scoped key under **API keys**; the MCP validates it via `GET /api/machine-tokens/me` and calls this API with the same key, so app roles/ownership stay authoritative. Mutations take `Idempotency-Key`, `X-Dry-Run`, `X-Confirmation: confirm`; every human and key action is written to `audit_events` (never bodies or secrets). Scopes: `modules|cases:read|write|delete`, `runs:read|start|stop`; new keys default to read-only.

## 8. Log (newest first)

- 2026-12-11: Dashboard added (section 6b). Admin view tested through the API (live data), typecheck and web build pass; member view and the page itself not yet viewed in a browser.
- 2026-12-11: Added case metadata + version history and the Open issues workflow (section 6b), with matching MCP tools. Tested end to end through the API as admin (report, fix, failed retest, fix, passed retest, scope denial for a read-only key); typecheck passes; UI not yet viewed in a browser.
- 2026-12-09: Built and tested the agent-friendly API (section 6): page snapshot, YAML reference, live validate, short run summary + wait, per-module timeouts; matching MCP tools. The Inbox cases pass.
- 2026-12-09: API keys page: Team keys table redesigned (Key / Access / Activity / Status; access shown as per-resource verbs, "Full access" badge), and "Connect an MCP client" now has Claude Code, Cursor, GitHub Copilot and Antigravity tabs with logos and a copy button (`McpClientConnect.vue`, `web/src/lib/mcp-clients.ts`); the one-time key modal fills the chosen client's snippet with the real key. Antigravity's config format (`serverUrl`) and Cursor/Copilot paths are from memory: verify once with each client. Typecheck and build pass; not viewed in a browser.
- 2026-12-09: An AI agent used the MCP to create the "Inbox page loads" case and run it (first run 2/3 failed on guessed selectors, fixed, second run passed). Problems it hit led to section 6. UI shell redesign shipped.
- 2026-12-08: Self-service API keys with scopes/expiry, Activity Logs, direct app-key auth in MCP.
- 2026-12-07: Engine copied from nemo; modules replaced environments; runs with live view; machine tokens, audit events, idempotency/dry-run/confirmation added; blue restyle rejected (back to purple/white/navy, square corners).
