// A local/CI build receipt, not attestation of compiler correctness or provenance.
// Record immediately after the successful clean build, then verify before the
// full suite and coverage. Detect same-name source or emitted-content changes.
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const receipt = join('dist', '.test-build-receipt.json');
// Validate and consume the same opened file; a separate path check cannot
// authorize a later path-based read. Reject linked or changing members.
const sameFile = (a, b) => a.isFile() && b.isFile() && a.nlink === 1n && b.nlink === 1n
  && a.dev === b.dev && a.ino === b.ino && a.size === b.size
  && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
function readRegular(path) {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const before = fstatSync(fd, {bigint: true});
    if (!sameFile(before, lstatSync(path, {bigint: true}))) throw Error('Non-regular or linked build file: ' + path);
    const bytes = readFileSync(fd);
    const after = fstatSync(fd, {bigint: true});
    if (BigInt(bytes.length) !== before.size || !sameFile(before, after)
        || !sameFile(after, lstatSync(path, {bigint: true}))) throw Error('Build file identity or content changed: ' + path);
    return bytes;
  } finally { closeSync(fd); }
}
const hash = path => createHash('sha256').update(readRegular(path)).digest('hex');
function snapshot() {
  const entries = [];
  function add(path) {
    entries.push([path.split('\\').join('/'), hash(path)]);
  }
  function walk(root, accept) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) walk(path, accept);
      else if (accept(path)) add(path);
    }
  }
  for (const path of ['package.json','package-lock.json','tsconfig.json']) add(path);
  for (const dir of ['src','test']) walk(dir, path => /\.(?:ts|tsx|mts|cts)$/.test(path));
  for (const dir of ['dist/src','dist/test']) walk(dir, () => true);
  return { schemaVersion: 1, entries: entries.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0) };
}
export function recordBuildReceipt() {
  writeFileSync(receipt, JSON.stringify(snapshot())+'\n');
}
export function verifyBuildReceipt() {
  const before = JSON.parse(readRegular(receipt).toString('utf8'));
  const after = snapshot();
  if (JSON.stringify(before)!==JSON.stringify(after)) {
    throw Error('Build receipt mismatch: source/configuration or compiled output changed since the clean build.');
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv[2] === 'record') recordBuildReceipt();
    else if (process.argv[2] === 'verify') verifyBuildReceipt();
    else throw Error('Expected record or verify.');
    console.log('Test build receipt '+process.argv[2]+' succeeded.');
  } catch (error) { console.error('Test build receipt: '+error.message); process.exitCode=1; }
}
