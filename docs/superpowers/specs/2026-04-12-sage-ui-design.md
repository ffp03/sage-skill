# SAGE UI — Design Specification

**Date:** 2026-04-12  
**Status:** Approved (Sections 1-4 reviewed with user)

## Problem

The SAGE skill is a CLI guideline. Claude Code's terminal interface is poor for:
- Reviewing raw evidence (file contents, logs, comparisons)
- Choosing between proposed options at decision points
- Browsing captured artifacts across a session

The user needs a dedicated web UI that makes SAGE's human-in-the-loop workflow practical.

## Solution Overview

A web application (SAGE UI) that wraps Claude Code CLI as a subprocess, providing:
1. **Chat-first interface** with rich cards for SAGE artifacts (decisions, test results, diffs, evidence)
2. **Evidence pipeline** that captures all tool calls/results automatically — the agent never generates raw evidence
3. **One-click decisions** at decision points with evidence references
4. **Artifact drawer** for browsing all captured data
5. **Responsive layout** for desktop, folding phone (wide), and single-screen mobile

## Architecture

### Three Layers

```
Browser (React + Tailwind)
    ↕ WebSocket
SAGE Server (Node.js + Express)
    ├── Session Manager (spawns/manages claude CLI processes)
    └── Evidence Pipeline (captures, classifies, indexes artifacts)
    ↕ subprocess stdio
Claude Code CLI (--output-format stream-json)
```

### Session Manager

- Spawns `claude --print --input-format stream-json --output-format stream-json --verbose` as a child process in the project directory
- Input format: `{"type":"user_message","content":"..."}` written to stdin
- Output format: JSONL with event types: `system` (init, hooks), `assistant` (content blocks including text and tool_use), `result` (final summary)
- Resumes sessions via `claude --print --resume {session-id} --input-format stream-json --output-format stream-json --verbose`
- Pipes the JSON stream to the Evidence Pipeline and WebSocket
- Receives user messages from the WebSocket and writes to Claude's stdin as `user_message` JSON
- Tracks active/past sessions per project, extracts `session_id` from the `system/init` event
- Persists session metadata to `.sage/sessions.json` in the project directory

When user clicks a decision option, the wrapper sends:
```json
{"type":"user_message","content":"I choose option B: Restructure prompt to storytelling"}
```
When user types a custom message, it's sent as-is in the same format.

### Evidence Pipeline

Sits between the Claude Code stream and the frontend. Three stages:

#### 1. Capture

Every tool event from Claude Code's stream-json output is appended to `.sage/artifacts/{session-id}/`. Each artifact:

```json
{
  "id": "a-017",
  "timestamp": "2026-04-12T14:32:03Z",
  "tool": "Read",
  "input": {"file_path": "ground_truth/extracted.md"},
  "result": "<full file content>",
  "classification": null,
  "visible": false
}
```

Everything is captured. No filtering at this stage.

#### 2. Classify

A rules engine runs on each artifact. Rules live in `sage-ui/rules.json`:

```json
[
  {
    "name": "test-results",
    "match": {"tool": "Bash", "input.command": "*sage_runner*|*pytest*"},
    "action": {"classify": "test-result", "visible": true, "card": "test-result"}
  },
  {
    "name": "file-diff",
    "match": {"tool": "Edit"},
    "action": {"classify": "diff", "visible": true, "card": "diff"}
  },
  {
    "name": "file-read",
    "match": {"tool": "Read"},
    "action": {"classify": "file-content", "visible": false}
  }
]
```

Rules evaluated in order, first match wins. Default: captured but hidden.

Agent hint markers (`<sage:ref>`, `<sage:decision>`) override classification at the display layer.

#### 3. Display

Three visibility states:

| State | Source | Location |
|-------|--------|----------|
| **Shown** | Rule `visible: true` or agent hint | Inline in chat as rich card |
| **Hidden** | Default | Artifact drawer only |
| **Pinned** | User action | Persistent in artifact panel |

### Data Storage

```
~/.sage/
  projects.json              # maps project names to directory paths

<project-dir>/.sage/
  sessions.json              # session list, tab state, metadata
  artifacts/
    {session-id}/
      artifact-001.json
      artifact-002.json
      ...
```

### Project Management

- `~/.sage/projects.json` maps project names to directory paths
- Landing page: project picker with registered projects + "Add project" button
- Projects bookmarkable at `localhost:3000/project/{name}`
- CLI shortcut: `sage-ui add my-app C:/Dev/my-app`

### Session Management

- Each project has inner tabs for sessions
- Tab state (which tabs are open, which is active) persisted in `.sage/sessions.json`
- Opening a project restores all previously open tabs
- New inner tab opens session list with "New session" option
- If a session's Claude process is still running, reconnects; otherwise shows read-only history with resume option

## Agent Output Protocol

The SKILL.md defines structured XML output formats that the wrapper parses.

### Decision Points

```xml
<sage:decision>
<context>Based on test failures in test_3 and test_7</context>
<option key="A" label="Add constraint: no rubric headers">
Targets test_3, test_7. Simple rule addition.
<ref file="run.log" lines="42-58"/>
</option>
<option key="B" label="Restructure prompt to storytelling">
Targets test_3, test_7, test_12. Broader change.
<ref file="outputs/draft-v3.md" lines="1-15"/>
<ref file="ground_truth/extracted.md" lines="1-18"/>
</option>
<option key="C" label="Split into per-section rules">
Targets test_3 only. Safest, most incremental.
<ref file="run.log" lines="42-50"/>
</option>
</sage:decision>
```

### Evidence References

