import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseExpiry, quarantineLines, readQuarantine } from '../src/quarantine.js';

test('quarantine accepts real calendar days at UTC end-of-day and honors explicit offsets', () => {
  assert.equal(parseExpiry('2000-02-29'), Date.UTC(2000, 1, 29, 23, 59, 59, 999));
  assert.equal(parseExpiry('2028-02-29T23:59:59.123Z'), Date.UTC(2028, 1, 29, 23, 59, 59, 123));
  assert.equal(parseExpiry('2028-02-29T00:05+05:30'), Date.UTC(2028, 1, 28, 18, 35));
  assert.equal(parseExpiry('2028-02-29t23:59-0530'), Date.UTC(2028, 2, 1, 5, 29));
  assert.equal(parseExpiry('2028-02-29T24:00z'), Date.UTC(2028, 2, 1));
});

test('quarantine rejects dates that roll to another calendar day and invalid time fields', () => {
  for (const value of [
    '1900-02-29', '2027-02-29T12:00:00Z', '2028-04-31T12:00+05:30', '2028-13-01',
    '2028-01-00', '2028-02-29T23:60Z', '2028-02-29T24:01Z', '2028-02-29T12:00+24:00',
  ]) {
    assert.equal(parseExpiry(value), undefined, value);
  }
});

test('quarantine interprets dated and zoned expiry consistently across runner time zones', () => {
  const script = `
    import { parseExpiry } from ${JSON.stringify(new URL('../src/quarantine.js', import.meta.url).href)};
    const parse = (str) => parseExpiry(str) ?? null;
    process.stdout.write(JSON.stringify({
      offset: new Date('2028-02-29T00:00Z').getTimezoneOffset(),
      expires: [
        parse('2028-02-29'),
        parse('2028-02-29T12:00:00'),
        parse('2028-02-29T00:05+05:30'),
      ],
    }));
  `;
  const results = ['America/Los_Angeles', 'Pacific/Kiritimati'].map((TZ) => {
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, TZ },
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout) as { offset: number; expires: (number | null)[] };
  });
  assert.notEqual(results[0]!.offset, results[1]!.offset, 'the child processes must use different time zones');
  const expected = [Date.UTC(2028, 1, 29, 23, 59, 59, 999), null, Date.UTC(2028, 1, 28, 18, 35)];
  for (const { expires } of results) assert.deepEqual(expires, expected);
});

test('quarantine diagnoses invalid expiry and retains the inclusive UTC boundary', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'okproof-quarantine-expiry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'quarantine.json'), JSON.stringify([
    { test: 'leap-day test', owner: 'team', expires: '2028-02-29' },
    { test: 'invalid expiry test', owner: 'team', expires: '2028-02-30' },
  ]));
  const end = await readQuarantine(dir, new Date('2028-02-29T23:59:59.999Z'));
  assert.deepEqual(end.active.map(({ test }) => test), ['leap-day test']);
  assert.deepEqual(end.expired.map(({ test }) => test), ['invalid expiry test']);
  const text = quarantineLines(end, []).join('\n');
  assert.match(text, /quarantine\.json.*invalid expiry test/);
  assert.match(text, /YYYY-MM-DD.*explicit time zone/);
  const after = await readQuarantine(dir, new Date('2028-03-01T00:00:00.000Z'));
  assert.equal(after.active.length, 0);
  assert.match(quarantineLines(after, []).join('\n'), /entry expired, ignored.*leap-day test/);
});
