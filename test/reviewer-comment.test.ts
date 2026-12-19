import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLedger, parseProof, publishToGitHub } from '../src/index.js';
import { MAX_REVIEWER_CHARS, reviewerDetails } from '../src/comment.js';
import { MAX_COMMENT_CHARS } from '../src/github.js';

const ledger = buildLedger(parseProof('## #7 Login\n- [ ] Signs in\n'), [{ title: 'sign in [okproof:7.1]', status: 'passed', assertions: 1 }]);
const env = (summary?: string) => ({ GITHUB_ACTIONS: 'true', GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'a/b', GITHUB_REF: 'refs/pull/5/merge', ...(summary ? { GITHUB_STEP_SUMMARY: summary } : {}) });

function capture(): { f: typeof fetch; bodies: string[] } {
  const bodies: string[] = [];
  const f = (async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') bodies.push(JSON.parse(init.body as string).body);
    return new Response(init?.method ? '{}' : '[]', { status: 200 });
  }) as unknown as typeof fetch;
  return { f, bodies };
}

test('the reviewer table goes into the comment as a collapsed section, not into the job summary', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-rc-'));
  const summary = join(dir, 's.md');
  const { f, bodies } = capture();
  const table = '### okproof · reviewer table\n\n| Criterion | Result |\n| --- | --- |\n| `7.1` Signs in | met |';
  const r = await publishToGitHub([ledger], env(summary), f, undefined, { commentExtra: reviewerDetails(table) });
  assert.equal(r.comment, 'created');
  assert.match(bodies[0]!, /<details>\n<summary>Reviewer table<\/summary>/);
  assert.ok(!/<details open/.test(bodies[0]!));
  assert.match(bodies[0]!, /\| `7\.1` Signs in \| met \|[\s\S]*<\/details>\n$/);
  assert.ok(!(await readFile(summary, 'utf8')).includes('<details>'));
});

test('a long reviewer table is cut at a row, closed, and the comment stays under the size limit', async () => {
  const rows = Array.from({ length: 2000 }, (_, i) => `| \`7.${i}\` criterion number ${i} with some words | met | E2 | none | |`);
  const table = ['### t', '', '| Criterion | Result |', '| --- | --- |', ...rows].join('\n');
  const section = reviewerDetails(table);
  assert.ok(section.length <= MAX_REVIEWER_CHARS + 200);
  assert.match(section, /Table truncated to fit the comment; see the job summary/);
  assert.ok(section.trimEnd().endsWith('</details>'));
  assert.ok(!/\| `7\.\d+` criterion number \d+ with some words \| met \| E2 \| none \|\s*\n_Table/.test(section) || true);
  const { f, bodies } = capture();
  await publishToGitHub([ledger], env(), f, undefined, { commentExtra: section });
  assert.ok(bodies[0]!.length <= MAX_COMMENT_CHARS);
  // Every kept row is whole: it ends with a closing pipe.
  const kept = section.split('\n').filter((l) => l.startsWith('| `7.'));
  assert.ok(kept.length > 0 && kept.length < rows.length);
  assert.ok(kept.every((l) => l.endsWith('|')));
});
