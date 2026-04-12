# SAGE UI — Implementation Plan

Based on design spec: `2026-04-12-sage-ui-design.md`

## Build Order

Each step produces something testable. Commit after each step.

### Step 1: Project Scaffolding

**Goal:** Empty React + Vite + Tailwind frontend, Express + WebSocket backend, dev server working.

**Files to create:**
```
sage-ui/
  package.json           # workspace root with dev script
  server/
    index.js             # Express + WebSocket server, serves static + API
    package.json          # server dependencies
  client/
    package.json          # React app dependencies
    vite.config.ts        # Vite config with proxy to server
    tailwind.config.js
    postcss.config.js
    index.html
    src/
      main.tsx
      App.tsx             # Placeholder with "SAGE UI" text
      index.css           # Tailwind imports
  rules.json             # Empty rules file
```

**Test:** `npm run dev` starts both server (port 3001) and client (port 3000 with proxy). Browser shows "SAGE UI" page.

### Step 2: Session Manager (Server)

**Goal:** Server can spawn Claude Code as subprocess, pipe messages bidirectionally via WebSocket.

**Files to create/modify:**
```
sage-ui/server/
  sessionManager.js      # Spawn/manage claude processes, track sessions
  index.js               # Add WebSocket handlers for query/message/abort
```

**Key logic:**
- `createSession(projectPath)` → spawns `claude --print --input-format stream-json --output-format stream-json --verbose` in projectPath
- `sendMessage(sessionId, content)` → writes `{"type":"user_message","content":"..."}` to stdin
- `resumeSession(sessionId)` → spawns with `--resume {sessionId}`
- WebSocket forwards all stdout JSONL lines to connected clients
- On process exit, marks session as inactive

**Test:** Connect via WebSocket, send a message, receive streamed JSONL response from Claude.

### Step 3: Evidence Pipeline (Server)

**Goal:** Capture and classify tool events from Claude Code stream.

**Files to create/modify:**
```
sage-ui/server/
  evidencePipeline.js    # Capture, classify, store artifacts
  protocolParser.js      # Parse sage: XML tags from assistant text
  index.js               # Wire pipeline into stream processing
sage-ui/rules.json       # Default classification rules
```

**Key logic:**
- Pipeline receives each JSONL event from Claude
- For `assistant` events with `tool_use` content blocks → create artifact JSON, run through rules engine, store to `.sage/artifacts/{sessionId}/`
- For `assistant` events with `text` content blocks → scan for `<sage:decision>`, `<sage:ref>`, `<sage:test-summary>` tags, parse into structured data
- Forward enriched events to WebSocket (original event + parsed cards/refs)
- Rules engine: load `rules.json`, match tool name + input patterns, set classification + visibility

**Test:** Send a prompt that triggers a file read, verify artifact JSON is created in `.sage/artifacts/`. Send a prompt with `<sage:decision>` tags, verify parsed decision object is forwarded.

### Step 4: Project & Session Persistence (Server)

**Goal:** Manage projects and persist session/tab state.

**Files to create/modify:**
```
sage-ui/server/
  projectManager.js      # CRUD for ~/.sage/projects.json
  index.js               # Add REST routes for projects/sessions
```

**REST routes:**
- `GET /api/projects` → list all projects
- `POST /api/projects` → add project {name, path}
- `DELETE /api/projects/:name` → remove project
- `GET /api/projects/:name/sessions` → list sessions + tab state
- `PUT /api/projects/:name/tabs` → update open tab state

**Test:** curl to add/list projects, verify `~/.sage/projects.json` is created.

### Step 5: Frontend — Basic Chat

**Goal:** Chat interface that connects to server, sends/receives messages, displays text.

**Files to create/modify:**
```
sage-ui/client/src/
  App.tsx                # Router setup
  pages/
    ProjectPage.tsx      # Main project view with chat
    HomePage.tsx         # Project picker
  components/
    chat/
      ChatStream.tsx     # Scrollable message list
      ChatMessage.tsx    # Single message bubble (agent/user)
      ChatInput.tsx      # Message input with send button
  hooks/
    useWebSocket.ts      # WebSocket connection + message handling
    useSession.ts        # Session state management
  stores/
    sessionStore.ts      # Zustand store for messages + session state
```

**Test:** Open browser, see project picker. Add a project. Open project page. Type a message. See Claude's response streamed as text bubbles.

### Step 6: Frontend — Rich Cards

**Goal:** Render decision points, test results, and evidence refs as interactive cards.

