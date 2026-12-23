# Run okproof against its own tests

From a **clean, trusted Git checkout**:

```sh
npm ci --ignore-scripts
node scripts/own-proof.mjs
```

Use Node 22 or newer with Chrome, Chromium, or Edge to include the browser
keyboard test. If browser discovery picks the wrong executable, set
`OKPROOF_CHROME` to the correct binary. The existing browser test records a skip
when its browser or Node support is unavailable.

The command rebuilds the checkout and runs six existing test files exactly
once. It writes separate artifacts to the temporary directory printed at
startup:

- `first-attempt.junit.xml`: unchanged native Node JUnit output, including
  failed and skipped cases. No retry replaces this artifact.
- `matrix-compatibility.json`: the current compatibility view of the observed
  tests.
- `matrix-strict.json`: requires recorded assertion counts to raise evidence
  above a passing result alone. The native JUnit reporter does not currently
  supply those counts. An unknown count is not zero and is never invented.
- `run.json`: exact Git SHA, Node and OS, test scope, first-attempt exit code,
  observed statuses, assertion-count availability, raw report fingerprint and
  advisory matrix summaries. Build and reporter diagnostics are kept beside it.

The scanner (#92), accessibility (#138), offline walkthrough (#140), and CLI
help (#204) are the initial scope. The fictional Pro Billing example (#142) is excluded.
This is not a repository-wide coverage measurement. Artifacts are local diagnostics, not signed evidence;
they may contain local paths or failure output, so review them before sharing.

The command preserves a completed test run's exit code. An incomplete or
unreadable report, changed checkout, or failed build is inconclusive and exits
2. Read skips and unknown assertion counts in the manifest even when the test
command exits 0. Both matrices are report-only. Nothing here modifies CI,
required checks, or proof policy.
