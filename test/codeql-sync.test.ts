import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issueCriteria, linkedIssues } from '../src/sync.js';
import { renderLedgerMarkdown } from '../src/ledger.js';

test('issue parsing stays fast on hostile lines', () => {
  // Linear-time parsing is the property; a generous wall-clock bound only catches quadratic blowups (60k-char lines took
  // many seconds when quadratic), so it is far above normal run time and stable on a loaded CI machine.
  const start = Date.now();
  issueCriteria(`- [ ] x${' '.repeat(60_000)}y\n## T${' \t'.repeat(30_000)}#\n## ${'#'.repeat(60_000)}`);
  assert.ok(Date.now() - start < 5000);
  assert.deepEqual(issueCriteria('## Acceptance criteria ##\n- [ ] Saves   \n* [x] Loads'), ['Saves', 'Loads']);
});

test('HTML comments are fully stripped before reading closing keywords', () => {
  assert.deepEqual(linkedIssues('<!-<!-- x -->- Closes #9 -->\nFixes #3'), [3]);
  assert.deepEqual(linkedIssues('Closes #4 <!-- unterminated Closes #5'), [4]);
});

test('ledger escapes backslashes before pipes', () => {
  // The criterion text is: a, backslash, pipe, b. The cell must read: a, two backslashes, backslash, pipe, b.
  const text = 'a' + String.fromCharCode(92) + '|b';
  const md = renderLedgerMarkdown({ issue: '1', title: 't', proven: false, entries: [{ id: '1.1', text, verdict: 'untested', tests: [] }] } as any);
  const bs = String.fromCharCode(92);
  assert.ok(md.includes('a' + bs + bs + bs + '|b'), md);
});
