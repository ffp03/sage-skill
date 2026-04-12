import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

import {
  createSession,
  resumeSession,
  sendMessage,
  abortSession,
  closeSession,
  getSession,
  persistSessionMeta,
  loadSessionMeta,
  updateTabState,
  resolveToolApproval,
} from './sessionManager.js';

import {
  loadRules,
  processEvent,
  loadArtifacts,
  getArtifact,
} from './evidencePipeline.js';

import {
  listProjects,
  addProject,
  removeProject,
  getProject,
  getProjectPath,
} from './projectManager.js';

import { readFileSync } from 'fs';
import { resolve, relative } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());

// Load evidence classification rules
const rulesPath = join(__dirname, '..', 'rules.json');
loadRules(rulesPath);

// Serve static files from client build in production
const clientDist = join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));

// --- REST API Routes ---

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// Projects
app.get('/api/projects', (req, res) => {
  res.json(listProjects());
});

app.post('/api/projects', (req, res) => {
  const { name, path } = req.body;
  if (!name || !path) {
    return res.status(400).json({ error: 'name and path are required' });
  }
  const project = addProject(name, path);
  res.json({ name, ...project });
});

app.delete('/api/projects/:name', (req, res) => {
  const removed = removeProject(req.params.name);
  res.json({ removed });
});

// Sessions for a project
app.get('/api/projects/:name/sessions', (req, res) => {
  const projectPath = getProjectPath(req.params.name);
  if (!projectPath) {
    return res.status(404).json({ error: 'Project not found' });
  }
  res.json(loadSessionMeta(projectPath));
});

// Update tab state
app.put('/api/projects/:name/tabs', (req, res) => {
  const projectPath = getProjectPath(req.params.name);
  if (!projectPath) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const { openTabs, activeTab } = req.body;
  const data = updateTabState(projectPath, openTabs, activeTab);
  res.json(data);
});

// Artifacts for a session
app.get('/api/projects/:name/sessions/:sessionId/artifacts', (req, res) => {
  const projectPath = getProjectPath(req.params.name);
  if (!projectPath) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const artifacts = loadArtifacts(projectPath, req.params.sessionId);
  res.json(artifacts);
});

// Single artifact
app.get('/api/projects/:name/sessions/:sessionId/artifacts/:artifactId', (req, res) => {
  const projectPath = getProjectPath(req.params.name);
  if (!projectPath) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const artifact = getArtifact(projectPath, req.params.sessionId, req.params.artifactId);
  if (!artifact) {
    return res.status(404).json({ error: 'Artifact not found' });
  }
  res.json(artifact);
});

// Read a file from project directory (for evidence display)
app.get('/api/projects/:name/file', (req, res) => {
  const projectPath = getProjectPath(req.params.name);
  if (!projectPath) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const filePath = req.query.path;
  if (!filePath) {
    return res.status(400).json({ error: 'path query param required' });
  }

  // Security: ensure the file is within the project directory
  const fullPath = resolve(projectPath, filePath);
  const rel = relative(projectPath, fullPath);
  if (rel.startsWith('..')) {
    return res.status(403).json({ error: 'Path outside project directory' });
  }

  try {
    const content = readFileSync(fullPath, 'utf-8');
    res.json({ path: filePath, content });
  } catch (e) {
    res.status(404).json({ error: 'File not found' });
  }
});

// --- WebSocket ---

// Track which sessions each WebSocket client is subscribed to
const clientSessions = new Map(); // ws -> Set<sessionId>

wss.on('connection', (ws) => {
  console.log('[sage-ui] WebSocket client connected');
  clientSessions.set(ws, new Set());

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      handleWsMessage(ws, msg);
    } catch (e) {
      console.error('[sage-ui] Invalid message:', e.message);
      ws.send(JSON.stringify({ type: 'error', content: 'Invalid JSON message' }));
    }
  });

  ws.on('close', () => {
    console.log('[sage-ui] WebSocket client disconnected');
    clientSessions.delete(ws);
  });
});

function handleWsMessage(ws, msg) {
  switch (msg.type) {
    case 'create_session': {
      const projectPath = getProjectPath(msg.projectName);
      if (!projectPath) {
        ws.send(JSON.stringify({ type: 'error', content: 'Project not found' }));
        return;
      }

      // Create session with persistent streaming query
      const { id } = createSession(
        projectPath,
        // onEvent: process through evidence pipeline and forward
        (sessionId, event) => {
          const enriched = processEvent(event, projectPath, sessionId);
          broadcastToSession(sessionId, enriched);
        },
        // onClose: query ended
        (sessionId, code) => {
          broadcastToSession(sessionId, {
            type: 'session_closed',
            sessionId,
            exitCode: code,
          });
          const sess = getSession(sessionId);
          if (sess) {
            persistSessionMeta(projectPath, sessionId, sess.claudeSessionId, {
              status: 'closed',
              lastActivity: new Date().toISOString(),
            });
          }
        }
      );

      // Subscribe this client to the session
      clientSessions.get(ws)?.add(id);

      // Persist session
      persistSessionMeta(projectPath, id, null, {
        createdAt: new Date().toISOString(),
        status: 'active',
      });

      ws.send(JSON.stringify({ type: 'session_created', sessionId: id }));
      break;
    }

    case 'resume_session': {
      const projectPath = getProjectPath(msg.projectName);
      if (!projectPath) {
        ws.send(JSON.stringify({ type: 'error', content: 'Project not found' }));
        return;
      }

      const { id } = resumeSession(
        projectPath,
        msg.claudeSessionId,
        (sessionId, event) => {
          const enriched = processEvent(event, projectPath, sessionId);
          broadcastToSession(sessionId, enriched);
        },
        (sessionId, code) => {
          broadcastToSession(sessionId, {
            type: 'session_closed',
            sessionId,
            exitCode: code,
          });
        }
      );

      clientSessions.get(ws)?.add(id);
      persistSessionMeta(projectPath, id, msg.claudeSessionId, {
        createdAt: new Date().toISOString(),
        status: 'active',
      });

      ws.send(JSON.stringify({ type: 'session_created', sessionId: id }));
      break;
    }

    case 'subscribe_session': {
      clientSessions.get(ws)?.add(msg.sessionId);
      break;
    }

    case 'send_message': {
      try {
        sendMessage(msg.sessionId, msg.content);
      } catch (e) {
        ws.send(JSON.stringify({ type: 'error', content: e.message }));
      }
      break;
    }

    case 'resolve_tool_approval': {
      const resolved = resolveToolApproval(msg.requestId, {
        allow: msg.allow,
        reason: msg.reason,
      });
      if (!resolved) {
        ws.send(JSON.stringify({ type: 'error', content: 'Approval request not found or expired' }));
      }
      break;
    }

    case 'abort_session': {
      abortSession(msg.sessionId);
      break;
    }

    default:
      ws.send(JSON.stringify({ type: 'error', content: `Unknown message type: ${msg.type}` }));
  }
}

function broadcastToSession(sessionId, event) {
  const message = JSON.stringify({ ...event, sessionId });
  for (const [ws, sessions] of clientSessions.entries()) {
    if (sessions.has(sessionId) && ws.readyState === 1) {
      ws.send(message);
    }
  }
}

// SPA fallback — serve index.html for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(join(clientDist, 'index.html'));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`[sage-ui] Server running on http://localhost:${PORT}`);
});
