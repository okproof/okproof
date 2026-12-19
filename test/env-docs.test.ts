import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Names that only look like variables: heredoc delimiters, prefixes, build placeholders, test-runner plumbing.
const IGNORE = new Set(['OKPROOF_VALIDATE', 'OKPROOF_ANTHROPIC', 'OKPROOF_FAILED_FILES', 'OKPROOF_RELEASE_COMMIT__', 'OKPROOF_VERSION__']);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|mjs|js|yml)$/.test(name)) out.push(p);
  }
  return out;
}

test('every OKPROOF_* variable the code reads is in docs/environment.md', () => {
  const doc = readFileSync('docs/environment.md', 'utf8');
  const sources = [...files('src'), ...files('skills'), 'action.yml', ...readdirSync('scripts').filter((f) => f.startsWith('action-')).map((f) => join('scripts', f))];
  const missing = new Set<string>();
  for (const f of sources) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\bOKPROOF_[A-Z][A-Z_]*[A-Z]\b/g)) {
      if (!IGNORE.has(m[0]) && !doc.includes('`' + m[0] + '`')) missing.add(`${m[0]} (${f})`);
    }
  }
  assert.deepEqual([...missing], [], 'add these to docs/environment.md');
});
