import { query } from '@anthropic-ai/claude-agent-sdk';
import { v4 as uuidv4 } from 'uuid';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

/**
 * Manages Claude Code sessions using the Claude Agent SDK in persistent
 * streaming mode.
 *
 * Instead of calling query() per turn (which restarts the process each time),
 * we pass an AsyncIterable<SDKUserMessage> as the prompt. The query stays
 * alive and processes messages as they are pushed into the stream.
 *
 * This eliminates the ~10s startup latency between turns.
 */

const sessions = new Map(); // sessionId -> session object
const pendingApprovals = new Map(); // requestId -> { resolve, reject, sessionId }

const CORRECTION_MESSAGE = `[SAGE Protocol] Your last message contained what appears to be a decision point but didn't use the <sage:decision> format. Please reformat your response using the SAGE output protocol:

<sage:decision>
<context>Brief description of the situation</context>
<option key="A" label="Short label">
Description with evidence references.
<ref file="path/to/file" lines="start-end"/>
</option>
</sage:decision>

Also use <sage:ref file="..." lines="..."/> for inline evidence and <sage:test-summary tag="...">...</sage:test-summary> for test results.`;

/**
 * Detect if assistant text contains an unformatted decision point.
 * Returns true if it looks like a decision but doesn't use XML tags.
 */
function needsProtocolCorrection(text) {
  if (!text) return false;

  // Already has sage protocol tags — no correction needed
  if (text.includes('<sage:decision>')) return false;

  // Check for common decision point patterns
  const hasDecisionMarker = /DECISION\s*POINT/i.test(text) ||
    /⏸\s*DECISION/i.test(text);

  const hasNumberedOptions = /\b[A-C]\)\s+\w/.test(text) &&
    (/\bOption\s+[A-C]/i.test(text) || /choose|select|pick/i.test(text));

  return hasDecisionMarker || hasNumberedOptions;
}

/**
 * Handle tool approval request. Sends a permission_request event to the
 * UI via the session's onEvent callback and waits for the user to respond.
 */
function handleToolApproval(session, toolName, toolInput) {
  const requestId = uuidv4();

  // Send permission request to the frontend
  session.onEvent(session.id, {
    type: 'permission_request',
    requestId,
    toolName,
    toolInput,
    session_id: session.claudeSessionId,
  });

  // Return a promise that resolves when the user responds
  return new Promise((resolve, reject) => {
    pendingApprovals.set(requestId, {
      resolve,
      reject,
      sessionId: session.id,
    });

    // Timeout after 5 minutes
    setTimeout(() => {
      if (pendingApprovals.has(requestId)) {
        pendingApprovals.delete(requestId);
        resolve({ allow: false, reason: 'Approval timed out' });
      }
    }, 300000);
  });
}

/**
 * Resolve a pending tool approval from the UI.
 */
export function resolveToolApproval(requestId, decision) {
  const pending = pendingApprovals.get(requestId);
  if (!pending) return false;

  pendingApprovals.delete(requestId);
  pending.resolve(decision);
  return true;
}

/**
 * A pushable async iterable. Call push(value) to enqueue a message,
 * and the consumer (the SDK) will receive it via for-await-of.
 */
class PushableStream {
  constructor() {
    this._queue = [];
    this._resolve = null;
    this._done = false;
  }

  push(value) {
    if (this._done) return;
    if (this._resolve) {
      // Consumer is waiting — deliver immediately
      const resolve = this._resolve;
      this._resolve = null;
      resolve({ value, done: false });
    } else {
      // Consumer not waiting — buffer it
      this._queue.push(value);
    }
  }

  end() {
    this._done = true;
    if (this._resolve) {
      const resolve = this._resolve;
      this._resolve = null;
      resolve({ value: undefined, done: true });
    }
  }

  [Symbol.asyncIterator]() {
    return this;
  }