```xml
Comparing the opening paragraphs
<sage:ref file="outputs/draft-v3.md" lines="3-12"/>
against the PI's version
<sage:ref file="ground_truth/extracted.md" lines="5-18"/>,
the draft uses rubric-style headers while the PI uses narrative flow.
```

### Test Result Summary

```xml
<sage:test-summary tag="exp-01">
Results: 14/20 passed. Key failures:
- test_3: rubric headers detected (lines 5, 12, 19)
- test_7: narrative flow score below threshold
</sage:test-summary>
```

### Wrapper Behavior

| Tag | Wrapper action |
|-----|----------------|
| `<sage:decision>` | Render decision card with option buttons, wire evidence links to artifact panel |
| `<sage:ref>` | Strip from chat text, render as clickable "show evidence" link, load referenced lines from captured artifact |
| `<sage:test-summary>` | Render test results card, cross-reference with captured sage_runner output |

### Self-Correction

When the agent outputs a decision point without the XML protocol (detected by heuristics like "DECISION POINT" text with numbered options), the wrapper auto-sends a correction message to Claude's stdin:

```
[SAGE Protocol] Your last message contained a decision point but didn't
use the <sage:decision> format. Please reformat using the protocol
defined in SKILL.md.
```

This is invisible to the user. The user sees only the correctly formatted card.

Self-correction is limited to 2 retries. If the agent fails to comply after 2 attempts, the wrapper renders the raw text as a plain chat bubble and logs a warning. This prevents infinite correction loops.

## UI/UX Layout

### Desktop (>768px)

```
┌──────────────────────────────────────────────────────────────────┐
│  SAGE    │ project-1  │ project-2  │                  [+ Project] │
├──────────┴────────────┴────────────┴─────────────────────────────┤
│  Session A  │  Session B  │  +                                   │
├──────────────────────────────────────────┬───────────────────────┤
│                                          │                       │
│  Chat Stream                             │  Artifact Panel       │
│  (rich cards inline)                     │  (collapsible)        │
│                                          │                       │
│  - Agent text bubbles                    │  Shows: evidence when │
│  - Test result cards                     │  clicked from decision│
│  - Decision point cards                  │  card, or browsable   │
│  - File diff cards                       │  artifact list        │
│                                          │                       │
├──────────────────────────────────────────┴───────────────────────┤
│  Message input                                           [Send]  │
└──────────────────────────────────────────────────────────────────┘
```

- Clicking "show evidence" on a decision option loads referenced content in the right artifact panel, highlighted at specific lines
- Decision card stays in view on the left for simultaneous reading
- Artifact panel also serves as browsable drawer (chronological list, filterable by type)
- Pinned artifacts persist at bottom of panel

### Folding Phone (wide mode, >768px)

Same as desktop layout. Detected by viewport width, not device type.

### Single Screen Mobile (<768px)

```
┌──────────────────────────┐
│  SAGE  ≡  project  ▾     │
├──────────────────────────┤
│  Session A │ Session B │+ │
├──────────────────────────┤
│                          │
│  Chat Stream (full width)│
│  Cards stack full-width  │
│  Larger touch targets    │
│                          │
│          [Artifacts ↑]   │
├──────────────────────────┤
│ Message input     [Send] │
└──────────────────────────┘
```

- Project selector in hamburger menu
- Session tabs scroll horizontally
- Clicking "show evidence" auto-swipes up bottom sheet with referenced content
- Evidence comparisons stack vertically (not side-by-side)
- Artifact drawer is the bottom sheet

### Rich Card Types

| Card | Trigger | Content |
|------|---------|---------|
| Test results | `<sage:test-summary>` or Bash with sage_runner | Color-coded pass/fail table, Haiku annotations on failures, expandable raw log |
| Decision point | `<sage:decision>` | Option buttons with evidence links, custom text input |
| File diff | Edit tool call | Syntax-highlighted diff with line numbers |
| Evidence comparison | `<sage:ref>` in chat | Highlighted line ranges from captured artifacts |
| Code/log viewer | Visible artifact | Syntax-highlighted, optionally Haiku-annotated |

### Log Rendering

For code logs and test output, the wrapper can optionally pipe content through Haiku to:
- Add plain-English annotations to error messages
- Summarize verbose log sections
- Highlight the most relevant lines

This is opt-in per card (a "annotate" button on log viewers).

## Tech Stack

- **Frontend:** React 18 + TypeScript + Tailwind CSS + Vite
- **Backend:** Node.js + Express + WebSocket (ws library)
- **No database:** All state in JSON files (`.sage/` directories)
- **No authentication:** User secures access via Tailscale
- **Deployment:** Independent server per machine (local PC, cloud VM)

## Packaging

Monorepo in `sage-skill`:
```
sage-skill/
  SKILL.md              # agent behavior + output protocol
  sage_init.py          # project initializer
  sage_runner.py        # test runner
  sage-ui/              # the web application
    package.json
    server/             # Node.js backend
    src/                # React frontend
    rules.json          # evidence classification rules
  examples/
  docs/
```

## Iteration Strategy

The evidence pipeline (capture, classify, display) is the core innovation and will need multiple iterations. Design for this:

- Classification rules in a single `rules.json` file, easy to tweak
- Artifact drawer as a safety net — even when auto-filtering is wrong, user can pull anything
- Agent hint vocabulary starts small (`<sage:decision>`, `<sage:ref>`, `<sage:test-summary>`) and expands as needed
- Each real SAGE session reveals what's missing or noisy — apply SAGE methodology to its own tool

## Non-Goals (v1)

- Cross-machine session syncing (separate servers per machine)
- Authentication (Tailscale handles it)
- Plugin system
- Multiple AI provider support (Claude Code only)
- Haiku classifier for evidence (pattern matching first, Haiku only for log annotation)
