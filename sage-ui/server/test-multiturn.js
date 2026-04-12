import WebSocket from 'ws';

const addProject = async () => {
  await fetch('http://localhost:3001/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'test', path: 'C:/Dev/SAGE/sage-skill' }),
  });
};

const runTest = async () => {
  await addProject();

  const ws = new WebSocket('ws://localhost:3001');
  let sessionId = null;
  let turnCount = 0;
  let turnStartTime = null;
  let firstTokenTime = null;

  const messages = [
    'Say hello in exactly one word. Do not use any tools.',
    'Now say goodbye in exactly one word. Do not use any tools.',
    'What were the two words you just said? Answer in one sentence. Do not use any tools.',
  ];

  const sendNextMessage = () => {
    if (turnCount >= messages.length) {
      console.log(`\n[test] PASS: All ${messages.length} turns completed`);
      ws.close();
      return;
    }
    const msg = messages[turnCount];
    turnStartTime = Date.now();
    firstTokenTime = null;
    console.log(`\n[test] --- Turn ${turnCount + 1} ---`);
    console.log(`[test] Sending: "${msg}"`);
    ws.send(JSON.stringify({
      type: 'send_message',
      sessionId,
      content: msg,
    }));
  };

  ws.on('open', () => {
    console.log('[test] WS connected');
    ws.send(JSON.stringify({
      type: 'create_session',
      projectName: 'test',
    }));
  });

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());

    if (msg.type === 'session_created') {
      sessionId = msg.sessionId;
      console.log(`[test] Session: ${sessionId.slice(0, 8)}`);
      sendNextMessage();
    } else if (msg.type === 'assistant' && msg.message?.content) {
      const text = msg.message.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');
      if (text) {
        if (!firstTokenTime) {
          firstTokenTime = Date.now();
          console.log(`[test] Time to first token: ${firstTokenTime - turnStartTime}ms`);
        }
        console.log(`[test] Assistant: "${text.slice(0, 150)}"`);
      }
    } else if (msg.type === 'result') {
      const totalTime = Date.now() - turnStartTime;
      console.log(`[test] Result: "${String(msg.result || '').slice(0, 150)}"`);
      console.log(`[test] Turn ${turnCount + 1} total time: ${totalTime}ms`);
      turnCount++;
      sendNextMessage();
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
    console.log('[test] TIMEOUT after 300s');
    ws.close();
    process.exit(1);
  }, 300000);
};

runTest();