  next() {
    if (this._queue.length > 0) {
      return Promise.resolve({ value: this._queue.shift(), done: false });
    }
    if (this._done) {
      return Promise.resolve({ value: undefined, done: true });
    }
    // Wait for next push
    return new Promise((resolve) => {
      this._resolve = resolve;
    });
  }
}

/**
 * Create a session and start the persistent query.
 * The query stays alive until the session is closed.
 */
export function createSession(projectPath, onEvent, onClose) {
  const id = uuidv4();
  const inputStream = new PushableStream();

  const session = {
    id,
    claudeSessionId: null,
    projectPath,
    queryInstance: null,
    inputStream,
    status: 'idle', // idle | running | closed
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    onEvent,
    onClose,
  };

  sessions.set(id, session);

  // Start the persistent query in the background
  startQuery(session).catch((err) => {
    console.error(`[session ${id.slice(0, 8)}] Query error:`, err.message);
    session.status = 'closed';
    onClose(id, 1);
  });

  return { id };
}

async function startQuery(session, extraOptions = {}) {
  const options = {
    cwd: session.projectPath,
    permissionMode: 'default',
    tools: { type: 'preset', preset: 'claude_code' },
    systemPrompt: { type: 'preset', preset: 'claude_code' },
    // Tool approval callback — sends permission requests to the UI
    canUseTool: async (toolName, toolInput) => {
      return handleToolApproval(session, toolName, toolInput);
    },
    ...extraOptions,
  };

  const queryInstance = query({
    prompt: session.inputStream,
    options,
  });

  session.queryInstance = queryInstance;

  // Track self-correction retries per turn
  let correctionRetries = 0;
  const MAX_CORRECTIONS = 2;

  // Stream messages from the async generator
  for await (const message of queryInstance) {
    session.lastActivity = new Date().toISOString();

    // Extract Claude session ID from system init
    if (message.type === 'system' && message.session_id) {
      session.claudeSessionId = message.session_id;
    }

    // Detect turn completion — result message means the agent finished a turn
    if (message.type === 'result') {
      session.status = 'idle';
      correctionRetries = 0; // reset for next turn
    }

    // Self-correction: detect malformed decision points
    if (message.type === 'assistant' && message.message?.content) {
      const text = message.message.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');

      if (needsProtocolCorrection(text) && correctionRetries < MAX_CORRECTIONS) {
        correctionRetries++;
        console.log(`[session ${session.id.slice(0, 8)}] Protocol correction attempt ${correctionRetries}`);
        // Suppress the malformed message and inject correction
        session.inputStream.push({
          type: 'user',
          message: {
            role: 'user',
            content: CORRECTION_MESSAGE,
          },
          parent_tool_use_id: null,
          isSynthetic: true,
        });
        continue; // skip forwarding the malformed message
      }
    }

    session.onEvent(session.id, sdkMessageToEvent(message));
  }

  // Query ended (stream closed or process exited)
  session.status = 'closed';
  session.onClose(session.id, 0);
}

/**
 * Resume an existing Claude session by creating a new SAGE session
 * that starts with options.resume pointing to the old Claude session ID.
 */
export function resumeSession(projectPath, claudeSessionId, onEvent, onClose) {
  const id = uuidv4();
  const inputStream = new PushableStream();

  const session = {
    id,
    claudeSessionId, // pre-set from the saved session
    projectPath,
    queryInstance: null,
    inputStream,
    status: 'idle',
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    onEvent,
    onClose,
  };

  sessions.set(id, session);

  // Start query with resume option
  startQuery(session, { resume: claudeSessionId }).catch((err) => {
    console.error(`[session ${id.slice(0, 8)}] Resume error:`, err.message);
    session.status = 'closed';
    onClose(id, 1);
  });

  return { id };
}

/**
 * Send a user message into the persistent query stream.
 */
export function sendMessage(sessionId, content) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }
  if (session.status === 'closed') {
    throw new Error(`Session ${sessionId} is closed`);
  }

  session.status = 'running';
  session.lastActivity = new Date().toISOString();

  // Push a user message into the stream
  session.inputStream.push({
    type: 'user',
    message: {
      role: 'user',
      content: content,
    },
    parent_tool_use_id: null,
  });
}

