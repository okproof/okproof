import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, linkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
const repo = process.cwd();
const snapshot = { schemaVersion: 1, github: { start: '2026-12-12', end: '2026-12-25', clones: 10485, uniqueCloners: 849 }, npm: { start: '2026-12-19', end: '2026-12-25', downloads: 1101 } };
const run = (root: string, out: string) => {
  const result = spawnSync(process.execPath, [join(repo, 'scripts/build-site.mjs'), '--root', root, '--out', out], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return [readFileSync(join(out, 'index.html'), 'utf8'), readFileSync(join(out, 'readme.html'), 'utf8')];
};
test('enterprise homepage exposes dated verified aggregates, evidence walkthrough, and truthful SEO', async t => {
  const out = mkdtempSync(join(tmpdir(), 'okproof-site-enterprise-')); t.after(() => rmSync(out, { recursive: true, force: true }));
  const [home, docs] = run(repo, out);
  for (const n of ['10,485', '849', '1,101']) { assert.ok(home!.includes(n), n); assert.ok(docs!.includes(n), n); }
  assert.match(home!, /2026-12-12/); assert.match(home!, /2026-12-19/); assert.match(home!, /2026-12-25/);
  assert.match(home!, /not unique people, installs, customers or adoption/);
  assert.match(home!, /href="(?:https:\/\/github\.com\/okproof\/okproof\/tree\/main\/examples\/enterprise-rollout|enterprise-rollout\.html)"/);
  assert.match(home!, /<link rel="canonical" href="https:\/\/okproof\.github\.io\/okproof\/">/);
  assert.match(home!, /SoftwareApplication/); assert.match(home!, /AI coding agent/i);
  assert.doesNotMatch(docs!, /every acceptance criterion proven by a passing test/);
  assert.match(readFileSync(join(out, 'style.css'), 'utf8'), /prefers-reduced-motion:\s*reduce/);
  assert.match(home!, /<div class="proof-diagram" role="group" aria-labelledby="diagram-kicker" aria-describedby="diagram-note">/);
  assert.match(home!, /<p class="diagram-kicker" id="diagram-kicker">/);
  assert.match(home!, /<p class="diagram-note" id="diagram-note">/);
  const css = readFileSync(join(out, 'style.css'), 'utf8');
  assert.equal([...css.matchAll(/--diagram-shadow:\s*#[0-9a-f]{8}/g)].length, 3, 'light and both dark theme variants define the shadow token');
  assert.match(css, /box-shadow: 0 16px 48px var\(--diagram-shadow\)/);
  assert.doesNotMatch(home!, /\{\{activity\}\}/);
  const mod: any = await import(pathToFileURL(join(repo, 'scripts/build-site.mjs')).href);
  const mirror = readFileSync(join(repo, 'docs/README.md'), 'utf8').match(/<!-- activity:start -->\n\n([\s\S]*?)\n\n<!-- activity:end -->/)?.[1];
  assert.equal(mirror, mod.activityMarkdown(mod.readActivity(repo)), 'reviewed GitHub docs mirror agrees with sole JSON record');
  assert.doesNotMatch(docs!, /activity:start|activity:end/);
});
test('public entry points share the approved product positioning without dropping evidence caveats', t => {
  const out = mkdtempSync(join(tmpdir(), 'okproof-site-positioning-')); t.after(() => rmSync(out, { recursive: true, force: true }));
  const [home, docs] = run(repo, out);
  const line = 'Ship with evidence, not assumptions.';
  assert.ok(home!.includes('<h1>Ship with evidence, <span>not assumptions.</span></h1>'), 'homepage headline');
  for (const html of [docs!, readFileSync(join(out, 'reference.html'), 'utf8')]) assert.ok(html.includes(line), 'rendered docs use approved line');
  for (const name of ['README.md', 'docs/README.md', 'llms.txt', 'llms-full.txt']) assert.ok(readFileSync(join(repo, name), 'utf8').includes(line), `${name} uses approved line`);
  for (const name of ['og:description', 'twitter:description']) assert.ok(home!.includes(`${name}" content="${line}`), `${name} uses approved line`);
  assert.match(home!, /unknown counts need enabled and permitted source lint/);
});
test('invalid and missing activity sources never render invented or stale numbers; valid source updates both surfaces', t => {
  const root = mkdtempSync(join(tmpdir(), 'okproof-site-metrics-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root,'site')); mkdirSync(join(root,'docs'));
  writeFileSync(join(root,'site/published-version.txt'),'0.6.2\n');
  writeFileSync(join(root,'site/index.html'), '<html>{{activity}}</html>');
  writeFileSync(join(root,'docs/README.md'), '# Docs\n\n## Project activity\n\n<!-- activity:start -->\n\nOld 123456\n\n<!-- activity:end -->\n');
  const p = join(root,'site/activity-snapshot.json'), out = join(root,'out');
  for (const bad of [undefined, '{bad', ' '.repeat(4097), JSON.stringify({...snapshot, github:{...snapshot.github, clones:-1}}), JSON.stringify({...snapshot, github:{...snapshot.github, uniqueCloners: 10486}}), JSON.stringify({...snapshot,npm:{...snapshot.npm,end:'2026-02-30'}}), JSON.stringify({...snapshot, github:{...snapshot.github,start:'2026-12-24'}}), JSON.stringify({...snapshot, injected:'<script>'}), JSON.stringify({...snapshot, injected:'<ScRiPt src=bad>'})]) {
    if (bad !== undefined) writeFileSync(p,bad);
    for (const html of run(root,out)) { assert.match(html!,/Activity data unavailable/); assert.doesNotMatch(html!,/123456|10,485/); assert.equal(html!.toLowerCase().includes('<script'), false, 'invalid snapshot must not inject script markup'); }
  }
  writeFileSync(p,JSON.stringify({...snapshot,npm:{...snapshot.npm,downloads:1234}}));
  for(const html of run(root,out)) { assert.match(html!,/1,234/); assert.doesNotMatch(html!,/123456|1,101/); }
  assert.deepEqual(run(root,out),run(root,out));
});

test('actual enterprise README becomes a canonical crawlable page, with no synthetic page on absence', t => {
  const root = mkdtempSync(join(tmpdir(), 'okproof-enterprise-route-')); t.after(() => rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'site')); mkdirSync(join(root,'docs')); mkdirSync(join(root,'examples/enterprise-rollout'), {recursive:true});
  writeFileSync(join(root,'site/published-version.txt'),'0.6.2\n');
  writeFileSync(join(root,'site/index.html'), '<html><a href="{{enterpriseLink}}">Demo</a>{{enterprisePoster}}</html>');
  writeFileSync(join(root,'docs/README.md'), '# Documentation\n\nA useful descriptive introduction.');
  const out = join(root,'out');
  assert.match(run(root,out)[0]!, /href="https:\/\/github\.com\/okproof\/okproof\/tree\/main\/examples\/enterprise-rollout"/);
  writeFileSync(join(root,'examples/enterprise-rollout/README.md'),'# Actual walkthrough\n\nA reproducible example with real test output.');
  assert.match(run(root,out)[0]!, /href="enterprise-rollout\.html"/);
  const page = readFileSync(join(out,'enterprise-rollout.html'),'utf8');
  assert.match(page,/canonical" href="https:\/\/okproof\.github\.io\/okproof\/enterprise-rollout\.html"/);
  assert.match(page,/A reproducible example with real test output/);
  assert.match(readFileSync(join(out,'sitemap.xml'),'utf8'),/enterprise-rollout\.html/);
});

test('explicit activity mirror refresh refuses symlinked document or parent', t => {
  const root = mkdtempSync(join(tmpdir(), 'okproof-activity-mirror-')); t.after(() => rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'site')); mkdirSync(join(root,'docs')); mkdirSync(join(root,'outside'));
  writeFileSync(join(root,'site/activity-snapshot.json'), JSON.stringify(snapshot));
  const original = '# Outside file\n\n<!-- activity:start -->\n\nPreserve me\n\n<!-- activity:end -->\n';
  const target = join(root,'outside/README.md'); writeFileSync(target, original);
  const refresh = () => spawnSync(process.execPath,[join(repo,'scripts/build-site.mjs'),'--root',root,'--write-activity-doc'],{encoding:'utf8'});
  const doc = join(root,'docs/README.md');
  try { symlinkSync(target,doc,'file'); }
  catch (e) { if (process.platform === 'win32' && ['EPERM','EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) { t.skip('File symlinks require Windows developer mode'); return; } throw e; }
  assert.notEqual(refresh().status,0, 'symlink file must be refused');
  assert.equal(readFileSync(target,'utf8'),original);
  rmSync(join(root,'docs'),{recursive:true,force:true});
  symlinkSync(join(root,'outside'),join(root,'docs'),process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(refresh().status,0, 'symlink parent must be refused');
  assert.equal(readFileSync(target,'utf8'),original);
});


test('activity refresh refuses multiply linked documents and still updates an ordinary mirror', t => {
  const root = mkdtempSync(join(tmpdir(), 'okproof-activity-link-')); t.after(() => rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root, 'site')); mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'site/activity-snapshot.json'), JSON.stringify(snapshot));
  const outside = join(root, 'other.md'), doc = join(root, 'docs/README.md');
  const original = '# Docs\n\n<!-- activity:start -->\n\nOld figures\n\n<!-- activity:end -->\n';
  writeFileSync(outside, original); linkSync(outside, doc);
  const refresh = () => spawnSync(process.execPath, [join(repo, 'scripts/build-site.mjs'), '--root', root, '--write-activity-doc'], {encoding:'utf8'});
  assert.notEqual(refresh().status, 0, 'hard-linked mirror must be rejected');
  assert.equal(readFileSync(outside, 'utf8'), original);
  rmSync(doc); writeFileSync(doc, original);
  const result = refresh(); assert.equal(result.status, 0, result.stderr);
  const updated = readFileSync(doc, 'utf8'); assert.match(updated, /10,485/);
  assert.equal(refresh().status, 0); assert.equal(readFileSync(doc, 'utf8'), updated);
  assert.equal(readFileSync(outside, 'utf8'), original);
});