**Files to create/modify:**
```
sage-ui/client/src/
  components/
    cards/
      DecisionCard.tsx   # Option buttons + custom input + evidence links
      TestResultCard.tsx  # Color-coded pass/fail table + expandable log
      DiffCard.tsx        # Syntax-highlighted file diff
      EvidenceRef.tsx     # Clickable evidence link
    chat/
      ChatMessage.tsx     # Updated to detect and render cards
```

**Key logic:**
- ChatMessage receives enriched events from the server
- If event contains parsed `sage:decision` → render DecisionCard
- If event contains parsed `sage:test-summary` → render TestResultCard
- If event contains parsed `sage:ref` → render inline EvidenceRef links
- DecisionCard button click → sends user_message via WebSocket
- EvidenceRef click → emits event to load artifact in panel (Step 7)

**Test:** Send mock decision/test events through WebSocket, verify cards render with clickable buttons.

### Step 7: Frontend — Artifact Panel

**Goal:** Right panel (desktop) / bottom sheet (mobile) for browsing artifacts and viewing evidence.

**Files to create/modify:**
```
sage-ui/client/src/
  components/
    artifacts/
      ArtifactPanel.tsx    # Right panel container (desktop)
      ArtifactDrawer.tsx   # Bottom sheet container (mobile)
      ArtifactList.tsx     # Chronological artifact list with type icons
      ArtifactViewer.tsx   # Full content viewer with syntax highlighting
      EvidenceHighlight.tsx # Shows specific line range, highlighted
  hooks/
    useArtifacts.ts        # Fetch/manage artifact state
  stores/
    artifactStore.ts       # Zustand store for artifacts + pinned items
```

**Key logic:**
- ArtifactPanel shows on desktop (>768px), ArtifactDrawer on mobile (<768px)
- Clicking EvidenceRef in chat → loads artifact, scrolls to line range, highlights
- Artifact list filterable by type (file, diff, test, log)
- Pin/unpin artifacts
- Select two artifacts to compare (future iteration)

**Test:** Click "show evidence" on a decision card, verify right panel shows the correct file content at the correct line range.

### Step 8: Frontend — Project/Session Tabs

**Goal:** Project tabs, session inner tabs, tab state persistence.

**Files to create/modify:**
```
sage-ui/client/src/
  components/
    layout/
      ProjectTabs.tsx     # Top-level project tab bar
      SessionTabs.tsx     # Inner session tab bar with +
      SessionList.tsx     # Session picker for new tab
    layout/
      AppLayout.tsx       # Main layout with tab bars + content area
  pages/
    ProjectPage.tsx       # Updated to manage multiple session tabs
```

**Key logic:**
- URL: `/project/:name` loads project, restores all open tabs
- Each session tab connects to its own WebSocket session
- New tab opens SessionList (list of past sessions + "New" button)
- Tab close/open/reorder persisted via `PUT /api/projects/:name/tabs`
- Project tabs at top level, session tabs below

**Test:** Open project with multiple sessions, close browser, reopen — tabs restored.

### Step 9: Self-Correction + Protocol Validation

**Goal:** Wrapper detects malformed agent output, sends correction, caps retries.

**Files to modify:**
```
sage-ui/server/
  protocolParser.js      # Add heuristic detection for unformatted decisions
  sessionManager.js      # Add correction message injection + retry tracking
```

**Key logic:**
- After each assistant text message, check: does it contain "DECISION POINT" or numbered options (A/B/C) but NOT `<sage:decision>` tags?
- If yes and retries < 2: send correction message to stdin, suppress the malformed message from WebSocket
- If retries >= 2: forward raw text as plain bubble, log warning

**Test:** Send a prompt likely to produce a decision point, verify that if the agent doesn't use XML format, it gets corrected.

### Step 10: SKILL.md Output Protocol Update

**Goal:** Update SKILL.md with the output protocol section so agents know the format.

**Files to modify:**
```
SKILL.md                 # Add Output Protocol section
```

**Test:** Read updated SKILL.md, verify protocol section is complete and consistent with protocolParser.js.

### Step 11: Integration Test

**Goal:** Full end-to-end test with a real SAGE project.

**Test steps:**
1. Start sage-ui server
2. Add a project via the UI
3. Start a new session
4. Send a prompt that triggers tool calls
5. Verify artifacts are captured
6. Verify rich cards render for decisions/tests
7. Click an option, verify message is sent to Claude
8. Verify evidence panel shows correct content
9. Close and reopen — verify tab state restored
10. Test on mobile viewport width

## Dependencies

```
Server:
  express, ws, uuid

Client:
  react, react-dom, react-router-dom
  @types/react, @types/react-dom
  typescript, vite, @vitejs/plugin-react
  tailwindcss, postcss, autoprefixer
  zustand (state management)
  react-syntax-highlighter (code display)
```
