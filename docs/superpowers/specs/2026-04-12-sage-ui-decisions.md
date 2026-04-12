# SAGE UI — Decision Log

Decisions made autonomously after user signed off (2026-04-12). Review these.

## Decisions Made During Design

These were discussed with the user:

1. **Chat-first with rich cards** (not dashboard) — user selected
2. **Spawn Claude Code CLI as subprocess** (not SDK wrapper) — user selected
3. **Independent server per machine** — user OK with two browser tabs
4. **Wrapper is the evidence system** — agent never generates raw evidence, wrapper captures tool calls
5. **Three-layer display**: automatic rules + agent hints + user pull — user approved
6. **Agent must use line references** — user agreed this is reasonable since we already require structured output
7. **Pattern matching first** (no Haiku classifier), Haiku only for log annotation — user approved
8. **XML protocol tags** for agent output — user approved
9. **React + Tailwind + Node + Express + WebSocket** — user selected
10. **No auth** (Tailscale) — user selected
11. **Monorepo** — user selected
12. **Desktop evidence in right panel**, mobile evidence in auto-swiping bottom sheet — user specified
13. **Restore all open tabs** when reopening project — user specified
14. **Folding phone uses desktop layout** based on viewport width — user approved

## Decisions Made Autonomously

These were made by the agent after user signed off. **Review these.**

15. **Self-correction mechanism**: When agent doesn't use XML protocol, wrapper sends invisible correction message to stdin. Rationale: reduces friction — user doesn't need to manually ask agent to reformat. Risk: could create loops if agent repeatedly fails to comply. Mitigation: limit to 2 retries, then show raw text.

16. **Artifact storage format**: One JSON file per artifact in `.sage/artifacts/{session-id}/`. Rationale: simple, append-only, easy to browse manually. Alternative considered: single JSONL file per session (fewer files but harder to inspect individually).

17. **Project registry location**: `~/.sage/projects.json` (global). Rationale: projects span repos, so the registry shouldn't live inside any one project. The per-project state (sessions, artifacts) lives in `<project>/.sage/`.

18. **Session tab persistence**: Stored in `<project>/.sage/sessions.json` alongside session metadata. Rationale: keeps all project-scoped state together.

19. **Spec structure**: Combined all four design sections into a single spec file rather than separate docs. Rationale: easier to review as one document, sections are interdependent.

20. **Implementation approach**: Will scaffold with Vite + React, implement server-side first (session manager, evidence pipeline), then frontend. Rationale: server is the harder part — frontend is straightforward once the data flow works.

## Decisions Made During Implementation

21. **Spawn-per-turn pattern**: Changed from persistent subprocess with `--input-format stream-json` to spawning a new `claude --print` process per user message, using `--resume` for follow-ups. Rationale: the `--input-format stream-json` approach didn't produce responses (hung indefinitely). The CLI prompt arg approach works reliably.

22. **Temp file output workaround**: On Windows, Node.js `spawn()` with piped stdio doesn't receive output from claude.exe (confirmed: `spawnSync` and `stdio: 'inherit'` work, but async pipe doesn't). Workaround: redirect output to a temp file via bash and poll it every 200ms. This works reliably on Windows with Git Bash.

23. **Dark theme default**: Used dark gray color scheme (gray-900 bg, gray-100 text) throughout. Rationale: most developers prefer dark themes, and the reference claudecodeui also uses dark mode.

24. **Zustand over Redux/Context**: Used Zustand for state management (sessionStore, artifactStore). Rationale: minimal boilerplate, works well with React 18, used successfully in claudecodeui reference.

25. **No syntax highlighting library in v1**: Deferred react-syntax-highlighter integration. Evidence viewer and artifact list use plain `<pre>` with monospace text. Rationale: get the core working first, add polish later.

26. **CLI command requires `--verbose` flag**: Discovered that `--output-format stream-json` requires `--verbose` when used with `--print`. Updated all invocations accordingly.

27. **Switched to Claude Agent SDK (decision 21 superseded)**: After investigation of claudecodeui (uses SDK directly) and happy-cli (spawns node with Claude's JS entry point), chose to use `@anthropic-ai/claude-agent-sdk` as a library instead of spawning CLI subprocess. SDK's `query()` returns an `AsyncGenerator<SDKMessage>` — true real-time streaming, no pipe issues, full tool approval control. The spawn-per-turn workaround with temp files is removed entirely. This is the approach used by the most mature Claude Code wrapper (claudecodeui).
