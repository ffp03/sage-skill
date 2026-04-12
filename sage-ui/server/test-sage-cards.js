import WebSocket from 'ws';

/**
 * Tests SAGE protocol cards: decision points, evidence refs, test summaries.
 * Instructs Claude to output in the SAGE XML format and verifies parsing.
 */

const SAGE_PROMPT = `You are testing the SAGE UI protocol. Output the following EXACT text (including XML tags) as your response. Do not modify it, do not add anything before or after, do not use any tools:

I've analyzed the codebase and found two areas that need attention.

<sage:decision>
<context>The evidence pipeline needs optimization for large files</context>
<option key="A" label="Stream file content lazily">
Only load file sections when the user requests them, reducing memory usage.
<ref file="sage-ui/server/evidencePipeline.js" lines="68-95"/>
</option>
<option key="B" label="Add file size limits to capture">
Skip capturing files larger than 1MB, with a warning in the artifact list.
<ref file="sage-ui/rules.json" lines="1-10"/>
</option>
<option key="C" label="Compress artifacts on disk">
Use gzip for artifact storage, trading CPU for disk space.
<ref file="sage-ui/server/sessionManager.js" lines="1-20"/>
</option>
</sage:decision>

Looking at the test results from the last run:

<sage:test-summary tag="exp-pipeline-v2">
Results: 8/10 passed. Key failures:
- test_large_file: timeout after 30s on 5MB file
- test_concurrent_writes: race condition in artifact numbering
</sage:test-summary>

The main issue is in the capture function <sage:ref file="sage-ui/server/evidencePipeline.js" lines="68-95"/> where sequential file I/O blocks the event loop.`;

const runTest = async () => {
  const ws = new WebSocket('ws://localhost:3001');
  let sessionId = null;
  let decisions = [];
  let testSummaries = [];
  let refs = [];
  let artifacts = [];
  let cleanTexts = [];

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
      console.log('[test] Sending SAGE protocol prompt...\n');
      ws.send(JSON.stringify({
        type: 'send_message',
        sessionId,
        content: SAGE_PROMPT,
      }));

    } else if (msg.type === 'assistant' && msg.message?.content) {
      // Check raw text
      const text = msg.message.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');

      // Check sage enrichments
      if (msg._sage?.cards) {
        for (const card of msg._sage.cards) {
          if (card.type === 'decision') {
            decisions.push(card.data);
            console.log(`[test] DECISION CARD found:`);
            console.log(`  Context: ${card.data.context}`);
            console.log(`  Options: ${card.data.options.length}`);
            for (const opt of card.data.options) {
              console.log(`    ${opt.key}) ${opt.label}`);
              console.log(`       Description: ${opt.description.slice(0, 80)}`);
              console.log(`       Refs: ${opt.refs.map(r => `${r.file}:${r.lines}`).join(', ') || 'none'}`);
            }
          }
          if (card.type === 'test-summary') {
            testSummaries.push(card.data);
            console.log(`[test] TEST SUMMARY CARD found:`);
            console.log(`  Tag: ${card.data.tag}`);
            console.log(`  Content: ${card.data.content.slice(0, 100)}`);
          }
        }
      }

      if (msg._sage?.refs) {
        refs.push(...msg._sage.refs);
        for (const ref of msg._sage.refs) {
          console.log(`[test] EVIDENCE REF: ${ref.file}:${ref.lines}`);
        }
      }

      if (msg._sage?.cleanText) {
        cleanTexts.push(msg._sage.cleanText);
        console.log(`[test] Clean text (tags stripped): "${msg._sage.cleanText.slice(0, 100)}..."`);
      }

      if (msg._sage?.artifacts) {
        artifacts.push(...msg._sage.artifacts);
      }

    } else if (msg.type === 'result') {
      console.log('\n[test] === RESULTS ===');
      console.log(`[test] Decision cards: ${decisions.length}`);
      console.log(`[test] Test summary cards: ${testSummaries.length}`);
      console.log(`[test] Evidence refs: ${refs.length}`);
      console.log(`[test] Artifacts: ${artifacts.length}`);

      // Verify expected output
      let pass = true;

      if (decisions.length !== 1) {
        console.log(`[FAIL] Expected 1 decision card, got ${decisions.length}`);
        pass = false;
      } else {
        const d = decisions[0];
        if (d.options.length !== 3) {
          console.log(`[FAIL] Expected 3 options, got ${d.options.length}`);
          pass = false;
        }
        if (!d.options[0]?.refs?.length) {
          console.log(`[FAIL] Option A should have refs`);
          pass = false;
        }
      }

      if (testSummaries.length !== 1) {
        console.log(`[FAIL] Expected 1 test summary, got ${testSummaries.length}`);
        pass = false;
      } else {
        if (testSummaries[0].tag !== 'exp-pipeline-v2') {
          console.log(`[FAIL] Expected tag 'exp-pipeline-v2', got '${testSummaries[0].tag}'`);
          pass = false;
        }
      }

      if (refs.length < 1) {
        console.log(`[FAIL] Expected at least 1 inline ref`);
        pass = false;
      }

      if (pass) {
        console.log('\n[test] ALL CHECKS PASSED');
      }

      ws.close();
    }
  });

  ws.on('close', () => {
    console.log('[test] Done');
    process.exit(0);
  });

  setTimeout(() => {
    console.log('[test] TIMEOUT');
    ws.close();
    process.exit(1);
  }, 120000);
};

runTest();
