import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

/**
 * Manages Claude Code CLI subprocess sessions.
 * Each session spawns `claude --print --input-format stream-json --output-format stream-json --verbose`
 * and pipes messages bidirectionally via callbacks.
 */

const sessions = new Map(); // sessionId -> session object

export function createSession(projectPath, onEvent, onClose) {
  const id = uuidv4();

  const args = [
    '--print',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
  ];

  const proc = spawn('claude', args, {
    cwd: projectPath,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: true,
  });

  const session = {
    id,
    claudeSessionId: null, // extracted from init event
    projectPath,
    proc,
    status: 'active',
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    buffer: '', // partial line buffer for stdout
  };

  // Parse JSONL from stdout
  proc.stdout.on('data', (chunk) => {
    session.buffer += chunk.toString();
    const lines = session.buffer.split('\n');
    // Keep the last incomplete line in the buffer
    session.buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        session.lastActivity = new Date().toISOString();

        // Extract claude session ID from init event
        if (event.type === 'system' && event.subtype === 'init') {
          session.claudeSessionId = event.session_id;
        }

        onEvent(id, event);
      } catch (e) {
        // Non-JSON output, forward as raw
        onEvent(id, { type: 'raw', content: line });
      }
    }
  });

  proc.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) {
      onEvent(id, { type: 'error', content: text });
    }
  });

  proc.on('close', (code) => {
    session.status = 'closed';
    session.exitCode = code;
    onClose(id, code);
  });

  sessions.set(id, session);
  return { id, claudeSessionId: session.claudeSessionId };
}

export function resumeSession(projectPath, claudeSessionId, onEvent, onClose) {
  const id = uuidv4();

  const args = [
    '--print',
    '--resume', claudeSessionId,
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
  ];

  const proc = spawn('claude', args, {
    cwd: projectPath,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: true,
  });

  const session = {
    id,
    claudeSessionId,
    projectPath,
    proc,
    status: 'active',
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    buffer: '',
  };

  proc.stdout.on('data', (chunk) => {
    session.buffer += chunk.toString();
    const lines = session.buffer.split('\n');
    session.buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        session.lastActivity = new Date().toISOString();
        if (event.type === 'system' && event.subtype === 'init') {
          session.claudeSessionId = event.session_id;
        }
        onEvent(id, event);
      } catch (e) {
        onEvent(id, { type: 'raw', content: line });
      }
    }
  });

  proc.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) {
      onEvent(id, { type: 'error', content: text });
    }
  });

  proc.on('close', (code) => {
    session.status = 'closed';
    session.exitCode = code;
    onClose(id, code);
  });

  sessions.set(id, session);
  return { id };
}

export function sendMessage(sessionId, content) {
  const session = sessions.get(sessionId);
  if (!session || session.status !== 'active') {
    throw new Error(`Session ${sessionId} not found or not active`);
  }

  const msg = JSON.stringify({ type: 'user_message', content }) + '\n';
  session.proc.stdin.write(msg);
  session.lastActivity = new Date().toISOString();
}

export function abortSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.proc && session.status === 'active') {
    session.proc.kill('SIGTERM');
  }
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

  // Update or add session entry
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
