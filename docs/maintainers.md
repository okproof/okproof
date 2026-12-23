# Maintainers and review policy

## Who maintains okproof

okproof is maintained by [@hexrkp](https://github.com/hexrkp), through the [@okproof](https://github.com/okproof) account, which owns the repository.

Independent feedback is welcome: see [reviewers-wanted.md](reviewers-wanted.md).
Maintainer sign-off and independent review are different things. Approval by a
second account controlled by the same person is not independent review.

## Who may approve a merge

- Anyone can offer review feedback through a pull request. An outside
  contributor's review, including an approving review, is advisory and does
  not satisfy the maintainer approval requirement. Automated reviews are
  advisory too.
- A pull request needs approval from an eligible maintainer code owner who
  did not author the pull request. Maintainers must recheck the current commits
  when the PR changes and resolve review conversations before merging.
- Regular reviews do not grant repository write access, CODEOWNERS membership
  or release rights. If the project appoints a maintainer, record the decision
  and their scope before changing permissions or CODEOWNERS. Give only the
  access that role needs.

[CODEOWNERS](../.github/CODEOWNERS) records which maintainers review the
repository and its sensitive paths. It does not by itself enforce review;
that enforcement is configured in the branch ruleset.

## Protecting `main`

Changes go through pull requests. Keep required maintainer approval,
resolution of review conversations, and protection against force pushes and
deletion in place. Do not use administrator access to bypass review or
required checks. Before merging, confirm eligible approval and passing required
checks for the current revision, not an earlier commit.

The live GitHub ruleset is the source of truth for which checks GitHub
enforces. The [CI check inventory](../CONTRIBUTING.md#ci-checks) lists the work
the repository runs, and [the ruleset script](../scripts/apply-rulesets.ps1)
provides configuration defaults. Neither is a live settings readout. Keep
reliable checks required and verify the live ruleset after changing a job
name or repository setting.

### Temporary hosted-runner exception

Keep macOS verification running. If the hosted macOS job cannot start because
of a confirmed runner availability problem, a maintainer may authorize a
temporary exception for that check alone. A test failure, timeout after tests
start, or unexplained cancellation does not qualify.

Record the affected check and run, the reason, and when the exception ends or
will be reassessed. All remaining checks and eligible maintainer approval must
still be in place for the exact revision. Do not broaden bypass permissions.
Restore the macOS requirement once the runner is available and verify a fresh
macOS run.

## Decisions

See "Who decides" in the [README](../README.md#project): small changes need a
pull request with passing checks and maintainer approval; larger ones need a
written proposal open for at least 5 days.

## Succession

If the maintainer stops being able to maintain the project, the licence
(Apache-2.0) lets anyone fork it. Releases come only from the release workflow,
with a provenance attestation, so a fork's builds are distinguishable from
official ones. The project would like a second maintainer with release rights;
that is the other reason independent reviewers are wanted. The plan, and what is still missing, is in [succession.md](succession.md).

For automated review setup and finding triage, see the [pull request review guide](maintainers/pr-review.md).
