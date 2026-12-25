# Pilot guide: the first 3 to 5 projects

The goal of a pilot is to learn where okproof is wrong or annoying on a real repository, not to collect
logos. This page is for the maintainer when choosing and supporting pilots, and for a pilot project that wants
to know what it is signing up for. Use placeholders in anything you publish until a project agrees to be named.

## What to look for in a good pilot repo

- Pull requests are opened by AI coding agents, or by humans using them, at least a few a week.
- Issues already have acceptance criteria, or the team is willing to write them (3 to 8 checkbox lines each).
- A test runner that writes JUnit XML or CTRF (Playwright, Jest, Vitest, pytest, Cypress, Go, ...) and CI that already runs on pull requests.
- A maintainer who can merge a workflow change and who will tell us when the output is wrong.
- Not a security-critical or regulated project, and no secrets in test output. okproof is pre-1.0: it should be able to break.
- Varied picks across the 3 to 5: different runners, one monorepo, one Python project, one with a flaky suite.

Poor fits: repos with no tests, no issues, or acceptance criteria nobody will write; projects that want a
guarantee rather than an experiment.

## 15-minute setup

Work in a branch. Review `init` changes, including merged agent settings.

1. (1 min) Pick one real, recently closed or open issue. Copy its acceptance criteria.
2. (2 min) In the repo root:

   ```bash
   npm i -D okproof@0.5.0
   npx okproof init --issue 142 --title "Require sign-in" --agents --workflow --runner playwright
   ```

   Replace the issue number, title, and runner with your own values. This
   example creates `.okproof/142.md`, `.github/workflows/okproof.yml`, and the
   agent instructions (`AGENTS.md`, `CLAUDE.md`, the skill, `.mcp.json`). Review
   the generated workflow and follow the [Playwright recipe](recipes/playwright.md) for its reporter.
   The 0.6 generated workflow uses retry-aware CTRF; the install pin above is the reviewed published version.
3. (3 min) Edit `.okproof/<number>.md`: one `- [ ]` line per criterion. Remove the `{placeholder}` marker. `npx okproof check` prints each criterion's tag.
4. (4 min) Copy the exact tags printed by `okproof check` into the titles of the
   tests that cover the corresponding criteria. A criterion without relevant
   evidence should remain unproven, not receive a tag on an unrelated test.
5. (3 min) Run tests with a [supported reporter](results-and-runners.md).
   Use the fresh report path from the installed version and generated workflow (JUnit example below):

   ```bash
   npx okproof lint --tests tests/
   npx okproof ingest test-results/junit.xml --lint
   npx okproof gate --results test-results/junit.xml
   ```
6. (2 min) Read the ledger. Open a draft pull request so the workflow runs once in CI.
7. Protect the proof files: add `/.okproof/` to CODEOWNERS and run `npx okproof doctor`.

If any step took longer than the time above, or you had to guess, that is the first piece of feedback.

## Feedback to collect

Ask after one week and again after one month. A short call or a pasted template is enough.

```md
### okproof pilot feedback

- Project / repo: {{placeholder}}
- Runner and CI: {{placeholder}}
- okproof version: {{placeholder}}
- Setup time (minutes), and where it got stuck: 
- Criteria written (count), tests tagged (count): 
- Did the ledger ever say "met" when it should not have? Which criterion, why: 
- Did it say "not met" when it should have been met? Which, why: 
- Did it catch something real (a failed or untested criterion that was a surprise)? What: 
- Did an agent's claim ("done") change because of it? How: 
- False alarms or noisy output (lint, relevance, flaky): 
- What did you ignore or turn off (flags, `allow-*` inputs)? 
- What would make you remove it?
- Would you keep it on? (yes / no / not yet) and why: 
- May we name the project (yes / no)?
```

Record the answers in the tracker below and file one issue per concrete problem. Report numbers honestly,
including "it caught nothing".

## Tracker

Keep real names out of the repository until the project agrees. Use a stable placeholder.

| Repo | Runner | Status | Feedback |
| --- | --- | --- | --- |
| {{pilot-1}} | {{runner}} | candidate / contacted / setting up / running / feedback received / dropped | {{link to notes or issue}} |
| {{pilot-2}} | | | |
| {{pilot-3}} | | | |
| {{pilot-4}} | | | |
| {{pilot-5}} | | | |

## What the maintainer promises a pilot

- Triage setup problems and confirmed bugs; share the planned fix or workaround.
- The core gate does not call a model API. Review whether your CI workflow posts
  ledgers in comments or job summaries or uploads artifacts before running it on
  real data. If you enable the optional model-driven verifier, read the
  [privacy and data retention guide](privacy.md).
- Weak-test lint reports heuristics. A plain ledger is not signed; the optional
  [CI attestation](attestation-policy.md) binds the ledger and commit to the
  signing workflow. See the [trust model](trust.md) for what that does and does
  not establish.
- To remove the pilot, review the setup diff. Remove the dedicated proof files
  and workflow you added, and remove only okproof's entries from any shared
  agent configuration.