/**
 * Convert SDK message to a format compatible with our evidence pipeline.
 */
function sdkMessageToEvent(message) {
  switch (message.type) {
    case 'assistant':
      return {
        type: 'assistant',
        message: {
          content: message.message?.content || [],
          model: message.message?.model,
          id: message.message?.id,
          role: 'assistant',
          usage: message.message?.usage,
        },
        session_id: message.session_id,
      };

    case 'stream_event':
      return {
        type: 'stream_event',
        event: message.event,
        session_id: message.session_id,
      };

    case 'result':
      return {
        type: 'result',
        subtype: message.subtype,
        result: message.result,
        duration_ms: message.duration_ms,
        session_id: message.session_id,
        total_cost_usd: message.total_cost_usd,
        usage: message.usage,
      };

    case 'system':
      return {
        type: 'system',
        subtype: message.subtype,
        session_id: message.session_id,
        ...message,
      };

    default:
      return { ...message };
  }
}

export function abortSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.queryInstance) {
    session.queryInstance.close();
  }
  session.inputStream.end();
  session.status = 'closed';
}

export function closeSession(sessionId) {
  abortSession(sessionId);
}

export function getSession(sessionId) {
  return sessions.get(sessionId);
}

export function getAllSessions() {
  return Array.from(sessions.values()).map(s => ({
    id: s.id,
    claudeSessionId: s.claudeSessionId,
    projectPath: s.projectPath,
    status: s.status,
    createdAt: s.createdAt,
    lastActivity: s.lastActivity,
  }));
}

// --- Persistence helpers (unchanged) ---

export function persistSessionMeta(projectPath, sessionId, claudeSessionId, meta = {}) {
  const sageDir = join(projectPath, '.sage');
  const sessionsFile = join(sageDir, 'sessions.json');

  if (!existsSync(sageDir)) {
    mkdirSync(sageDir, { recursive: true });
  }

  let data = { openTabs: [], activeTab: null, sessions: [] };
  if (existsSync(sessionsFile)) {
    try {
      data = JSON.parse(readFileSync(sessionsFile, 'utf-8'));
    } catch (e) { /* start fresh */ }
  }

  const idx = data.sessions.findIndex(s => s.id === sessionId);
  const entry = {
    id: sessionId,
    claudeSessionId,
    createdAt: meta.createdAt || new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    ...meta,
  };

  if (idx >= 0) {
    data.sessions[idx] = { ...data.sessions[idx], ...entry };
  } else {
    data.sessions.push(entry);
  }

  writeFileSync(sessionsFile, JSON.stringify(data, null, 2));
  return data;
}

export function loadSessionMeta(projectPath) {
  const sessionsFile = join(projectPath, '.sage', 'sessions.json');
  if (!existsSync(sessionsFile)) {
    return { openTabs: [], activeTab: null, sessions: [] };
  }
  try {
    return JSON.parse(readFileSync(sessionsFile, 'utf-8'));
  } catch (e) {
    return { openTabs: [], activeTab: null, sessions: [] };
  }
}

export function updateTabState(projectPath, openTabs, activeTab) {
  const sageDir = join(projectPath, '.sage');
  const sessionsFile = join(sageDir, 'sessions.json');

  if (!existsSync(sageDir)) {
    mkdirSync(sageDir, { recursive: true });
  }

  let data = { openTabs: [], activeTab: null, sessions: [] };
  if (existsSync(sessionsFile)) {
    try {
      data = JSON.parse(readFileSync(sessionsFile, 'utf-8'));
    } catch (e) { /* start fresh */ }
  }

  data.openTabs = openTabs;
  data.activeTab = activeTab;
  writeFileSync(sessionsFile, JSON.stringify(data, null, 2));
  return data;
}
