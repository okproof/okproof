# okproof repository guidance

Follow [CONTRIBUTING.md](CONTRIBUTING.md) for changes and the
[maintainer review guide](docs/maintainers/pr-review.md) for review and triage.

## Code Review Rules

- **Evidence must not gain trust without new support.** Flag changes that can
  turn missing, partial, flaky, skipped, or wrong-build results into a passing
  strict gate, or that count an untrusted ledger or a static heuristic as
  runtime evidence. Keep evidence levels, commit binding, and proof/test change
  guards consistent with the selected policy. Compatibility modes may still
  report their documented weaker evidence if they do not claim stronger proof.
- **Preserve the fork and data boundaries.** PR-controlled source, artifacts,
  and text are untrusted data. Flag changes that let them drive commands or
  privileged actions, broaden credential access, send authenticated data beyond
  its configured destination, or expose it in logs, artifacts, or comments.
  Run untrusted tests with a read-only token, without repository secrets, and
  separate from privileged evaluation or publication.
- **Protect existing consumers and regression coverage.** Flag breaking changes
  to documented CLI flags, exit codes, JSON or ledger schemas, reporter output,
  or Action inputs and outputs. Prefer additive changes within a schema version.
  Keep coverage of the old behavior; ask for a focused regression test when a
  changed behavior otherwise lacks one.

### Review workflow

1. Identify the PR base, merge base and exact head SHA when available. Review
   the complete patch at that head, including deleted guards, CI, fixtures and
   tests. Follow changed behavior through relevant callers and consumers.
   Recheck the head before posting if access permits. Report missing context or
   truncated scope, and avoid carrying findings forward without rechecking.
2. For each changed contract, trace the production path to the exact tests and
   assertions that exercise it. Check a valid case and a case the assertions
   should reject. Distinguish source inspection, results from CI tied to the
   reviewed revision, and checks the reviewer actually ran. Flag missing
   coverage when it leaves a concrete regression risk.
3. Recheck every candidate against guards, callers, intended behavior and
   existing review threads when available. Report only supported issues
   introduced by the patch. Deduplicate by cause. Give each finding a changed
   file and line, trigger, impact and focused correction.

Use the review surface's supported severity labels. P0 is Critical, P1 is High,
P2 is Medium and P3 is Low. Report Low findings when they describe concrete
behavioral defects and the review surface supports that severity. Leave
formatting and deterministic checks to CI. Route sensitive details through
[SECURITY.md](SECURITY.md). Review comments are advisory. Required checks and
code-owner review still govern merging.
