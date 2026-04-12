import WebSocket from 'ws';

/**
 * Tests a real SAGE-like workflow: ask Claude to read a file and analyze it.
 * This triggers tool calls (Read), which the evidence pipeline should capture.
 */

const runTest = async () => {
  const ws = new WebSocket('ws://localhost:3001');
  let sessionId = null;
  let turnStartTime = null;
  let artifactCount = 0;
  let cardCount = 0;

  ws.on('open', () => {
    console.log('[test] WS connected');
    ws.send(JSON.stringify({
      type: 'create_session',
      projectName: 'sage-skill',
    }));
  });

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());

    if (msg.type === 'session_created') {
      sessionId = msg.sessionId;
      console.log(`[test] Session: ${sessionId.slice(0, 8)}`);

      // Send a prompt that will trigger file reads
      turnStartTime = Date.now();
      console.log('\n[test] --- Sending workflow prompt ---');
      ws.send(JSON.stringify({
        type: 'send_message',
        sessionId,
        content: 'Read the file SKILL.md and tell me in one sentence what it is about. Keep your answer short.',
      }));
    } else if (msg.type === 'assistant' && msg.message?.content) {
      const text = msg.message.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');
      if (text) {
        console.log(`[test] Assistant: "${text.slice(0, 200)}"`);
      }

      // Check for tool use blocks
      const toolUses = msg.message.content.filter(b => b.type === 'tool_use');
      for (const tu of toolUses) {
        console.log(`[test] Tool use: ${tu.name}(${JSON.stringify(tu.input).slice(0, 100)})`);
      }

      // Check sage enrichments
      if (msg._sage?.artifacts?.length > 0) {
        artifactCount += msg._sage.artifacts.length;
        for (const a of msg._sage.artifacts) {
          console.log(`[test] Artifact captured: ${a.tool} [${a.classification}] visible=${a.visible}`);
        }
      }
      if (msg._sage?.cards?.length > 0) {
        cardCount += msg._sage.cards.length;
        for (const c of msg._sage.cards) {
          console.log(`[test] Card: ${c.type}`);
        }
      }
      if (msg._sage?.refs?.length > 0) {
        for (const r of msg._sage.refs) {
          console.log(`[test] Ref: ${r.file}:${r.lines}`);
        }
      }
    } else if (msg.type === 'result') {
      const elapsed = Date.now() - turnStartTime;
      console.log(`\n[test] Turn completed in ${elapsed}ms`);
      console.log(`[test] Artifacts captured: ${artifactCount}`);
      console.log(`[test] Cards rendered: ${cardCount}`);
      console.log(`[test] Result: "${String(msg.result || '').slice(0, 200)}"`);

      // Check artifacts on disk
      checkArtifacts(sessionId);
      ws.close();
    } else if (msg.type === 'system' && msg.subtype === 'init') {
      console.log(`[test] Init: model=${msg.model}`);
    }
  });

  ws.on('close', () => {
    console.log('\n[test] Done');
    process.exit(0);
  });

  setTimeout(() => {
    console.log('[test] TIMEOUT');
    ws.close();
    process.exit(1);
  }, 120000);
};

async function checkArtifacts(sessionId) {
  try {
    const res = await fetch(`http://localhost:3001/api/projects/sage-skill/sessions/${sessionId}/artifacts`);
    const artifacts = await res.json();
    console.log(`\n[test] Artifacts on disk: ${artifacts.length}`);
    for (const a of artifacts) {
      console.log(`  ${a.id}: ${a.tool} [${a.classification}] visible=${a.visible} result=${a.result ? 'yes' : 'no'}`);
    }
  } catch (e) {
    console.log('[test] Failed to fetch artifacts:', e.message);
  }
}

runTest();
