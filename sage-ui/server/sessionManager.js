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

async function startQuery(session) {
  const options = {
    cwd: session.projectPath,
    permissionMode: 'default',
    tools: { type: 'preset', preset: 'claude_code' },
    systemPrompt: { type: 'preset', preset: 'claude_code' },
  };

  const queryInstance = query({
    prompt: session.inputStream,
    options,
  });

  session.queryInstance = queryInstance;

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
    }

    session.onEvent(session.id, sdkMessageToEvent(message));
  }

  // Query ended (stream closed or process exited)
  session.status = 'closed';
  session.onClose(session.id, 0);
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
