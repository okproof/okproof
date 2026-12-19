// The plain node:test output of `okproof harden --runner node-test`. No browser and no dependency: the generated file
// fetches the page and checks the served HTML text and the final URL, so it runs with `node --test`.
import type { ReproFile } from './verify/types.js';

const lit = (v: unknown): string => JSON.stringify(v);

/** A recorded URL as path + query + hash, so the test follows OKPROOF_BASE_URL (the recorded origin is only a default). */
function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search + u.hash;
  } catch {
    return url;
  }
}

export interface NodeTestResult {
  source: string;
  assertions: number;
}

/**
 * The repro as a plain node:test file (ESM). With no browser it can only fetch pages and check the served HTML and the
 * final URL, so a repro with a click, a key press or any other browser step is refused rather than turned into a weaker
 * test than the repro describes. It must start with a goto and contain at least one text or URL assertion.
 */
export function hardenReproNodeTest(repro: ReproFile): NodeTestResult {
  const body: string[] = [];
  let assertions = 0;
  if (repro.actions[0]?.type !== 'goto') throw new Error(`${repro.criterionId}: the repro does not start with a goto, so the node-test runner has no page to read.`);
  for (const a of repro.actions) {
    switch (a.type) {
      case 'goto':
        body.push(`  res = await fetch(new URL(${lit(pathOf(a.url))}, base));`, '  text = await res.text();');
        break;
      case 'reload':
        body.push('  res = await fetch(res.url);', '  text = await res.text();');
        break;
      case 'assertText':
        assertions++;
        body.push(`  assert.ok(${a.present ? '' : '!'}text.includes(${lit(a.text)}), ${lit(`expected text ${a.text} to be ${a.present ? 'present' : 'absent'}`)});`);
        break;
      case 'assertUrl':
        assertions++;
        body.push(`  assert.ok(res.url.includes(${lit(a.includes)}), ${lit(`expected the URL to include ${a.includes}`)});`);
        break;
      default:
        throw new Error(`${repro.criterionId}: the node-test runner has no browser, so it cannot express "${a.type}". Use --runner playwright.`);
    }
  }
  if (assertions === 0) throw new Error(`${repro.criterionId}: the repro has no text or URL assertion that can be written as a test, so a hardened test would prove nothing.`);
  const shown = (repro.violations[0]?.title ?? 'regression').replace(/[[\]\r\n]+/g, ' ').slice(0, 120); // a model-written title must not carry a tag of its own
  const title = `${shown} (hardened from a verifier repro) [okproof:${repro.criterionId}]`;
  const source = [
    '// Written by `okproof harden --runner node-test` from a verifier repro whose bug has been fixed. Review it like any other test.',
    '// No browser: it fetches the page and checks the served HTML text and the final URL.',
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    '',
    `const base = process.env.OKPROOF_BASE_URL ?? ${lit(repro.baseUrl)};`,
    '',
    `test(${lit(title)}, async () => {`,
    '  let res;',
    "  let text = '';",
    ...body,
    '});',
    '',
  ].join('\n');
  return { source, assertions };
}
