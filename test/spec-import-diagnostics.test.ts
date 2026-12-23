import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseProof } from '../src/proof.js';
import { cleanEnv } from './helpers/clean-env.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const cases = [
  {
    format: 'ears',
    bare: ['### Requirement 1', '#### Acceptance Criteria', '- WHEN saving THEN the system SHALL retain the record', '- The note above gives context.'],
    extra: ['### Requirement 2', '- WHEN viewing THEN the system MUST show the record', '### Requirement 3'],
    id: 'r1-1', skipped: 0, unrecognized: 2,
    details: [/line 6: unrecognized: .*SHALL/, /line 7: unrecognized: .*no supported acceptance criteria/],
  },
  {
    format: 'openspec',
    bare: ['### Requirement: Retention', 'The system SHALL retain records.', '#### Scenario: Save', '- **WHEN** a record is saved', '- **THEN** the record is retained'],
    extra: ['### Requirement: Search', 'The system SHALL find records.', '## REMOVED Requirements', '### Requirement: Legacy', '#### Scenario: Old search'],
    id: 'retention-save', skipped: 1, unrecognized: 1,
    details: [/line 6: unrecognized: .*no named scenarios/, /line 8: skipped: .*REMOVED/],
  },
  {
    format: 'speckit',
    bare: ['## Requirements', '- **FR-001**: System MUST retain the record'],
    extra: ['1. **Given** a record, **When** it is saved', '- **FR-002**:', '- **SC-001**: At least 90% completion', '## Out of Scope', '- The system MUST not import this'],
    id: 'fr-001', skipped: 2, unrecognized: 2,
    details: [/line 3: unrecognized: .*Given.*When.*Then/, /line 4: unrecognized: .*FR-/, /line 5: skipped: .*success criterion/, /line 6: skipped: .*section/],
  },
  {
    format: 'spec',
    bare: ['## Requirements', '- [KEEP-1] The system MUST retain the record'],
    extra: ['The system SHALL also keep a backup.', '<!-- This MUST be ignored -->', '~~~', 'A fenced example SHALL be ignored.', '~~~'],
    id: 'keep-1', skipped: 0, unrecognized: 1,
    details: [/line 3: unrecognized: .*list item/],
  },
];

for (const c of cases) {
  test(`sync --from ${c.format} reports omitted candidates and retains stable IDs [okproof:107.spec-omissions] [okproof:107.stable-import]`, async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'okproof-spec-import-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    await writeFile(join(cwd, 'spec.md'), [...c.bare, ...c.extra].join('\r\n') + '\r\n');
    const run = (...flags: string[]) => spawnSync(process.execPath, [cli, 'sync', '--issue', '7', '--from', c.format, '--body-file', 'spec.md', '--title', 'Fixture', ...flags], {
      cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }),
    });
    const normal = run();
    assert.equal(normal.status, 0, normal.stderr);
    assert.match(normal.stderr, new RegExp(`Import summary: 1 imported, ${c.skipped} skipped, ${c.unrecognized} unrecognized`));
    for (const reason of c.details) assert.match(normal.stderr, reason);
    assert.doesNotMatch(normal.stdout, /Import summary/);
    const file = join(cwd, '.okproof', '7.md');
    const before = await readFile(file, 'utf8');
    assert.deepEqual(parseProof(before).criteria.map(({ stableId }) => stableId), [c.id]);
    assert.equal(run('--check').status, 0);
    // A supported edit would change the proof if strict sync were allowed to proceed.
    await writeFile(join(cwd, 'spec.md'), [...c.bare, ...c.extra].join('\n').replace('record', 'entry') + '\n');
    const strict = run('--strict-import');
    assert.equal(strict.status, 2, strict.stdout);
    assert.match(strict.stderr, /--strict-import: refusing/);
    assert.equal(await readFile(file, 'utf8'), before);
    assert.equal(run('--strict-import', '--check').status, 2);
  });
}

test('strict import fails without a proof write, but permits explicitly skipped sections [okproof:107.strict-import]', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-strict-import-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const input = join(cwd, 'spec.md');
  const base = ['sync', '--issue', '7', '--body-file', 'spec.md', '--strict-import'];
  const run = (...flags: string[]) => spawnSync(process.execPath, [cli, ...base, ...flags], { cwd, encoding: 'utf8', env: cleanEnv({}) });
  await writeFile(input, '- [GOOD-1] The system SHALL retain records.\nThis MUST be in a list: PRIVATE-OMISSION-42.\n');
  const refused = run('--from', 'spec');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /Import summary: 1 imported, 0 skipped, 1 unrecognized/);
  assert.match(refused.stderr, /--strict-import: refusing/);
  assert.doesNotMatch(refused.stderr + refused.stdout, /PRIVATE-OMISSION-42/);
  const proofFile = join(cwd, '.okproof', '7.md');
  await assert.rejects(readFile(proofFile, 'utf8'), { code: 'ENOENT' });
  assert.match(run().stderr, /--strict-import requires --from/);

  await writeFile(input, '### Requirement: Retention\n#### Scenario: Save\n- **THEN** the record is retained\n## RENAMED Requirements\n### Requirement: Legacy\n');
  const accepted = run('--from', 'openspec');
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stderr, /1 imported, 1 skipped, 0 unrecognized/);
  assert.deepEqual(parseProof(await readFile(proofFile, 'utf8')).criteria.map(({ stableId }) => stableId), ['retention-save']);
});

test('strict OpenSpec import preserves accepted same-level named scenarios [okproof:107.strict-import]', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'okproof-openspec-headings-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const input = join(cwd, 'spec.md');
  const proofFile = join(cwd, '.okproof', '7.md');
  const spec = [
    '## ADDED Requirements',
    '### Requirement: Retention',
    'The system SHALL keep records.',
    '### Scenario: Save',
    '- **WHEN** a member saves a record',
    '- **THEN** the record is retained',
    '#### Scenario: Restore',
    '- **THEN** a member can restore the record',
    '',
  ].join('\n');
  await writeFile(input, spec);
  const run = (...flags: string[]) => spawnSync(process.execPath, [
    cli, 'sync', '--issue', '7', '--from', 'openspec', '--body-file', 'spec.md', '--title', 'Retention', ...flags,
  ], { cwd, encoding: 'utf8', env: cleanEnv({ OKPROOF_NO_COMMENT: '1' }) });

  const permissive = run();
  assert.equal(permissive.status, 0, permissive.stderr);
  const original = await readFile(proofFile, 'utf8');
  assert.deepEqual(parseProof(original).criteria.map(({ stableId }) => stableId), ['retention-save', 'retention-restore']);
  const strict = run('--strict-import', '--check');
  assert.equal(strict.status, 0, strict.stderr);
  assert.match(strict.stderr, /Import summary: 2 imported, 0 skipped, 0 unrecognized/);
  assert.equal(await readFile(proofFile, 'utf8'), original);

  // The following requirement really does have no scenarios. Its error must not be hidden
  // by the earlier accepted heading, and strict mode must not write the supported edit.
  await writeFile(input, spec.replace('member can restore', 'member can reload') + '### Requirement: Search\nThe system SHALL find records.\n');
  const refused = run('--strict-import');
  assert.equal(refused.status, 2, refused.stdout);
  assert.match(refused.stderr, /Import summary: 2 imported, 0 skipped, 1 unrecognized/);
  assert.match(refused.stderr, /line 9: unrecognized: .*no named scenarios/);
  assert.equal(await readFile(proofFile, 'utf8'), original);
});
