// A local/CI build receipt, not attestation of compiler correctness or provenance.
// Record immediately after the successful clean build, then verify before the
// full suite and coverage. Detect same-name source or emitted-content changes.
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const receipt = join('dist', '.test-build-receipt.json');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
function snapshot() {
  const entries = [];
  function add(path) {
    if (!lstatSync(path).isFile()) throw Error('Non-regular build input or output: ' + path);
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
  if (!lstatSync(receipt).isFile()) throw Error('Build receipt is not a regular file.');
  const before = JSON.parse(readFileSync(receipt,'utf8'));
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
