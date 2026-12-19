import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE_SOURCES, githubSource, issueFromExport, jsonExportSource, markdownFileSource, markdownTitle } from '../src/issue-sources.js';

test('the github source goes through fetchIssue with a fake server', async () => {
  let seen = '';
  const fetchImpl = (async (url: string) => {
    seen = url;
    return new Response(JSON.stringify({ title: 'T', body: '- [ ] a', updated_at: '2026-01-01T00:00:00Z' }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await githubSource({ repo: 'o/r', apiUrl: 'https://api.example.test', fetchImpl }).read('5');
  assert.equal(seen, 'https://api.example.test/repos/o/r/issues/5');
  assert.deepEqual(r, { title: 'T', body: '- [ ] a', updatedAt: '2026-01-01T00:00:00Z' });
  await assert.rejects(githubSource({ repo: 'o/r' }).read('x'), /positive number/);
});

test('markdown file source: title is the first heading, body is the file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-src-'));
  const f = join(dir, 'spec.md');
  await writeFile(f, '# Login\n\n## Acceptance criteria\n- [ ] it works\n');
  const r = await markdownFileSource().read(f);
  assert.equal(r.title, 'Login');
  assert.match(r.body, /it works/);
  assert.equal(markdownTitle('no heading'), undefined);
});

test('Jira, Linear, GitLab and generic exports', () => {
  assert.deepEqual(issueFromExport({ fields: { summary: 'J', description: '- [ ] x' } }), { title: 'J', body: '- [ ] x' });
  assert.equal(issueFromExport({ title: 'L', description: 'd', updatedAt: 'u' }).updatedAt, 'u');
  assert.equal(issueFromExport({ title: 'G', description: 'g', iid: 3 }).body, 'g');
  assert.equal(issueFromExport({ title: 'X', body: 'b' }).body, 'b');
  const adf = { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'works' }] }] }] }] };
  assert.match(issueFromExport({ fields: { summary: 'A', description: adf } }).body, /- \[ \] works/);
});

test('an export with several issues needs a key', async () => {
  const list = { issues: [{ key: 'P-1', fields: { summary: 'one' } }, { key: 'P-2', fields: { summary: 'two' } }] };
  assert.throws(() => issueFromExport(list), /name one/);
  assert.equal(issueFromExport(list, 'P-2').title, 'two');
  assert.throws(() => issueFromExport(list, 'P-9'), /No issue/);
  assert.throws(() => issueFromExport({ nothing: 1 }), /no title/);
  const dir = await mkdtemp(join(tmpdir(), 'okproof-src-'));
  const f = join(dir, 'e.json');
  await writeFile(f, JSON.stringify(list));
  assert.equal((await jsonExportSource().read(`${f}#P-1`)).title, 'one');
  await assert.rejects(jsonExportSource().read(join(dir, 'missing.json')), /Could not read/);
  assert.deepEqual(Object.keys(FILE_SOURCES).sort(), ['json-export', 'markdown']);
});

test('the file readers refuse an oversized file and a directory', async () => {
  const { MAX_SOURCE_BYTES } = await import('../src/issue-sources.js');
  const dir = await mkdtemp(join(tmpdir(), 'okproof-src-big-'));
  const big = join(dir, 'big.md');
  await writeFile(big, 'x'.repeat(MAX_SOURCE_BYTES + 1));
  await assert.rejects(markdownFileSource().read(big), /larger than/);
  await assert.rejects(jsonExportSource().read(big), /larger than/);
  await assert.rejects(markdownFileSource().read(dir), /not a regular file|EISDIR|EPERM|EACCES/);
});

test('the CLI sync command reads GitHub through the IssueSource interface', async () => {
  const { readFile } = await import('node:fs/promises');
  const { spawnSync } = await import('node:child_process');
  const cli = await readFile(new URL('../../src/cli.ts', import.meta.url), 'utf8').catch(() => readFile('src/cli.ts', 'utf8'));
  assert.doesNotMatch(cli, /\bfetchIssue\b/);
  assert.match(cli, /githubSource\(/);
  // Behaviour is unchanged: the same validation message for a non-https API URL, reached through the interface.
  const r = spawnSync(process.execPath, ['dist/src/cli.js', 'sync', '--issue', '5', '--repo', 'o/r'], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_API_URL: 'http://insecure.test', GITHUB_TOKEN: '' },
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /GITHUB_API_URL must be an https URL/);
});
