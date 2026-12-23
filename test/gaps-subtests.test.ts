import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJUnit } from '../src/junit.js';
import { parseCTRF } from '../src/ctrf.js';
import { buildLedger, type TestOutcome } from '../src/ledger.js';
import { parseProof } from '../src/proof.js';
import { inheritParentTags, nestedTagLines, nestedTags } from '../src/subtests.js';
import { prepareOutcomes } from '../src/prepare.js';

const proof = parseProof('## #7 Demo\n- [ ] Login works\n');
const o = (title: string, status = 'passed', extra: Partial<TestOutcome> = {}): TestOutcome => ({ title, status, evidence: status, assertions: 1, ...extra });

test('a tagged parent with untagged subtests is reported with the subtests listed', () => {
  const lines = nestedTagLines([o('Login [okproof:7.1]'), o('Login > accepts a good password'), o('Login > rejects a bad one', 'failed')]);
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /\[okproof:7\.1\] is on "Login", which has 2 nested subtests without the tag/);
  assert.match(lines[0]!, /Login > accepts a good password/);
  assert.match(lines[0]!, /1 subtest failed while the parent is reported as passed/);
});

test('subtests that carry the tag are not reported, and slash and suite nesting are found', () => {
  assert.deepEqual(nestedTagLines([o('Login [okproof:7.1]'), o('Login > a [okproof:7.1]')]), []);
  assert.equal(nestedTags([o('TestLogin [okproof:7.1]'), o('TestLogin/good')]).length, 1);
  assert.equal(nestedTags([o('Login [okproof:7.1]'), o('good', 'passed', { suite: 'Login' })]).length, 1);
  assert.equal(nestedTags([o('Login [okproof:7.1]'), o('Logins > x')]).length, 0);
});

test('a subtest entry named "Parent > child" binds by its own tag, and by the parent tag with --tag-scope suite', async () => {
  const direct = buildLedger(proof, [o('Login > child [okproof:7.1]')]);
  assert.equal(direct.entries[0]!.verdict, 'met');
  const raw = [o('Login [okproof:7.1]', 'failed'), o('Login > child')];
  assert.equal(buildLedger(proof, raw).entries[0]!.verdict, 'failed');
  const inherited = inheritParentTags(raw);
  assert.match(inherited[1]!.title, /\[okproof:7\.1\]/);
  const seen: string[] = [];
  const p = await prepareOutcomes([o('Login [okproof:7.1]'), o('Login > child')], { dir: '.okproof-none', tagScope: 'suite', report: (l) => seen.push(l) });
  assert.match(p.outcomes[1]!.title, /\[okproof:7\.1\]/);
  assert.ok(seen.some((l) => /nested subtest/.test(l)));
});

test('JUnit: an assertions property supplies the count when the attribute is absent', () => {
  const xml = `<testsuite name="s"><testcase name="a [okproof:7.1]"><properties><property name="assertions" value="3"/></properties></testcase>
<testcase name="b" assertions="2"><properties><property name="assertions" value="9"/></properties></testcase>
<testcase name="c"><properties><property name="assertions" value="x"/></properties></testcase></testsuite>`;
  const r = parseJUnit(xml);
  assert.equal(r[0]!.assertions, 3);
  assert.equal(r[1]!.assertions, 2);
  assert.equal(r[2]!.assertions, undefined);
});

test('CTRF: extra.assertions is the per-test count', () => {
  const r = parseCTRF({ results: { tests: [{ name: 'a', status: 'passed', extra: { assertions: 4 } }, { name: 'b', status: 'passed', extra: { assertions: -1 } }] } });
  assert.equal(r[0]!.assertions, 4);
  assert.equal(r[1]!.assertions, undefined);
});

import { missingKeywords, relatedWord } from '../src/relevance.js';

test('relevance: compounds and inflected forms count as mentions, short unrelated words still do not', () => {
  assert.equal(relatedWord('zeichnung', 'zeichnungsnummer'), true);
  assert.equal(relatedWord('zeichnung', 'zeichnungen'), true);
  assert.equal(relatedWord('shape', 'shapes'), true);
  assert.equal(relatedWord('export', 'import'), false);
  assert.equal(relatedWord('square', 'circle'), false);
  assert.deepEqual(missingKeywords(['zeichnung', 'skizze'], new Set(['zeichnungsnummer', 'check'])), ['skizze']);
});
