import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectLang, foreignForms } from '../src/lang.js';
import { bodyWords, criterionKeywords, missingKeywords, splitWords } from '../src/relevance.js';
import { checkBrief, parseBrief } from '../src/brief-check.js';
import { lintTests } from '../src/lint.js';

test('detectLang tells German, Spanish and French from English, and defaults to English', () => {
  assert.equal(detectLang('Ein Nutzer kann sich mit dem Passwort anmelden'), 'de');
  assert.equal(detectLang('El usuario puede iniciar sesion con su contrasena'), 'es');
  assert.equal(detectLang("L'utilisateur peut se connecter avec son mot de passe"), 'fr');
  assert.equal(detectLang('A user can sign in with a password'), 'en');
  assert.equal(detectLang('Pro'), 'en');
});

test('non-ASCII letters stay in a word and punctuation separates', () => {
  assert.deepEqual(splitWords('Zahlungsbestätigung – über “Kasse”'), ['zahlungsbestätigung', 'über', 'kasse']);
});

test('German stop words are dropped from keywords; English keywords are unchanged', () => {
  assert.deepEqual(criterionKeywords('Ein Nutzer kann die Zahlung bestätigen'), ['zahlung', 'bestätigen']);
  assert.deepEqual(criterionKeywords('A member can upgrade to Pro'), ['member', 'upgrade', 'pro']);
});

test('German compounds and inflections match; English matching is not widened', () => {
  const keys = criterionKeywords('Ein Nutzer kann die Zahlung bestätigen');
  const body = bodyWords('', ['Zahlungsbestätigung wird angezeigt']);
  assert.equal(missingKeywords(keys, body, 'de').length < keys.length, true);
  assert.equal(missingKeywords(['zahlung'], bodyWords('', ['zahlungen']), 'de').length, 0);
  // Same compound under the English rules is still a different word.
  assert.equal(missingKeywords(['payment'], bodyWords('', ['paymentconfirmation']), 'en').length, 1);
  assert.deepEqual(foreignForms('zahlungen', 'de').slice(0, 2), ['zahlungen', 'zahl']);
});

test('lint does not flag a German test whose title carries the criterion words', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-lang-'));
  try {
    await mkdir(join(dir, '.okproof'));
    await mkdir(join(dir, 'tests'));
    await writeFile(join(dir, '.okproof', '5.md'), '## #5 Kasse\n- [ ] Die Zahlungsbestätigung wird nach dem Kauf angezeigt\n');
    await writeFile(join(dir, 'tests', 'a.spec.ts'), "test('Zahlung wird bestätigt [okproof:5.1]', () => { expect(run()).toBe('ok'); });\n");
    const r = await lintTests({ dir });
    assert.equal(r.unrelated.length, 0);
    await writeFile(join(dir, 'tests', 'a.spec.ts'), "test('Login [okproof:5.1]', () => { expect(run()).toBe('ok'); });\n");
    assert.equal((await lintTests({ dir })).unrelated.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('lint counts a title that holds the criterion words even when the body does not', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'okp-title-'));
  try {
    await mkdir(join(dir, '.okproof'));
    await mkdir(join(dir, 'tests'));
    await writeFile(join(dir, '.okproof', '5.md'), '## #5 T\n- [ ] Members can upgrade subscription\n');
    await writeFile(join(dir, 'tests', 'a.spec.ts'), "test('members can upgrade subscription [okproof:5.1]', () => { expect(helper()).toBe(3); });\n");
    assert.equal((await lintTests({ dir })).unrelated.length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('brief-check finds rules in German, Spanish and French briefs', () => {
  const de = parseBrief('# Zahlung\n\nEin Nutzer darf nicht doppelt belastet werden.\nSitzungen müssen nach 30 Minuten ablaufen.\nDie Daten werden immer verschlüsselt.\n');
  assert.equal(de.rules.length, 3);
  assert.equal(de.rules[0]!.negated, true);
  assert.equal(de.rules[1]!.modal, 'must');
  const es = parseBrief('El usuario nunca debe ser cobrado dos veces.\nLa sesion debe expirar.\n');
  assert.equal(es.rules.length, 2);
  const fr = parseBrief('Un utilisateur ne doit jamais être facturé deux fois.\nLa session doit expirer.\n');
  assert.equal(fr.rules.length, 2);
  assert.equal(parseBrief('A user is charged once.').rules.length, 0);
});

test('brief-check covers a German rule with a German criterion', () => {
  const brief = parseBrief('Sitzungen müssen nach 30 Minuten ablaufen.\n');
  const r = checkBrief(brief, [{ id: '1.1', issue: '1', text: 'Sitzungen laufen nach 30 Minuten ab, Sitzung abgelaufen' }]);
  assert.equal(r.rules, 1);
  assert.equal(r.uncovered.length, 0);
});
