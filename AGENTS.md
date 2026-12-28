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

### Unified review workflow

- Pin the exact base and head, inspect the complete changed-file inventory
  (including tests, deleted files, generated files, dependencies, documentation
  and workflows), and follow relevant callers and contracts. If the head moves,
  recheck the changed scope. State what could not be inspected.
- Review correctness, evidence integrity, security, compatibility, resource use
  and maintainability. For changed behavior, trace the requirement to production
  code, meaningful test assertions and observed outcomes. Seek positive and
  negative controls; distinguish skipped, unavailable or setup-failed checks
  from executed tests. A green build alone is not proof of test adequacy.
- Verify each candidate finding against the current source, tests and existing
  review history. Reconcile all observations, including lower-priority nits,
  as confirmed findings, existing issues, proposals, non-issues or private
  dispositions. Keep unrelated observations separate and avoid duplicate
  comments. Report severity, changed file and line, trigger, impact, evidence
  and a narrow correction for supported actionable findings.
- Use an authorized unified code-review skill when it is available in the
  reviewer’s environment, as additional guidance rather than a substitute for
  these rules. If a skill or separate independent reviewer is unavailable,
  apply these rules and the maintainer guide directly and state the limitation;
  do not claim unobserved skill execution or independence.

Native PR comments should focus on supported actionable regressions. Keep
sensitive findings and supporting evidence private as described in
[SECURITY.md](SECURITY.md). Leave purely mechanical formatting to CI while
recording its disposition in full-depth review. A review is advisory: it does
not approve, merge, publish, or replace required checks or code-owner review.
