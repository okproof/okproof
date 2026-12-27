import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const readme = readFileSync('README.md', 'utf8');
// Fenced command and configuration snippets are examples, not document links.
const prose = readme.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
const destinations = [
  ...Array.from(prose.matchAll(/\]\(([^\s)]+)\)/g), (match) => match[1]!),
  ...Array.from(prose.matchAll(/\b(?:href|src|srcset)="([^"]+)"/g), (match) => match[1]!),
];

function pinnedSource(destination: string): { ref: string; source: string } | undefined {
  const url = new URL(destination);
  let pin: RegExpExecArray | null = null;
  if (url.hostname === 'raw.githubusercontent.com') {
    pin = /^\/okproof\/okproof\/(v\d+\.\d+\.\d+|[0-9a-f]{40})\/(.+)$/.exec(url.pathname);
    assert.ok(pin, `media must use a pinned project source: ${destination}`);
  } else if (url.hostname === 'github.com' && /^\/okproof\/okproof\/(?:blob|tree)\//.test(url.pathname)) {
    pin = /^\/okproof\/okproof\/(?:blob|tree)\/(v\d+\.\d+\.\d+|[0-9a-f]{40})\/(.+)$/.exec(url.pathname);
    assert.ok(pin, `document must use a pinned project source: ${destination}`);
  }
  return pin ? {ref:pin[1]!,source:pin[2]!} : undefined;
}
function verifyPinnedPath(cwd: string, pin: {ref:string;source:string}) {
  const result = spawnSync('git',['cat-file','-e',`${pin.ref}:${pin.source}`],{cwd,encoding:'utf8'});
  assert.equal(result.status,0,`missing project path at pinned ref: ${pin.ref}:${pin.source}`);
}

test('package README media and document links survive outside the repository checkout', () => {
  // npm packs README but not the docs/ or examples/ trees. A renderer must not
  // depend on a relative-path rewrite, whether it renders npm or an extracted archive.
  assert.ok(destinations.length >= 20, 'expected the README navigation and media');
  for (const destination of destinations) {
    if (destination.startsWith('#')) continue;
    assert.ok(destination.startsWith('https://'), `not portable: ${destination}`);
    const pin = pinnedSource(destination);
    if (pin) {
      assert.ok(existsSync(pin.source), `missing project path for ${destination}`);
      // A shallow PR checkout can lack historical objects. The full-history
      // release verification requires each path at its actual immutable ref.
      if (process.env.OKPROOF_TEST_VERIFY_README_PINS === '1') verifyPinnedPath(process.cwd(),pin);
    }
  }
  assert.doesNotMatch(prose, /<script\b|<style\b|<iframe\b|\bonclick=/i);
});

test('README installation and navigation prioritize the published package, not the candidate', () => {
  const published = readFileSync('site/published-version.txt', 'utf8').trim();
  const install = readme.match(/^npm i -D okproof@(\d+\.\d+\.\d+)$/m)?.[1];
  const mcp = readme.match(/"args": \["-y", "okproof@(\d+\.\d+\.\d+)", "mcp"\]/)?.[1];
  assert.equal(install, published);
  assert.equal(mcp, published);
  assert.ok(readme.includes(`[Stable release ${published}]`));
  // Version-tagged project links advance together only after a verified publish.
  const stableRefs = destinations.flatMap(destination => {
    const match = destination.match(/^https:\/\/(?:raw\.githubusercontent\.com\/okproof\/okproof\/|github\.com\/okproof\/okproof\/(?:blob|tree|releases\/tag)\/)v(\d+\.\d+\.\d+)(?:\/|$)/);
    return match ? [match[1]!] : [];
  });
  assert.ok(stableRefs.length > 0, 'README should contain version-pinned links');
  assert.ok(stableRefs.every(ref => ref === published), 'reviewed stable README links must match the published marker');
  const quickStart=readme.indexOf('## Quick start'), enterprise=readme.indexOf('## Enterprise rollout');
  assert.ok(quickStart >= 0 && enterprise >= 0 && quickStart < enterprise);
});


test('pinned document links reject mutable tree refs and later-only paths', t => {
  assert.throws(()=>pinnedSource('https://github.com/okproof/okproof/tree/main/docs'),/pinned project source/);
  assert.throws(()=>pinnedSource('https://github.com/okproof/okproof/blob/main/docs/README.md'),/pinned project source/);
  const dir=mkdtempSync(join(tmpdir(),'okproof-readme-pins-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const git=(...args:string[])=>{const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);};
  git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  writeFileSync(join(dir,'original.md'),'original');git('add','.');git('commit','-qm','first');git('tag','v0.1.0');
  writeFileSync(join(dir,'later.md'),'later');git('add','.');git('commit','-qm','second');
  verifyPinnedPath(dir,pinnedSource('https://github.com/okproof/okproof/blob/v0.1.0/original.md')!);
  assert.throws(()=>verifyPinnedPath(dir,pinnedSource('https://github.com/okproof/okproof/blob/v0.1.0/later.md')!),/missing project path at pinned ref/);
});
