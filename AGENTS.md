# AGENTS.md

## Authenticated workspace checks

- After the root build, run `VULCAIN_TEST_BROWSER=1 nix develop --command npm run test:accounts` for the signed OIDC fixture, two-account isolation across HTTP, chat, WebSockets and MCP, and Chromium login/logout on desktop and mobile.
- Pass the authenticated workspace configuration to every data operation. Global `loadConfig()` paths, global MCP tokens and Pi system tools belong to local mode only. Keep public liveness (`/healthz`) distinct from OIDC readiness (`/api/health/ready`).

Guidance for AI agents and contributors working on the Vulcain codebase.

## What is Vulcain

Vulcain is a lesson preparation workspace for English teachers (`/`) and a note-taking editor (`/notes`):

- **Markdown notes** (Obsidian-style) with a **PDF export** via Typst (WASM in the browser).
- An **AI agent** wired in through pi's in-process SDK (`@earendil-works/pi-coding-agent`, `createAgentSession`) with a Vercel-AI-SDK streamed chat surfaced by assistant-ui.
- **Web search** via an agentic search layer in the pi extension (SearXNG metasearch self-hosted, optional Tavily) + **stealth browsing** via [camofox](https://github.com/jo-inc/camofox-browser) for protected sites.

```
File tree │ CodeMirror 6 editor (+ md/typst preview, PDF export) │ Agent chat (assistant-ui)
```

## Repository layout

| Path | Role |
|---|---|
| `web/` | React + Vite frontend: react-arborist, CodeMirror 6, react-resizable-panels, markdown-it + DOMPurify + highlight.js, Typst.ts WASM. Chat = assistant-ui primitives (`web/src/components/assistant-ui/`) + `useChatRuntime` (Vercel AI SDK) sur `POST /api/chat`. |
| `server/` | Fastify backend: workspace-jailed fs API, chokidar → WS, chat = pi **in-process** (`server/src/chat.ts` : `createAgentSession` par workspace, événements pi traduits en flux « UI message stream »). |
| `pi-ext/` | TypeScript extension for pi (jiti, no compilation) exposing extra tools (`web_search`, `web_research`, `web_read`, `browser_*`, `browser_screenshot`). Copied as a directory to `~/.pi/agent/extensions/vulcain-tools/`. |
| `scripts/` | Bootstrap and build helpers. |
| `test/` | E2e tests for the chat API and watcher (`node test/e2e.mjs`, requires a running server). Search-provider tests run standalone (`node test/web-search.mjs`). `test/ui` for UI tests. |
| `docker/` | Dockerfile + compose. |
| `.github/workflows/` | CI/CD (Docker build/push to ghcr.io). |

## Nix flake (required locally)

This repo is developed on NixOS. **`flake.nix` is the only supported local toolchain** for Node, Playwright, and UI tests. `.envrc` is `use flake` (direnv). If you are not already in that shell, wrap every Node/Playwright command:

```bash
nix develop --command npm run lint
nix develop --command npm run build
nix develop --command npm run test:ui
```

The flake sets `PLAYWRIGHT_BROWSERS_PATH` to nixpkgs `playwright-driver` Chromium and `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`. `test/ui`'s Playwright package version **must** match that driver (see the `nix develop` warning if they drift).

**Agents MUST NOT:**

- Run `npx playwright install`, `npx playwright install chromium`, or `--with-deps`.
- Download browsers into `~/.cache/ms-playwright` to "fix" a missing executable.
- Run `npm run test:ui` from a host shell that is not the flake (missing system libs, wrong Chromium path, `browserType.launch: Executable doesn't exist`).

If Playwright fails with a missing browser, you are **not** in `nix develop`. Re-run via `nix develop --command …`. Do not install Chromium another way.

Docker (`npm run test:ui:docker`) is the CI / no-Nix fallback only.

## Commands

```bash
nix develop --command bash   # Node 22 + Playwright Chromium from nixpkgs
npm install
npm run build                # build pi-ext, server, web
npm run bootstrap            # scaffold ~/.vulcain/config/config.json + skills/, install pi extension
npm run dev                  # server :7331 + vite :5173 (open http://localhost:5173)
npm run lint                 # eslint .
```

### Tests

The e2e test suite requires a running server (start it with the fake chat backend):

```bash
export VULCAIN_HOME="$(mktemp -d)"
export PI_CODING_AGENT_DIR="$VULCAIN_HOME/pi" VULCAIN_WORKSPACES="$VULCAIN_HOME/workspaces"
HOME="$VULCAIN_HOME" node scripts/bootstrap.mjs
HOME="$VULCAIN_HOME" VULCAIN_CHAT_BACKEND=fake VULCAIN_PORT=7391 node server/dist/index.js &
PORT=7391 node test/e2e.mjs   # 41 checks: watch + /api/chat streaming/tool_call/commands/reset + SYSTEM.md sync
node test/web-search.mjs      # 27 checks: SearXNG/Tavily parsing, parallel+deep research, cache, camofox fallback
```

`VULCAIN_CHAT_BACKEND=fake` selects a scripted in-process chat backend (echo + tool call) so tests run without a real pi/LLM. Without it, the server uses the real pi SDK in-process.

### UI tests (`test/ui/ui.spec.mjs`)

The UI suite drives Chromium via Playwright and needs the app served plus the
fake chat backend (`VULCAIN_CHAT_BACKEND=fake`). It covers the editor (open, content,
**autosave on typing**, **open-tab restoration across reload**), file tree, chat,
workspace switcher, Typst preview, and PDF viewing.

**On this machine, always:**

```bash
nix develop --command npm run test:ui    # node scripts/test-ui.mjs (VULCAIN_PORT / BASE_URL overridable)
```

That is the native/fast path: flake Chromium + `scripts/test-ui.mjs` (fresh
`VULCAIN_HOME`, fake agent, `Notes` workspace with `welcome.md`, server serving
`web/dist` + API, then the spec).

**Never** `npx playwright install` to make this work. The flake already provides
the browser. `npm run test:ui` without `nix develop` will fail on NixOS.

- **Docker (CI / hosts without Nix):** `docker/Dockerfile.test` installs
  Playwright + Chromium deps and runs the same script:

  ```bash
  npm run test:ui:docker   # builds vulcain-test image then runs it
  ```

## Project rules

These rules apply to every contribution. Violations are treated as review blockers.

1. **Reuse open-source components — never reinvent the wheel.**
   Prefer battle-tested, existing open-source libraries over hand-rolled implementations. Before writing new code, check whether an existing dependency or a well-established OSS package already solves the problem. New dependencies must be justified and, when possible, already maintained and widely adopted.

2. **Use Conventional Commits.**
   Every commit message must follow the [Conventional Commits](https://www.conventionalcommits.org/) spec: `type(scope): subject`, e.g. `feat(server): add workspace fs API`, `fix(web): stream tool calls`, `chore: bump deps`. Common types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`, `style`.

3. **Respect the DRY principle.**
   Do not repeat yourself. Extract shared logic into reusable modules/functions instead of duplicating code. If a pattern appears a second time, refactor it into a shared helper. Keep the single source of truth (e.g. config lives in `~/.vulcain/config/config.json`) and reference it rather than duplicating values.

4. **Test your changes.**
   Any functional change must be accompanied by tests. The project uses `node test/e2e.mjs` (requires a running server) for backend/bridge coverage, `node test/web-search.mjs` for the search providers/research orchestration, and `test/ui` for the frontend. Update existing tests and add new ones covering the changed behavior. Run `npm run lint` and the test suite before finishing. On NixOS, run those commands **inside** `nix develop` (see **Nix flake** above).

## Conventions

- **No processes from the browser**: the browser cannot spawn processes, so the chat runs through the server. pi is embedded **in-process** (`createAgentSession`); `POST /api/chat` streams pi events as the Vercel AI SDK "UI message stream" (SSE), consumed by assistant-ui's `useChatRuntime`. The server keeps one `AgentSession` per workspace (`server/src/chat.ts`).
- **Config is the single source of truth**: `~/.vulcain/config/config.json`. Server only touches configured workspace roots plus Vulcain’s own state. `agent.systemPrompt` (path to a `SYSTEM.md`, default `<configWorkspace>/SYSTEM.md`) is synced to `~/.pi/agent/SYSTEM.md` at boot so pi replaces its default coding-agent prompt for the notes chat.
- **Environment**: `VULCAIN_HOME`, `VULCAIN_PORT`, `PI_CODING_AGENT_DIR` and `VULCAIN_WORKSPACES` override the home dir, port, pi agent dir and workspace root for isolated test runs. `VULCAIN_CHAT_BACKEND=fake` swaps in a scripted chat backend (echo + tool call) for tests.
- **TypeScript** across the repo; the chat wire types live in `server/src/chat.ts`.

## Studio and MCP

- `server/src/studio/contract.ts` defines the validated action inputs and shared result types. Keep `POST /api/studio/:action`, stdio (`node server/dist/studio/stdio.js`) and the token-gated `POST /mcp` on the same service. Never log to stdout in the stdio entry point.
- SQLite (default) and PostgreSQL (`VULCAIN_DATABASE=postgres`) store sequences by resolved workspace root. Keep revision checks on mutations, `__config__` excluded, and construction/export separate from planning. No MCP tool takes arbitrary paths.
- After the root build, `VULCAIN_TEST_BROWSER=1 nix develop --command npm run test:postgres` runs the import and concurrency checks plus accounts and studio on an isolated PostgreSQL 18 Unix socket. Generate schema changes with `nix develop --command npm run db:generate -- --name=description`. The import command must only run against an empty destination with SQLite writers stopped.
- The frontend lives in `web/src/studio/`. The workshop uses pi’s model runtime without filesystem tools. Its English curriculum and references live in `server/src/studio/curriculum.ts`; distinguish annual obligations from indicative examples and pedagogical guidance.
- Workshop discussion turns run on the same pi agent as the notes chat (`server/src/studio/agent.ts`, in-memory session, Studio tools only, defined in `discussionTools` in `server/src/studio/service.ts`). Tools read or prepare drafts; only a first plan is saved directly. Plan and sheet generation are single structured calls streamed as `plan`/`progress` SSE events, not agent loops. Do not add a second tool loop.
- Shared support helpers (`server/src/studio/markers.ts`, `server/src/studio/linked.ts`) are imported by both the server and `web/src/studio/`. `VULCAIN_VISION_MODEL` (or `llm.visionModel`) names the provider model that reads page images for `index_document`.
- `nix develop --command npm run test:units` covers marker detection, corpus budgets and the Typst export. `node scripts/eval-studio.mjs` plays teacher scenarios against the configured model in a throwaway home (run it in the production pod after a prompt or model change).
- Run the root build before `nix develop --command npm run test:studio` (protocol, persistence, guided mode, loopback model and search fixtures). `npm run build -w pi-ext` also compiles the shared search providers. The UI runner uses an isolated home and runs `test/ui/studio.spec.mjs` before the editor suite.
- Use a new temporary `VULCAIN_HOME` and `PI_CODING_AGENT_DIR` for **each** `test/e2e.mjs` run, including bootstrap: the session assertions depend on an empty transcript history. Set `PORT` for the test client and `VULCAIN_PORT` for the server to the same port.
- After building, `UI_SPEC=test/ui/studio.spec.mjs nix develop --command npm run test:ui` runs just the workshop, including drag-and-drop and reimport of generated Word and PDF files. Use the browser-enabled accounts suite to check the workspace note picker across sign-ins.
- `test:studio` runs the public-link fixtures in `test/links.mjs` without external network access. Server-side PDF text extraction uses `pdftotext` from Poppler; the workshop requests PDF bytes for local PDF.js and OCR. Keep `sourceText` for lesson preparation separate from printable `excerpt`.
