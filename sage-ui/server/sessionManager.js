import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { readFileSync, writeFileSync, mkdirSync, existsSync, watchFile, unwatchFile } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

/**
 * Manages Claude Code CLI sessions using spawn-per-turn pattern.
 *
 * Each user message spawns a new claude process:
 * - First message: `claude --print "msg" --output-format stream-json --verbose`
 * - Follow-ups: `claude --print --resume {sessionId} "msg" --output-format stream-json --verbose`
 *
 * This is more reliable than keeping a persistent subprocess with --input-format stream-json.
 */

const sessions = new Map(); // sessionId -> session object

export function createSession(projectPath) {
  const id = uuidv4();

  const session = {
    id,
    claudeSessionId: null, // extracted from init event
    projectPath,
    proc: null,
    status: 'idle', // idle | running | closed
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
  };

  sessions.set(id, session);
  return { id };
}

/**
 * Send a message to a session. Spawns a claude process for this turn.
 *
 * On Windows, Node.js spawn with piped stdio doesn't receive output from
 * claude.exe (suspected buffering issue). Workaround: redirect output to
 * a temp file and poll it for new lines.
 */
export function sendMessage(sessionId, content, onEvent, onComplete) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }

  if (session.status === 'running') {
    throw new Error(`Session ${sessionId} is already processing a message`);
  }

  session.status = 'running';
  session.lastActivity = new Date().toISOString();

  // Build args for execSync fallback in a worker
  const args = ['--print', '--output-format', 'stream-json', '--verbose'];

  if (session.claudeSessionId) {
    args.push('--resume', session.claudeSessionId);
  }

  args.push(content);

  // Output to temp file using bash (works on Git Bash / WSL)
  const outFile = join(tmpdir(), `sage-session-${sessionId}.jsonl`).replace(/\\/g, '/');
  writeFileSync(outFile, ''); // Clear/create

  // Use bash -c to ensure proper output redirect
  const bashCmd = `claude ${args.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ')} > "${outFile}" 2>&1`;

  const proc = spawn('bash', ['-c', bashCmd], {
    cwd: session.projectPath,
    stdio: 'ignore',
    windowsHide: true,
  });

  session.proc = proc;

  // Poll the output file for new lines
  let bytesRead = 0;
  let lineBuffer = '';

  const pollInterval = setInterval(() => {
    try {
      const content = readFileSync(outFile, 'utf-8');
      if (content.length > bytesRead) {
        const newContent = content.slice(bytesRead);
        bytesRead = content.length;

        lineBuffer += newContent;
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            session.lastActivity = new Date().toISOString();

            if (event.type === 'system' && event.subtype === 'init') {
              session.claudeSessionId = event.session_id;
            }

            onEvent(sessionId, event);
          } catch (e) {
            onEvent(sessionId, { type: 'raw', content: line });
          }
        }
      }
    } catch (e) {
      // File might not exist yet or be locked
    }
  }, 200); // Poll every 200ms

  proc.on('close', (code) => {
    // Final poll to catch any remaining output
    setTimeout(() => {
      try {
        const content = readFileSync(outFile, 'utf-8');
        if (content.length > bytesRead) {
          const remaining = content.slice(bytesRead);
          const lines = (lineBuffer + remaining).split('\n');
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const event = JSON.parse(line);
              if (event.type === 'system' && event.subtype === 'init') {
                session.claudeSessionId = event.session_id;
              }
              onEvent(sessionId, event);
            } catch (e) {
              onEvent(sessionId, { type: 'raw', content: line });
            }
          }
        }
      } catch (e) { /* ignore */ }

      clearInterval(pollInterval);
      session.status = 'idle';
      session.proc = null;
      onComplete(sessionId, code);
    }, 500);
  });
}

export function abortSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.proc && session.status === 'running') {
    session.proc.kill('SIGTERM');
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
