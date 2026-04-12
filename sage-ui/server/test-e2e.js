import WebSocket from 'ws';

// First, add a test project
const addProject = async () => {
  const res = await fetch('http://localhost:3001/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'test', path: 'C:/Dev/SAGE/sage-skill' }),
  });
  console.log('[test] Project added:', (await res.json()).name);
};

const runTest = async () => {
  await addProject();

  const ws = new WebSocket('ws://localhost:3001');
  let sessionId = null;

  ws.on('open', () => {
    console.log('[test] WS connected');
    ws.send(JSON.stringify({
      type: 'create_session',
      projectName: 'test'
    }));
  });

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    const summary = msg.type + (msg.subtype ? ':' + msg.subtype : '');

    if (msg.type === 'assistant' && msg.message?.content) {
      const text = msg.message.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');
      console.log(`[test] Event: ${summary} -> "${text.slice(0, 100)}"`);

      if (msg._sage?.cards?.length > 0) {
        console.log(`[test] SAGE cards: ${msg._sage.cards.map(c => c.type).join(', ')}`);
      }
      if (msg._sage?.artifacts?.length > 0) {
        console.log(`[test] Artifacts: ${msg._sage.artifacts.map(a => a.tool).join(', ')}`);
      }
    } else if (msg.type === 'session_created') {
      sessionId = msg.sessionId;
      console.log(`[test] Session created: ${sessionId.slice(0, 8)}`);
      // Send first message
      console.log('[test] Sending test message...');
      ws.send(JSON.stringify({
        type: 'send_message',
        sessionId,
        content: 'Say hello in exactly one word. Do not use any tools.'
      }));
    } else if (msg.type === 'turn_complete') {
      console.log(`[test] PASS: Turn completed (exit code: ${msg.exitCode})`);
      ws.close();
    } else if (msg.type === 'result') {
      console.log(`[test] Result: ${msg.result?.slice(0, 100)}`);
    } else if (msg.type !== 'system') {
      console.log(`[test] Event: ${summary}`);
    } else {
      console.log(`[test] System: ${summary}`);
    }
  });

  ws.on('error', (err) => {
    console.error('[test] WS error:', err.message);
    process.exit(1);
  });

  ws.on('close', () => {
    console.log('[test] WS closed');
    process.exit(0);
  });

  setTimeout(() => {
    console.log('[test] TIMEOUT after 120s');
    ws.close();
    process.exit(1);
  }, 120000);
};

runTest();
