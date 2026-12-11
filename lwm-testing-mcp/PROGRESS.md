# lwm-testing-mcp — PROGRESS.md

Last updated: 2026-12-11. Never put keys or passwords in this file.
Previous long version removed on 2026-12-09 for brevity.

## 1. Goal

A separate MCP server so a team member's AI agent (Claude Code etc.) can create/edit/delete modules and test cases, validate YAML, and start/stop/read runs on **lwm-testing**, acting as that member. It calls the app's HTTP API only; it must not import app code.

**Decision (2026-12-09): the MCP never exposes an LLM-writing tool.** The agent itself writes the YAML; the app's own "AI writer" is not wrapped.

## 2. How it works

```
Agent (Claude Code) --MCP + Bearer app key--> lwm-testing-mcp --HTTP + same key--> lwm-testing API
```

- Auth: the member creates a key in the app (**API keys**); MCP verifies it via `GET {API}/machine-tokens/me` (identity, role, scopes). No keys are stored in the MCP.
- The MCP checks scopes for clear errors; the app enforces roles and ownership.
- Writes: preview tool → write tool with `confirm: true`; every call sends `Idempotency-Key` and `X-Request-Id`; the app audits it (Activity logs).
- Stack: TypeScript, `@prefecthq/fastmcp-ts`, zod. Stateless HTTP on `/mcp`, health on `/health`. Entry `src/index.ts`, tools in `src/tools/`, API client in `src/client/lwm-testing.ts`.
- Scopes: `modules:read|write|delete`, `cases:read|write|delete`, `runs:read|start|stop`, `issues:read|write|resolve`.

## 3. Tools (31)

Modules: `list_modules`, `inspect_page`, `get_module`, `preview_create_module`, `create_module`, `preview_update_module`, `update_module`, `delete_module`.
Test cases: `list_test_cases`, `get_yaml_reference`, `get_test_case`, `validate_test_yaml`, `preview_create_test_case`, `create_test_case`, `preview_update_test_case`, `update_test_case`, `delete_test_case`.
Runs: `list_runs`, `get_run` (summary by default), `wait_for_run`, `start_module_run`, `start_test_run`, `stop_run`.
Issues: `list_issues`, `get_issue`, `report_issue`, `comment_on_issue`, `mark_issue_fixed` (admin key + `issues:resolve`), `retest_issue` (pass a `runId` or a `result`), `reopen_issue`. History: `get_test_case_history`. Create/update/preview of cases also take the metadata fields (description, notes, preconditions, expectedResult, priority, lifecycle, tags, referenceUrl, changeNote).
Deletes, stop and updates need `confirm: true`.

## 4. Run locally

```bash
cd /home/ankit/Documents/lwm-testing-mcp
PORT=7402 LWM_TESTING_API_URL=http://127.0.0.1:7400/api npm run dev   # app must run on :7400
claude mcp add --transport http lwm-testing http://localhost:7402/mcp --header "Authorization: Bearer <key from the app>"
```

Env (`.env.example`): `PORT` (7402), `LWM_TESTING_API_URL`. In the app set `MCP_SERVER_URL` to the public `/mcp` URL.

## 5. Status

| Item | State |
| --- | --- |
| Typecheck + build | pass |
| Auth: no/bad key → 401; valid key → tools list and `list_modules` | verified 2026-12-09 |
| End-to-end: agent created, updated and ran the Inbox case via MCP | verified 2026-12-09 |
| Scope denial (out-of-scope write rejected) | verified 2026-12-08 |
| Dockerfile + `.dockerignore` | added, **image build not run** |
| Deployment (private MCP service, TLS at proxy, `MCP_SERVER_URL` set) | not done |
| Tests (`tests/`) | none yet |
| Code style (project rules: no `as`/`any`) | `src/client/lwm-testing.ts` still uses `as`; tool files are dense one-liners: reformat |

## 6. Agent experience (why `inspect_page`, `get_yaml_reference`, `wait_for_run` exist)

On 2026-12-09 an agent wrote an Inbox smoke case from a screenshot: 2 of 3 first tests failed on guessed selectors (a Status filter is a combobox, not a button; no chat is open by default). It then used the new tools and a second, 5-test case passed on the first run (32 s).

| Problem found | Fix (all built and tested) |
| --- | --- |
| Cannot see the real page | `inspect_page(moduleId, path)` returns the accessibility tree |
| No step/target reference | `get_yaml_reference` (steps, target keys, rules from the engine registry) |
| `get_run` returned thousands of lines | `get_run` is a short summary by default |
| Runs take 1-2 min; agent had to poll | `wait_for_run(id, timeoutSec ≤ 120)` |
| `validate_test_yaml` was syntax-only | `live: true` also checks targets on the page |
| `preview_*` only echoed input | Update previews show a diff / changed settings |
| Unclear module write rules, test data differs from what a human sees | `get_module` states the rules and "assert structure, not data" |
| Slow first paint | Per-module expect timeout and network-idle option |

Decision: no screenshots by default (text snapshot is cheaper, more exact, and screenshots of a logged-in app can expose customer data). Maybe later: failure-only `get_run_screenshot` behind its own scope.

Still rough (next):
- `get_yaml_reference` is large because the full role list is repeated under every step: list roles once.
- `inspect_page` does not flag selectors that would match more than once (e.g. two "New Conversation" buttons need `nth: 0`).
- Loading each tool separately is a Claude Code behaviour, not an MCP issue; descriptions already state the order: reference → inspect → validate → preview → create → run → wait.

## 7. Deployment notes

Deploy as a private container (`Dockerfile` present), `LWM_TESTING_API_URL` = the app's private API URL, TLS at the proxy, secrets from env only. Keep the MCP private unless public access is deliberate. Testing setup used ngrok in front of the app only; the MCP needs no tunnel.

## 8. Log

- 2026-12-11: Added the issue tools and case history/metadata (app section 6b). Typecheck passes; the new tools were not called through a live MCP client yet (the app routes behind them were tested with keys).

- 2026-12-09: Verified auth and tools locally with a real key; added Dockerfile and `.dockerignore`. An agent created, updated and ran two Inbox cases through the MCP; the problems it hit led to `inspect_page`, `get_yaml_reference`, `wait_for_run`, short `get_run`, live validation and diffs (23 tools now).
- 2026-12-08: App-issued keys authenticate directly; scope checks; API Keys and Activity Logs shipped in the app.
- 2026-12-07: Planned, implemented tools, migrated to `@prefecthq/fastmcp-ts`.
