# Pull request review

Use Codex as a second reviewer, not as a merge gate. Keep the existing
required checks and code-owner review. The repository's
[review rules](../../AGENTS.md#code-review-rules) define which regressions
matter most. The [local review skill](../../.agents/skills/okproof-pr-review/SKILL.md)
uses those same rules for a read-only review in a Codex checkout.

## Enable native review

1. Connect the repository to Codex and open
   [Codex code review settings](https://chatgpt.com/settings/code-review)
   with an account that has push or admin access to the repository.
2. Select `okproof/okproof` and enable **Automatic review** under **Review
   code**. Start with the narrowest available review scope and use **Review
   trigger** to choose when reviews run. This uses the native connection;
   do not add an API key or a PR-triggered workflow for it.
3. Once the rules are on the default branch, use a representative PR. For a
   manual review, comment `@codex review`. Confirm the bot actually reviews
   the intended head commit. A reaction alone is not a completed review.

The official [GitHub review guide](https://learn.chatgpt.com/docs/third-party/github)
covers setup and troubleshooting. This document does not enable the integration.

## Security review on a public repository

[Codex Security Review](https://learn.chatgpt.com/docs/security/security-review)
is a separate option for eligible workspaces and can consume review allowance or
credits. It supports the manual request `@codex security review` and automatic
triggers, but both can publish findings to the PR. Do not use a public PR
as a private security-review channel. Leave automatic Security Review off on
this public repository unless maintainers explicitly assess the reporting
configuration and disclosure policy. Send suspected vulnerabilities privately
as described in [SECURITY.md](../../SECURITY.md); do not open a public issue or
publish technical details before coordinated disclosure.

## Triage and verify

- Read findings from both reviewers against the current diff and test results.
  Count a duplicate once. If the finding applies to another head or lacks
  evidence, recheck it; do not make a change just to satisfy a comment.
- Fix confirmed, in-scope non-sensitive findings on the existing PR when the
  author or maintainer has authorized work on that branch. For unrelated
  non-sensitive work, check for an existing issue and file a focused one only
  when authorized. Keep each fix reviewable and do not merge automatically.
- Prefer a focused regression test for each changed behavior. Check the new
  head's required CI jobs and review threads after every fix. Report queued,
  canceled, or unavailable checks as such, not as passes. Never weaken tests
  or required checks to clear review.

## Diagnose interrupted CI

Triage individual jobs, not just the workflow's overall conclusion. Start
with the full commit SHA you intend to review, the workflow run ID, and its
attempt number. A rerun can keep the same run ID and have a different
attempt and different job IDs.

Read the [workflow attempt](https://docs.github.com/en/rest/actions/workflow-runs#get-a-workflow-run-attempt)
and [its jobs](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt)
with [GitHub CLI](https://cli.github.com/manual/gh_api) and read access to
the workflow. Replace the example values with the run you are investigating:

```bash
repo=owner/repo
run_id=123456
attempt=1

gh api "repos/$repo/actions/runs/$run_id/attempts/$attempt" \
  --jq '{id, run_attempt, head_sha, status, conclusion, html_url}'
gh api --paginate "repos/$repo/actions/runs/$run_id/attempts/$attempt/jobs?per_page=100" \
  --jq '.jobs[] | {id, run_id, head_sha, name, status, conclusion, runner_name, steps, check_run_url, html_url}'
```

Confirm the attempt and full `head_sha` match the intended run. Select the
matrix job from this list and verify its `run_id` and `head_sha` too. Do not carry a finding forward from another
commit or attempt. Use the job page to inspect the specific test step and
its logs or results.

| Report | Evidence |
| --- | --- |
| **Queued or waiting** | The provider still reports the job as queued or waiting. Do not infer a runner capacity problem from the wait alone. |
| **Canceled before tests ran** | The job was canceled and the provider confirms that no runner was assigned, or the test step is explicitly recorded as not run. Empty steps or missing logs alone do not establish this. |
| **Test failed** | A test report or runner log from this job and attempt identifies a failed test. A failed job or test-command step is not enough: setup, build, or the test harness can fail before a test executes. |
| **Unknown** | The relevant step, logs, or matching attempt are unavailable, or the evidence does not establish when execution stopped. Report the observed job state separately. |

For a provider-supplied cause, get the check ID from the matched job's
`check_run_url` and read its [check annotations](https://docs.github.com/en/rest/checks/runs#list-check-run-annotations).
Only report a cause when the platform's own diagnostic is identifiable.
Workflow output can also create annotations; an annotation or a general
capacity notice alone is not proof of why a particular job stopped.

```bash
check_id=123456
gh api --paginate "repos/$repo/check-runs/$check_id/annotations?per_page=100" \
  --jq '.[] | {annotation_level, message}'
```

Record the head SHA, run ID, attempt, job link, and supporting evidence.
If the cause is unavailable, say so rather than assigning one. This is
advisory triage: it does not change an acceptance verdict, satisfy a
required check, or rerun a job.
