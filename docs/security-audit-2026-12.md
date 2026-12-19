# Security audit, December 2026

## Method

Source review of `src/`, `action.yml`, `scripts/`, `.github/workflows/`, `skills/` and `packages/`, with a reproduction
test written before each fix. Checks covered: process spawning and git argument handling, file reads and writes
(symbolic links, size caps), output escaping (HTML reports, terminal output, CI log commands), workflow pinning and
permissions, package scripts, `npm audit`, and a grep scan of the tree for credentials and personal data.

## Findings

| Severity | Finding | Status |
| --- | --- | --- |
| High | `okproof gate` threw `ENOENT` when the proof folder had no `holdout.lock.json` (src/holdout.ts), so the gate errored instead of judging the criteria. It failed closed, but no project without a holdout lock could pass. | Fixed, test/audit-holdout-missing.test.ts |
| Medium | `okproof migrate-ids` rewrote proof and test files with a plain write (src/stable-ids.ts), so a symbolic link committed as `.okproof/N.md` or as a test file redirected the write outside the checkout. | Fixed, test/audit-migrate-symlink.test.ts |
| Low | `okproof gate --sarif <file>` wrote through a symbolic link at the output path (src/gate-run.ts). | Fixed, test/audit-sarif-symlink.test.ts |
| Low | Plain writes remain in the Playwright reporter results file (src/playwright.ts), verifier screenshots and repro variants (src/verify/run.ts, src/verify/variants.ts) and mutation testing (src/mutate-run.ts). Each path is chosen by the user running the command, not by repository content alone. | Open, see remaining risks |
| Info | Git calls pass refs after validation (`--base` refuses a leading `-` and NUL) or as resolved hashes; no shell is used anywhere. | No change |
| Info | HTML report and proof page escape every ledger field and set a Content-Security-Policy with no scripts. Criterion and test titles reach the terminal without control characters. | No change |
| Info | Workflows pin third-party actions by commit, use `pull_request` (not `pull_request_target`), pass untrusted event fields through `env`, and disable persisted credentials except in the tag-moving release job. `package.json` has no install scripts; `npm audit` reports no advisories. | No change |

## Remaining risks

- The plain writes listed above should move to `safeWriteFile` when those files are next changed.
- Trust in `.okproof/`, `quarantine.json`, `mapping.json` and the holdout lock still depends on branch protection and
  code owners for those paths (see `okproof doctor`); the gate cannot enforce review on its own.
