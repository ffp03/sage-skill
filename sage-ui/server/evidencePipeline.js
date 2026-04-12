import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * Evidence Pipeline: captures tool events, classifies them, and stores as artifacts.
 *
 * Three stages:
 * 1. Capture: store every tool event as an artifact JSON file
 * 2. Classify: run rules engine to set classification + visibility
 * 3. Enrich: parse sage: XML tags from assistant text, attach structured data
 */

let rules = [];

export function loadRules(rulesPath) {
  try {
    rules = JSON.parse(readFileSync(rulesPath, 'utf-8'));
  } catch (e) {
    console.error('[evidence] Failed to load rules:', e.message);
    rules = [];
  }
}

/**
 * Process a Claude Code stream event through the evidence pipeline.
 * Returns an enriched event with artifact and card data attached.
 */
export function processEvent(event, projectPath, sessionId) {
  const enriched = { ...event, _sage: {} };

  if (event.type === 'assistant' && event.message?.content) {
    const artifacts = [];
    const cards = [];

    for (const block of event.message.content) {
      // Tool use → capture as artifact
      if (block.type === 'tool_use') {
        const artifact = captureToolUse(block, projectPath, sessionId);
        if (artifact) {
          artifacts.push(artifact);
        }
      }

      // Tool result → update the artifact with result data
      if (block.type === 'tool_result') {
        updateArtifactResult(block, projectPath, sessionId);
      }

      // Text → parse for sage: tags
      if (block.type === 'text') {
        const parsed = parseProtocolTags(block.text);
        if (parsed.decisions.length > 0 || parsed.refs.length > 0 || parsed.testSummaries.length > 0) {
          cards.push(...parsed.decisions.map(d => ({ type: 'decision', data: d })));
          cards.push(...parsed.testSummaries.map(t => ({ type: 'test-summary', data: t })));
          enriched._sage.refs = parsed.refs;
          enriched._sage.cleanText = parsed.cleanText;
        }
      }
    }

    if (artifacts.length > 0) enriched._sage.artifacts = artifacts;
    if (cards.length > 0) enriched._sage.cards = cards;
  }

  return enriched;
}

/**
 * Capture a tool_use content block as an artifact.
 */
function captureToolUse(block, projectPath, sessionId) {
  const artifactDir = join(projectPath, '.sage', 'artifacts', sessionId);
  if (!existsSync(artifactDir)) {
    mkdirSync(artifactDir, { recursive: true });
  }

  // Count existing artifacts to generate sequential ID
  const existing = existsSync(artifactDir) ? readdirSync(artifactDir).length : 0;
  const artifactId = `a-${String(existing + 1).padStart(3, '0')}`;

  const artifact = {
    id: artifactId,
    toolUseId: block.id,
    timestamp: new Date().toISOString(),
    tool: block.name,
    input: block.input,
    result: null, // filled in when tool_result arrives
    classification: null,
    visible: false,
    card: null,
  };

  // Run classification rules
  const classification = classify(artifact);
  artifact.classification = classification.classify || null;
  artifact.visible = classification.visible || false;
  artifact.card = classification.card || null;

  // Save artifact
  const artifactPath = join(artifactDir, `${artifactId}.json`);
  writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));

  return artifact;
}

/**
 * Update an existing artifact with its tool result.
 */
function updateArtifactResult(block, projectPath, sessionId) {
  const artifactDir = join(projectPath, '.sage', 'artifacts', sessionId);
  if (!existsSync(artifactDir)) return;

  // Find the artifact matching this tool_use_id
  const files = readdirSync(artifactDir).filter(f => f.endsWith('.json'));
  for (const file of files.reverse()) { // search newest first
    const artifactPath = join(artifactDir, file);
    try {
      const artifact = JSON.parse(readFileSync(artifactPath, 'utf-8'));
      if (artifact.toolUseId === block.tool_use_id) {
        artifact.result = block.content || block.output || null;
        writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
        return artifact;
      }
    } catch (e) { /* skip corrupted */ }
  }
}

/**
 * Run the rules engine on an artifact.
 */
