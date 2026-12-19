// okproof harden: turn a repro file whose bug is fixed (its replay passes) into a committed Playwright test tagged to
// the criterion, so the proof survives without the verifier. The generator is a pure function of the repro file: the
// same repro gives the same text, every string is emitted as a JSON literal, and nothing is read from the network
// or the clock. The command only writes a file for review; it never stages or commits it, and never overwrites one.
import { basename, dirname, join } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { safeWriteFile } from './safe-write.js';
import { MAX_PROOF_BYTES, readFileCapped } from './proof.js';
import { parseRepro } from './verify/schema.js';
import type { Action } from './verify/actions.js';
import type { ReproFile } from './verify/types.js';
import { hardenReproNodeTest } from './harden-node-test.js';
import { liveReplayRefusal, type ReplayDriver } from './harden-replay.js';

const lit = (v: unknown): string => JSON.stringify(v);

const locator = (a: { role: string; name: string; nth: number }): string => `page.getByRole(${lit(a.role)}, { name: ${lit(a.name)}, exact: true }).nth(${a.nth})`;

/** One action as a line of test code, or undefined when it has no deterministic Playwright equivalent. */
function line(a: Action): string | undefined {
  switch (a.type) {
    case 'goto': return `await page.goto(new URL(${lit(safePath(a.url))}, base).toString());`;
    case 'click': return `await ${locator(a)}.click();`;
    case 'dblclick': return `await ${locator(a)}.dblclick();`;
    case 'type': return `await ${locator(a)}.fill(${lit(a.text)});`;
    case 'press': return `await page.keyboard.press(${lit(a.key)});`;
    case 'setViewport': return `await page.setViewportSize({ width: ${a.width}, height: ${a.height} });`;
    case 'reload': return 'await page.reload();';
    case 'back': return 'await page.goBack();';
    case 'forward': return 'await page.goForward();';
    case 'offline': return `await page.context().setOffline(${a.on});`;
    case 'assertText': return `expect(await page.locator('body').innerText()).${a.present ? 'toContain' : 'not.toContain'}(${lit(a.text)});`;
    case 'assertUrl': return `expect(page.url()).toContain(${lit(a.includes)});`;
    default: return undefined; // assertNoProblems and assertCheck use the verifier's own detectors
  }
}

/** A recorded URL as path + query + hash, so the test follows OKPROOF_BASE_URL (the recorded origin is only a default). */
function safePath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search + u.hash;
  } catch {
    return url;
  }
}

export interface HardenResult {
  source: string;
  /** Assertions written as real expects. */
  assertions: number;
  /** Actions with no deterministic equivalent, left out with a comment. */
  skipped: string[];
}

/** The test source for a repro file. Throws when the result would assert nothing. */
export function hardenRepro(repro: ReproFile): HardenResult {
  const body: string[] = [];
  const skipped: string[] = [];
  let assertions = 0;
  for (const a of repro.actions) {
    const l = line(a);
    if (l === undefined) {
      skipped.push(a.type);
      body.push(`  // not hardened: ${a.type} uses the verifier's detectors`);
      continue;
    }
    if (a.type === 'assertText' || a.type === 'assertUrl') assertions++;
    body.push('  ' + l);
  }
  if (assertions === 0) throw new Error(`${repro.criterionId}: the repro has no text or URL assertion that can be written as a test, so a hardened test would prove nothing.`);
  const shown = (repro.violations[0]?.title ?? 'regression').replace(/[[\]\r\n]+/g, ' ').slice(0, 120); // a model-written title must not carry a tag of its own
  const title = `${shown} (hardened from a verifier repro) [okproof:${repro.criterionId}]`;
  const source = [
    '// Written by `okproof harden` from a verifier repro whose bug has been fixed. Review it like any other test.',
    "import { test, expect } from '@playwright/test';",
    '',
    `const base = process.env.OKPROOF_BASE_URL ?? ${lit(repro.baseUrl)};`,
    '',
    `test(${lit(title)}, async ({ page }) => {`,
    ...body,
    '});',
    '',
  ].join('\n');
  return { source, assertions, skipped };
}

