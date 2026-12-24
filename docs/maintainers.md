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
- The normal merge path requires one eligible maintainer code-owner
  approval. A PR author cannot approve their own PR. Approval must cover the
  latest reviewable push and come from someone other than the person who
  pushed it. New pushes dismiss stale approvals. Recheck the PR diff and its
  base before merging, and resolve review conversations.
- Regular reviews do not grant repository write access, CODEOWNERS membership
  or release rights. If the project appoints a maintainer, record the decision
  and their scope before changing permissions or CODEOWNERS. Give only the
  access that role needs. When a maintainer steps down, reconcile CODEOWNERS
  with their repository and release access and remove rights they no longer need.

[CODEOWNERS](../.github/CODEOWNERS) records which maintainers review the
repository and its sensitive paths. It does not by itself enforce review;
that enforcement is configured in the branch ruleset.

## Protecting `main`

Changes to `main` go through pull requests. Direct pushes, force pushes and
deletion are not part of the merge process. The live GitHub ruleset enforces
an up-to-date branch and required status checks. Before merging, check
the current PR head rather than a previous commit.

The [CI check inventory](../CONTRIBUTING.md#ci-checks) describes what runs;
the live GitHub ruleset determines what blocks a merge. The
[ruleset script](../scripts/apply-rulesets.ps1) is a setup template, not a
snapshot. Its defaults include macOS, omit Ubuntu Node 24, and do not require
approval of the latest reviewable push. Do not apply those defaults to the
live ruleset without reconciling the differences.

### Temporary hosted-runner exception

Keep macOS verification running. During a confirmed GitHub-hosted macOS
runner outage, the repository owner may temporarily waive that status
requirement. Record the affected check and run, the reason, and when the
exception will be reassessed. The exception covers a job that cannot start;
a failing macOS test, a timeout after tests start, or a cancellation with no
verified cause does not qualify. Reassess the exception once runners can
execute the tests. Verify a fresh macOS run before making the check required
through a reviewed ruleset update.

Normal maintainer approval still applies during a runner outage. If an
eligible reviewer is unavailable, the repository owner may explicitly
authorize an exceptional merge on the exact PR head within that same
time-limited outage exception, only where the live ruleset permits the
repository owner to merge through a pull request. Record the authorization
and reason on the PR. The
branch must be up to date, conversations resolved, and every other
required check successful on that head. Do not use the route to bypass a
failed check, unresolved review feedback, or a genuine macOS test failure.
An exceptional merge is not an approval or an independent review, and
it does not permit self-approval, a direct push, or broader bypass rights.

## Decisions

See [Before you start](../CONTRIBUTING.md#before-you-start): small changes
need a pull request with passing checks and maintainer approval; larger ones
need a written proposal open for at least 5 days.

## Succession

If the maintainer stops being able to maintain the project, the licence
(Apache-2.0) lets anyone fork it. Releases come only from the release workflow,
with a provenance attestation, so a fork's builds are distinguishable from
official ones. The project would like a second maintainer with release rights;
that is the other reason independent reviewers are wanted. The plan, and what is still missing, is in [succession.md](succession.md).

For automated review setup and finding triage, see the [pull request review guide](maintainers/pr-review.md).
