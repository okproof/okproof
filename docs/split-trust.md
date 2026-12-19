# Split-trust workflow template

The single workflow that `okproof init --workflow` writes runs the pull request's own code (`npm ci`, your test command, and for the differential step the base and head test runs) in the same job that later runs the gate. If that job also holds a write permission, code from the pull request can tamper with what the gate reads. This is the design weakness recorded as M-2 / WP-05 in [open-points-status.md](open-points-status.md) and described in [trust.md](trust.md#threat-model-notes).

The split-trust pair removes it for pull requests you do not fully trust:

| Workflow | Trigger | Runs the pull request's code | Token |
| --- | --- | --- | --- |
| `okproof tests` (job 1) | `pull_request` | Yes | `contents: read`, no secrets |
| `okproof gate` (job 2) | `workflow_run` on job 1, from the default branch | No: the head commit is checked out as data only, and okproof is the pinned, published, signature-checked package | `checks: write`, `pull-requests: read`, `actions: read` |

Job 1 uploads the results file and `okproof-pr.json` (pull request number, head commit, merge commit, base branch) as the artifact `okproof-results`. Job 2 validates that file strictly (a 40-hex head commit that must equal the commit GitHub recorded for the run, a plain branch name), cross-checks it against GitHub's own record of the pull request, runs `okproof/okproof` against the results, and publishes the check run.

## Get it

- Generate it for your runner: `npx okproof init --workflow --split --runner playwright` (also `junit`, `ctrf`, `vitest`, `jest`, `pytest`).
- Or copy [docs/workflows/split-trust.yml](workflows/split-trust.yml): two workflows in one file with the split point marked. Save each half to `.github/workflows/`.
- Pin `okproof/okproof` to the release commit SHA, as the comment in the template says.

## What it does not do

- It does not stop a pull request from writing a dishonest results file. Review of the tests, the tamper guard and the criteria guard cover that; see [what the gate trusts](trust.md).
- The pull request comment, attestation and the linked-issue and label overrides are not in the template: the Action reads them from the `pull_request` event, which a `workflow_run` event does not carry. Add them in a third, reviewed step if you need them.
- A `workflow_run` workflow runs from the default branch, so a change to the gate workflow in a pull request has no effect until it is merged. Put `.github/` under CODEOWNERS.

More on fork pull requests: [fork-pull-requests.md](fork-pull-requests.md).
