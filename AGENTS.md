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

Report only consequential, supported findings introduced by the diff. Give the
changed file and line, affected behavior, and smallest safe correction. Leave
formatting and deterministic checks to CI. Route sensitive details through
[SECURITY.md](SECURITY.md), not public PR threads. Review does not approve,
merge, or replace required checks or code-owner review.
