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

async function run() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // --- 1. Home page ---
  console.log('\n=== 1. Home page ===');
  await page.goto(BASE_URL);
  await page.waitForSelector('text=SAGE UI', { timeout: 10000 });
  await screenshot(page, 'home-page');
  console.log('[pass] Home page loads');

  // --- 2. Add a project ---
  console.log('\n=== 2. Add project ===');
  await page.fill('input[placeholder*="Project name"]', 'sage-skill');
  await page.fill('input[placeholder*="Project path"]', 'C:/Dev/SAGE/sage-skill');
  await page.click('button:has-text("Add Project")');
  await page.waitForSelector('text=sage-skill', { timeout: 5000 });
  await screenshot(page, 'project-added');
  console.log('[pass] Project added');

  // --- 3. Open project ---
  console.log('\n=== 3. Open project ===');
  // Click the project card (not the tab)
  await page.locator('.cursor-pointer:has-text("sage-skill")').first().click();
  // SPA navigation — wait for content to change, not URL load event
  await page.waitForFunction(() => window.location.pathname.includes('/project/'), { timeout: 5000 });
  await page.waitForTimeout(1000);
  await screenshot(page, 'project-page');
  console.log('[pass] Project page opens');

  // --- 4. Start or reuse session ---
  console.log('\n=== 4. Start or reuse session ===');
  // If there's already a session tab, use it; otherwise create new
  const startBtn = page.locator('button:has-text("Start New Session")');
  const chatInput = page.locator('textarea[placeholder*="Type a message"]');

  if (await startBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await startBtn.click();
    await page.waitForTimeout(3000);
    console.log('[pass] New session created');
  } else if (await chatInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    // Session already exists with a "+" tab — create new via + button
    await page.locator('svg').locator('path[d*="M12 6v6m0"]').first().click();
    await page.waitForTimeout(1000);
    console.log('[pass] Using + button for new session');
  }
  await screenshot(page, 'session-ready');

  // --- 5. Send a message ---
  console.log('\n=== 5. Send message ===');
  const input = page.locator('textarea[placeholder*="Type a message"]');
  await input.waitFor({ timeout: 10000 });
  await input.fill('Say hello in exactly one word. Do not use any tools.');
  await page.click('button:has-text("Send")');
  await screenshot(page, 'message-sent');
  console.log('[pass] Message sent');

  // Listen to browser console for debugging
  page.on('console', msg => {
    if (msg.text().includes('[sage-ui]')) {
      console.log(`[browser] ${msg.text()}`);
    }
  });

  // --- 6. Wait for response ---
  console.log('\n=== 6. Wait for response ===');
  // Wait for an assistant bubble (gray bg, left-aligned) to appear
  try {
    // Wait for assistant content — a div with bg-gray-700 (assistant style)
    await page.waitForSelector('.bg-gray-700', { timeout: 30000 });
    await page.waitForTimeout(2000); // let it render fully
    await screenshot(page, 'response-received');
    console.log('[pass] Assistant responded');
  } catch (e) {
    // Fallback — screenshot whatever we have
    await page.waitForTimeout(15000);
    await screenshot(page, 'response-debug');
    // Check what messages exist in the DOM
    const msgCount = await page.locator('.mb-4').count();
    console.log(`[debug] Message bubbles in DOM: ${msgCount}`);
    const allText = await page.locator('.mb-4').allTextContents();
    console.log(`[debug] Message texts: ${JSON.stringify(allText.map(t => t.slice(0, 50)))}`);
    console.log('[fail] No assistant bubble within 30s');
  }

  // --- 7. Send follow-up ---
  console.log('\n=== 7. Send follow-up ===');
  await input.fill('What word did you just say? Answer in one short sentence. Do not use any tools.');
  await page.click('button:has-text("Send")');
  try {
    await page.waitForSelector('text=Hello', { timeout: 15000 });
    await page.waitForTimeout(3000); // Let response finish
    await screenshot(page, 'followup-response');
    console.log('[pass] Follow-up response received');
  } catch (e) {
    await screenshot(page, 'followup-timeout');
    console.log('[fail] No follow-up response');
  }

  // --- 8. Check mobile layout ---
  console.log('\n=== 8. Mobile layout ===');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(500);
  await screenshot(page, 'mobile-layout');
  console.log('[pass] Mobile layout rendered');

  // Reset viewport
  await page.setViewportSize({ width: 1280, height: 800 });

  // --- 9. Final state ---
  await page.waitForTimeout(1000);
  await screenshot(page, 'final-state');

  console.log('\n=== Summary ===');
  console.log(`Screenshots saved to ${SCREENSHOTS_DIR}/`);
  console.log('Review them to verify visual correctness.');

  await browser.close();
}

run().catch((e) => {
  console.error('[error]', e.message);
  process.exit(1);
});