/** A replay result file (`okproof verify --replay-only --json`) says the repro no longer reproduces the bug. */
export function replayConfirmsFix(replaysText: string, reproFile: string, criterionId: string): string | undefined {
  let doc: { results?: { file?: string; criterionId?: string; reproduced?: boolean; aborted?: boolean; refused?: boolean }[] };
  try {
    doc = JSON.parse(replaysText);
  } catch {
    return 'the replay results are not valid JSON';
  }
  const r = doc.results?.find((x) => x.file === reproFile && x.criterionId === criterionId);
  if (!r) return `the replay results have no entry for ${reproFile}`;
  if (r.aborted || r.refused) return `the replay of ${reproFile} did not complete`;
  if (r.reproduced !== false) return `the replay of ${reproFile} still reproduces the bug`;
  return undefined;
}

const USAGE = 'Usage: okproof harden <repro.json> [--out <test file>] [--runner playwright|node-test] [--replays <replay-results.json> | --replay [--url <baseUrl>] [--chrome <path>]]';

export interface HardenDeps {
  /** Replaces the Chrome driver of `--replay`; tests pass a scripted one. */
  driver?: ReplayDriver;
}

export async function runHardenCommand(argv: string[], deps: HardenDeps = {}): Promise<number> {
  let file: string | undefined;
  let out: string | undefined;
  let replays: string | undefined;
  let runner: string = 'playwright';
  let live = false;
  let url: string | undefined;
  let chrome: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const eq = /^(--[a-z-]+)=(.*)$/s.exec(a);
    const [flag, inline] = eq ? [eq[1]!, eq[2]!] : [a, undefined];
    const value = (): string | undefined => inline ?? argv[++i];
    if (flag === '--out') out = value();
    else if (flag === '--replays') replays = value();
    else if (flag === '--runner') runner = value() ?? '';
    else if (flag === '--url') url = value();
    else if (flag === '--chrome') chrome = value();
    else if (flag === '--replay' && inline === undefined) live = true;
    else if (a.startsWith('--') || file !== undefined) {
      console.error(`Unexpected argument ${a}. ${USAGE}`);
      return 2;
    } else file = a;
  }
  if (!file) {
    console.error(USAGE);
    return 2;
  }
  if (runner !== 'playwright' && runner !== 'node-test') {
    console.error(`--runner takes playwright or node-test, got "${runner}". ${USAGE}`);
    return 2;
  }
  if (live && replays !== undefined) {
    console.error(`--replay and --replays are two ways to confirm the fix; use one. ${USAGE}`);
    return 2;
  }
  if (!live && (url !== undefined || chrome !== undefined)) {
    console.error(`--url and --chrome only apply to --replay. ${USAGE}`);
    return 2;
  }
  let result: HardenResult;
  let repro: ReproFile;
  try {
    const read = await readFileCapped(file, MAX_PROOF_BYTES);
    if ('skipped' in read) throw new Error(`${file} ${read.skipped}`);
    repro = parseRepro(read.text, file);
    if (replays !== undefined) {
      const why = replayConfirmsFix(await readFile(replays, 'utf8'), basename(file), repro.criterionId);
      if (why) throw new Error(`Not hardening: ${why}. Harden only a repro whose replay passes.`);
    }
    // Generate first so a repro that cannot be hardened is refused before a browser is started.
    result = runner === 'node-test' ? { ...hardenReproNodeTest(repro), skipped: [] } : hardenRepro(repro);
    if (live) {
      console.log(`Replaying ${basename(file)} against ${url ?? repro.baseUrl} ...`);
      const why = await liveReplayRefusal(repro, { url, chrome, driver: deps.driver, log: (l) => console.log(l) });
      if (why) throw new Error(`Not hardening: ${why}. Harden only a repro whose replay passes.`);
    }
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  const ext = runner === 'node-test' ? 'hardened.test.mjs' : 'hardened.spec.ts';
  const target = out ?? join('tests', 'okproof', `${repro.criterionId.replace(/[^\w.-]/g, '_')}.${ext}`);
  try {
    await mkdir(dirname(target), { recursive: true });
    await safeWriteFile(target, result.source, { exclusive: true });
  } catch (e) {
    console.error((e as NodeJS.ErrnoException).code === 'EEXIST' ? `${target} already exists; okproof harden never overwrites a test.` : (e as Error).message);
    return 2;
  }
  console.log(`Wrote ${target} (${result.assertions} assertion${result.assertions === 1 ? '' : 's'}${result.skipped.length ? `, ${result.skipped.length} verifier-only step${result.skipped.length === 1 ? '' : 's'} left out` : ''}).`);
  console.log('Review it and commit it yourself; okproof does not stage or commit it.');
  if (replays === undefined && !live) console.log('Note: neither --replay nor --replays was given, so it was not checked that the repro passes now.');
  return 0;
}
