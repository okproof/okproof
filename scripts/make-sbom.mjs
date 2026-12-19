// Writes a software bill of materials (SPDX 2.3 JSON) for the published package.
//
//   node scripts/make-sbom.mjs [--out <file>] [--check]
//
// Uses `npm sbom` (built into npm 9.5 and later), so it adds no dependency. okproof has no runtime
// dependencies, so the SBOM of what users install lists one package; development dependencies are
// left out (--omit dev) because they are not shipped. The release workflow runs this after the
// tarball is packed and attaches the file to the release. --check validates the output and exits 1
// when it is not a plausible SPDX document, or when it lists a package other than okproof (which
// would mean a runtime dependency was added: see docs/sbom-and-licences.md).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const k = args.indexOf('--out');
const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
const out = resolve(k >= 0 && args[k + 1] ? args[k + 1] : `okproof-${pkg.version}.spdx.json`);

const r = spawnSync('npm', ['sbom', '--sbom-format', 'spdx', '--omit', 'dev', '--package-lock-only'], {
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 32 * 1024 * 1024,
});
if (r.status !== 0) {
  console.error(`npm sbom failed (status ${r.status}). It needs npm 9.5 or later.\n${r.stderr || ''}`);
  process.exit(1);
}
let doc;
try {
  doc = JSON.parse(r.stdout);
} catch {
  console.error('npm sbom did not write JSON.');
  process.exit(1);
}
if (typeof doc.spdxVersion !== 'string' || !doc.spdxVersion.startsWith('SPDX-') || !Array.isArray(doc.packages) || doc.packages.length === 0) {
  console.error('The output is not an SPDX document with packages.');
  process.exit(1);
}
if (args.includes('--check')) {
  const extra = doc.packages.filter((p) => p.name !== pkg.name);
  if (extra.length > 0) {
    console.error(`The SBOM lists packages besides ${pkg.name}: ${extra.map((p) => p.name).join(', ')}. okproof has no runtime dependencies; see docs/sbom-and-licences.md.`);
    process.exit(1);
  }
}
writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
console.log(`Wrote ${out} (${doc.spdxVersion}, ${doc.packages.length} package${doc.packages.length === 1 ? '' : 's'}).`);