function classify(artifact) {
  for (const rule of rules) {
    if (matchesRule(artifact, rule.match)) {
      return rule.action;
    }
  }
  return { classify: 'unknown', visible: false };
}

function matchesRule(artifact, match) {
  // Match tool name
  if (match.tool && artifact.tool !== match.tool) {
    return false;
  }

  // Match input pattern (glob-style against command string)
  if (match.inputPattern) {
    const inputStr = typeof artifact.input === 'string'
      ? artifact.input
      : JSON.stringify(artifact.input);
    const patterns = match.inputPattern.split('|');
    if (!patterns.some(p => inputStr.includes(p))) {
      return false;
    }
  }

  return true;
}

/**
 * Parse sage: protocol XML tags from assistant text.
 */
export function parseProtocolTags(text) {
  const decisions = [];
  const refs = [];
  const testSummaries = [];
  let cleanText = text;

  // Parse <sage:decision> blocks
  const decisionRegex = /<sage:decision>([\s\S]*?)<\/sage:decision>/g;
  let match;
  while ((match = decisionRegex.exec(text)) !== null) {
    const decisionXml = match[1];
    const decision = parseDecision(decisionXml);
    if (decision) decisions.push(decision);
    cleanText = cleanText.replace(match[0], '');
  }

  // Parse <sage:ref> tags
  const refRegex = /<sage:ref\s+file="([^"]+)"\s+lines="([^"]+)"\s*\/>/g;
  while ((match = refRegex.exec(text)) !== null) {
    refs.push({
      file: match[1],
      lines: match[2],
      originalText: match[0],
    });
    cleanText = cleanText.replace(match[0], `[evidence: ${match[1]}:${match[2]}]`);
  }

  // Parse <sage:test-summary> blocks
  const testRegex = /<sage:test-summary\s+tag="([^"]+)">([\s\S]*?)<\/sage:test-summary>/g;
  while ((match = testRegex.exec(text)) !== null) {
    testSummaries.push({
      tag: match[1],
      content: match[2].trim(),
    });
    cleanText = cleanText.replace(match[0], '');
  }

  return { decisions, refs, testSummaries, cleanText: cleanText.trim() };
}

function parseDecision(xml) {
  const contextMatch = /<context>([\s\S]*?)<\/context>/g.exec(xml);
  const context = contextMatch ? contextMatch[1].trim() : '';

  const options = [];
  const optionRegex = /<option\s+key="([^"]+)"\s+label="([^"]+)">([\s\S]*?)<\/option>/g;
  let optMatch;
  while ((optMatch = optionRegex.exec(xml)) !== null) {
    const optionBody = optMatch[3];
    const optionRefs = [];

    // Extract refs within the option
    const refRegex = /<ref\s+file="([^"]+)"\s+lines="([^"]+)"\s*\/>/g;
    let refMatch;
    while ((refMatch = refRegex.exec(optionBody)) !== null) {
      optionRefs.push({ file: refMatch[1], lines: refMatch[2] });
    }

    // Clean description (remove ref tags — may span multiple lines)
    const description = optionBody.replace(/<ref[\s\S]*?\/>/g, '').trim();

    options.push({
      key: optMatch[1],
      label: optMatch[2],
      description,
      refs: optionRefs,
    });
  }

  return { context, options };
}

/**
 * Load all artifacts for a session.
 */
export function loadArtifacts(projectPath, sessionId) {
  const artifactDir = join(projectPath, '.sage', 'artifacts', sessionId);
  if (!existsSync(artifactDir)) return [];

  return readdirSync(artifactDir)
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => {
      try {
        return JSON.parse(readFileSync(join(artifactDir, f), 'utf-8'));
      } catch (e) {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * Get a specific artifact's content (for evidence display).
 */
export function getArtifact(projectPath, sessionId, artifactId) {
  const artifactDir = join(projectPath, '.sage', 'artifacts', sessionId);
  const artifactPath = join(artifactDir, `${artifactId}.json`);
  if (!existsSync(artifactPath)) return null;
  try {
    return JSON.parse(readFileSync(artifactPath, 'utf-8'));
  } catch (e) {
    return null;
  }
}
