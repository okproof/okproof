import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildLedger, LEDGER_SCHEMA_VERSION, parseLedgerText, parseProof, VERDICTS } from '../src/index.js';
import { checkBuild } from '../src/build-identity.js';
import { cleanEnv } from './helpers/clean-env.js';

const fixtures = new URL('../../docs/spec/fixtures/v1/', import.meta.url);
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));

interface FixtureCase {
  file: string;
  valid: boolean;
  description: string;
}

test('portable ledger fixture expectations agree with the public reader', async (t) => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', fixtures), 'utf8')) as {
    ledgerSchemaVersion: number;
    cases: FixtureCase[];
  };
  assert.equal(manifest.ledgerSchemaVersion, LEDGER_SCHEMA_VERSION);
  const actualFiles = (await readdir(fixtures)).filter((file) => file.endsWith('.json') && file !== 'manifest.json');
  assert.deepEqual(manifest.cases.map(({ file }) => file).sort(), actualFiles.sort());

  const verdicts = new Set<string>();
  const levels = new Set<number>();
  const provenFlags = new Set<boolean>();
  for (const { file, valid, description } of manifest.cases) {
    await t.test(`${file}: ${description}`, async () => {
      assert.equal(typeof valid, 'boolean');
      const record = await readFile(new URL(file, fixtures), 'utf8');
      const result = parseLedgerText(record);
      if (valid) {
        assert.ok(result.ok, !result.ok ? result.problems.join('; ') : undefined);
        provenFlags.add(result.ledger.proven);
        for (const entry of result.ledger.entries) {
          verdicts.add(entry.verdict);
          if (entry.level !== undefined) levels.add(entry.level);
        }
      } else {
        assert.equal(result.ok, false);
        if (!result.ok) assert.equal(result.invalidJson, false, 'rejection must be for record conformance, not JSON syntax');
      }
    });
  }
  assert.deepEqual([...verdicts].sort(), [...VERDICTS].sort());
  assert.deepEqual([...levels].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual([...provenFlags].sort(), [false, true]);
});

test('report renders a valid unproven record and refuses an inconsistent record', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'okproof-conformance-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const output = join(root, 'report.html');
  const report = (file: string) =>
    spawnSync(process.execPath, [cli, 'report', '--out', output, fileURLToPath(new URL(file, fixtures))], {
      env: cleanEnv(),
      encoding: 'utf8',
    });

  const accepted = report('valid-mixed-verdicts.json');
  assert.ifError(accepted.error);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(await readFile(output, 'utf8'), /Sample playlist update/);

  const rejected = report('invalid-proven-true.json');
  assert.ifError(rejected.error);
  assert.equal(rejected.status, 2, rejected.stderr);
  assert.match(rejected.stderr, /not a valid okproof ledger/);
});

test('the wrong-build fixture matches the ledger producer', async () => {
  const raw = await readFile(new URL('valid-wrong-build.json', fixtures), 'utf8');
  const fixture = parseLedgerText(raw);
  assert.ok(fixture.ok);
  const build = checkBuild({ commits: ['2'.repeat(40)] }, { commit: '1'.repeat(40), source: 'results' });
  assert.ok(build && !build.ok);
  const ledger = buildLedger(
    parseProof('## #44 Sample mismatched build\n- [ ] {#preview E2} Show a preview after selecting a track\n'),
    [{ title: 'Playlist behavior [okproof:44.preview]', status: 'passed', assertions: 1 }],
    { run: { build } },
  );
  // Compare the recorded evidence and verdict, not optional explanatory gaps.
  const { gaps: _gaps, ...entry } = ledger.entries[0]!;
  assert.deepEqual(fixture.ledger, { ...ledger, entries: [entry] });
});
