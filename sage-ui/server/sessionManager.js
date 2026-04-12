import { query } from '@anthropic-ai/claude-agent-sdk';
import { v4 as uuidv4 } from 'uuid';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

/**
 * Manages Claude Code sessions using the Claude Agent SDK directly.
 *
 * Uses query() from @anthropic-ai/claude-agent-sdk which returns an
 * AsyncGenerator<SDKMessage>. This avoids all subprocess/pipe issues
 * and gives full control over tool approvals and streaming.
 */

const sessions = new Map(); // sessionId -> session object

export function createSession(projectPath) {
  const id = uuidv4();

  const session = {
    id,
    claudeSessionId: null,
    projectPath,
    queryInstance: null,
    status: 'idle', // idle | running | closed
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    abortController: null,
  };

  sessions.set(id, session);
  return { id };
}

/**
 * Send a message to a session. Uses the Claude Agent SDK to process the turn.
 * Events are delivered via the onEvent callback as they stream in.
 */
export async function sendMessage(sessionId, content, onEvent, onComplete) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }

  if (session.status === 'running') {
    throw new Error(`Session ${sessionId} is already processing a message`);
  }

  session.status = 'running';
  session.lastActivity = new Date().toISOString();
  session.abortController = new AbortController();

  const options = {
    cwd: session.projectPath,
    abortController: session.abortController,
    permissionMode: 'default',
    tools: { type: 'preset', preset: 'claude_code' },
    systemPrompt: { type: 'preset', preset: 'claude_code' },
  };

  // Resume existing session if we have one
  if (session.claudeSessionId) {
    options.resume = session.claudeSessionId;
  }

  try {
    const queryInstance = query({
      prompt: content,
      options,
    });

    session.queryInstance = queryInstance;

    // Stream messages from the async generator
    for await (const message of queryInstance) {
      session.lastActivity = new Date().toISOString();

      // Extract Claude session ID from system init message
      if (message.type === 'system' && message.session_id) {
        session.claudeSessionId = message.session_id;
      }

      // Forward the SDK message to the caller
      onEvent(sessionId, sdkMessageToEvent(message));
    }

    session.status = 'idle';
    session.queryInstance = null;
    onComplete(sessionId, 0);
  } catch (error) {
    session.status = 'idle';
    session.queryInstance = null;

    if (error.name === 'AbortError') {
      onComplete(sessionId, -1);
    } else {
      onEvent(sessionId, { type: 'error', content: error.message });
      onComplete(sessionId, 1);
    }
  }
}

/**
 * Convert SDK message to a format compatible with our evidence pipeline.
 * The pipeline expects events that look like Claude Code's stream-json output.
 */
function sdkMessageToEvent(message) {
  switch (message.type) {
    case 'assistant':
      // Full assistant message with content blocks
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
      // Partial streaming event (content_block_delta, etc.)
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
      // Forward other message types as-is
      return { ...message };
  }
}

export function abortSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.abortController) {
    session.abortController.abort();
  }
  session.status = 'idle';
}

export function closeSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;
  abortSession(sessionId);
  session.status = 'closed';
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

/**
 * Persist session metadata to project's .sage/sessions.json
 */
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
    } catch (e) {
      // corrupted file, start fresh
    }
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
