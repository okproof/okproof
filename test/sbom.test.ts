import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('make-sbom writes an SPDX document that lists only okproof (no runtime dependencies)', (t) => {
  const probe = spawnSync('npm', ['sbom', '--help'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (probe.status !== 0) { t.diagnostic('npm sbom is not available'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'okproof-sbom-'));
  try {
    const out = join(dir, 'sbom.json');
    const r = spawnSync(process.execPath, [join(root, 'scripts', 'make-sbom.mjs'), '--check', '--out', out], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const doc = JSON.parse(readFileSync(out, 'utf8'));
    assert.match(doc.spdxVersion, /^SPDX-/);
    assert.deepEqual(doc.packages.map((p: { name: string }) => p.name), ['okproof']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
