import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());

// Serve static files from client build in production
const clientDist = join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// WebSocket connection
wss.on('connection', (ws) => {
  console.log('[sage-ui] WebSocket client connected');

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      console.log('[sage-ui] Received:', msg.type);
      // Will be wired up in Step 2
    } catch (e) {
      console.error('[sage-ui] Invalid message:', e.message);
    }
  });

  ws.on('close', () => {
    console.log('[sage-ui] WebSocket client disconnected');
  });
});

// SPA fallback — serve index.html for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(join(clientDist, 'index.html'));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`[sage-ui] Server running on http://localhost:${PORT}`);
});
