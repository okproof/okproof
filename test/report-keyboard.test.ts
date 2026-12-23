import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { Browser, findChrome } from '../src/driver/index.js';
import { buildLedger } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const skip = !findChrome() ? 'no Chrome found' : typeof globalThis.WebSocket !== 'function' ? 'needs Node 22' : false;

test('report and proof page support keyboard jumps to headings and their data tables [okproof:138.3]', { skip, timeout: 60000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-report-keyboard-'));
  try {
    const proof = parseProof('## #7 Demo\n- [ ] First\n');
    const ledger = join(dir, 'ledger-7.json');
    await writeFile(ledger, JSON.stringify(buildLedger(proof, [{ title: 'demo [okproof:7.1]', status: 'passed', assertions: 1 }])));
    const browser = await Browser.launch();
    try {
      const page = await browser.newPage();
      const active = () => page.evaluate<{ tag: string; id: string; href: string | null; label: string | null }>(
        '({tag:document.activeElement.tagName,id:document.activeElement.id,href:document.activeElement.getAttribute("href"),label:document.activeElement.getAttribute("aria-label")})',
      );
      for (const [command, fragment, caption] of [
        ['report', '#criteria-1', 'Criteria for issue #7'],
        ['page', '#issue-1', 'Criterion history for issue #7'],
      ] as const) {
        const output = join(dir, command + '.html');
        execFileSync(process.execPath, [cli, command, '--out', output, ledger]);
        await page.goto(pathToFileURL(output).href);
        await page.press('Tab');
        if (command === 'report') await page.press('Tab'); // summary is the first jump
        assert.equal((await active()).href, fragment);
        assert.equal(await page.evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
        await page.press('Enter');
        assert.equal((await active()).id, fragment.slice(1));
        assert.equal((await active()).tag, command === 'report' ? 'H3' : 'H2');
        await page.press('Tab');
        assert.equal((await active()).label, caption);
        assert.equal(await page.evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
      }
    } finally {
      await browser.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
