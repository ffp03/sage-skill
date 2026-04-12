import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const SCREENSHOTS_DIR = './test-screenshots';
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

const BASE_URL = 'http://localhost:3000';
let step = 0;

async function screenshot(page, name) {
  step++;
  const path = `${SCREENSHOTS_DIR}/${String(step).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path, fullPage: true });
  console.log(`[screenshot] ${path}`);
}

const SAGE_PROMPT = `You are testing the SAGE UI protocol. Output the following EXACT text (including XML tags) as your response. Do not modify it, do not add explanation, do not use any tools:

I've analyzed the codebase and found the evidence pipeline needs optimization.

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
</option>
</sage:decision>

Looking at the test results:

<sage:test-summary tag="exp-pipeline-v2">
Results: 8/10 passed. Key failures:
- test_large_file: timeout after 30s on 5MB file
- test_concurrent_writes: race condition in artifact numbering
</sage:test-summary>`;

async function run() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  page.on('console', msg => {
    if (msg.text().includes('[sage-ui]') || msg.text().includes('SAGE')) {
      console.log(`[browser] ${msg.text()}`);
    }
  });

  // Setup: navigate to project page
  console.log('=== Setup ===');
  await page.goto(BASE_URL);
  await page.waitForSelector('text=SAGE UI', { timeout: 10000 });

  // Add project if needed
  const projectCard = page.locator('.cursor-pointer:has-text("sage-skill")');
  if (!(await projectCard.isVisible({ timeout: 1000 }).catch(() => false))) {
    await page.fill('input[placeholder*="Project name"]', 'sage-skill');
    await page.fill('input[placeholder*="Project path"]', 'C:/Dev/SAGE/sage-skill');
    await page.click('button:has-text("Add Project")');
    await page.waitForTimeout(500);
  }

  // Open project
  await projectCard.first().click();
  await page.waitForFunction(() => window.location.pathname.includes('/project/'), { timeout: 5000 });
  await page.waitForTimeout(1000);

  // Start new session if needed
  const startBtn = page.locator('button:has-text("Start New Session")');
  if (await startBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await startBtn.click();
    await page.waitForTimeout(3000);
  }

  // Wait for input to be ready
  const input = page.locator('textarea[placeholder*="Type a message"]');
  await input.waitFor({ timeout: 10000 });
  await screenshot(page, 'ready');

  // Send the SAGE protocol prompt
  console.log('\n=== Sending SAGE protocol prompt ===');
  await input.fill(SAGE_PROMPT);
  await page.click('button:has-text("Send")');
  console.log('[test] Prompt sent, waiting for response...');

  // Wait for decision card to appear (amber border = decision card)
  try {
    await page.waitForSelector('.border-amber-600\\/40', { timeout: 60000 });
    console.log('[pass] Decision card appeared!');
    await page.waitForTimeout(2000); // let everything render
    await screenshot(page, 'decision-card');
  } catch (e) {
    console.log('[info] No decision card border found, waiting longer...');
    await page.waitForTimeout(15000);
    await screenshot(page, 'response-state');
  }

  // Check for test result card
  const testCard = page.locator('text=Test Results');
  if (await testCard.isVisible({ timeout: 2000 }).catch(() => false)) {
    console.log('[pass] Test result card visible');
  } else {
    console.log('[info] Test result card not found');
  }

  // Check for evidence ref links
  const evidenceLinks = page.locator('text=evidencePipeline.js');
  const refCount = await evidenceLinks.count();
  console.log(`[test] Evidence ref links found: ${refCount}`);

  // Try clicking an evidence ref to test artifact panel
  if (refCount > 0) {
    console.log('[test] Clicking evidence ref...');
    await evidenceLinks.first().click();
    await page.waitForTimeout(2000);
    await screenshot(page, 'evidence-panel');
  }

  // Click a "Choose" button on a decision option
  const chooseBtn = page.locator('button:has-text("Choose A")');
  if (await chooseBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    console.log('[test] Clicking Choose A...');
    await chooseBtn.click();
    await page.waitForTimeout(1000);
    await screenshot(page, 'option-selected');
    console.log('[pass] Option A selected');
  } else {
    console.log('[info] Choose button not found');
  }

  // Test mobile layout with cards
  console.log('\n=== Mobile layout with cards ===');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(500);
  await screenshot(page, 'mobile-cards');

  // Final screenshot
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(500);
  await screenshot(page, 'final');

  console.log('\n=== Summary ===');
  console.log('Screenshots saved to ./test-screenshots/');

  await browser.close();
}

run().catch((e) => {
  console.error('[error]', e.message);
  process.exit(1);
});
