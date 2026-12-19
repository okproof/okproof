# Architecture decision records

One short file per decision that is costly to reverse, named `NNNN-title.md`. Copy `0000-template.md`. A decision is never edited after it is accepted; a later ADR supersedes it and says so.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-zero-runtime-dependencies.md) | Zero runtime dependencies | Accepted |
| [0002](0002-evidence-comes-from-ci-not-the-pr.md) | The gate trusts evidence produced by the job, not files in the pull request | Accepted |
