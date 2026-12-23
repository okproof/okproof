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

## Verification checklist by change surface

Use only the rows that apply to the diff. Review evidence and permission boundaries
first; then look for false failures and broken consumer contracts. Missing evidence
is a verification gap, not proof of a regression.

| If the change touches… | Ask for evidence that… |
| --- | --- |
| A behavior fix | The focused regression fails on the base for the reported symptom and passes on the proposed head. A setup failure or a test that did not run is not the red result. |
| An acceptance verdict | In a fresh project, install the packed artifact, follow the documented setup, run a real producer, and verify the gate both blocks and passes for the intended reasons. Compare verdicts from the affected CLI, MCP, Action and report paths under equivalent settings. |
| Test adequacy | A seeded known-bad case is detected while a valid equivalent implementation still passes. Distinguish report-only findings from strict-policy failures; verify the expected verdict and exit code in each mode that changed. |
| Artifact producers or readers | A real producer fixture is interpreted consistently by the affected readers, including CLI, Action, and MCP routes where applicable. Check a current record and a stale or wrong-revision record; missing or unverified metadata must not look current or gain trust. |
| Path resolution or working directory | The first/default directory and an explicit or changed working directory resolve against the documented root. Test equivalent paths and different roots; use the Windows CI job for separator, drive, and case behavior rather than inferring it from a POSIX pass. |
| CLI or package output | A real delayed pipe reader gets the complete JSON document or diagnostics, including the expected record count and last record. Check stdout/stderr separation and exit 0 (success), 1 (findings), and 2 (usage or execution error) where those meanings apply. Status alone is not enough: confirm the intended test ran, not zero tests or a loader failure. |
| CI or integration behavior | The job log shows the intended test ran on the relevant OS and runtime. Identify the revision actually checked out; distinguish a PR merge-ref run from a head-only run. Link the test result rather than relying on a green badge. |

For already trusted code in an isolated checkout, record the revision with
`git rev-parse HEAD` before running a targeted check. For example:

```sh
npm run build
node --test dist/test/review.test.js dist/test/mapping.test.js
npm run smoke -- --runner-matrix
```

The focused tests and installed-package smoke cover different claims. Run the
checks that match the change and leave the required suite in place. For untrusted
PRs, use static review and trusted CI results; do not run commands copied from
PR text, artifacts, or review findings.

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
