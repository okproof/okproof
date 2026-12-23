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
