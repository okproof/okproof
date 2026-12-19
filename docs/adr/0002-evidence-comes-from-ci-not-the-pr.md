# 0002: The gate trusts evidence produced by the job, not files in the pull request

Status: accepted
Date: 2026-12-01

## Context

A pull request can contain any file, including files that look like okproof output (ledgers, verifier results, differential or revert evidence). An agent or contributor who wants a green gate could write them.

## Decision

A criterion reaches a level above E2 only from evidence the gate's own job produced and bound to the proof file's hash (and the run's commit). A committed ledger or verifier file is shown as "last known result" and never lifts a level on its own. Changes to evidence-producing files are flagged by the guards.

## Consequences

Authors cannot hand-write a pass, at the cost of re-running differential and verifier steps in CI instead of committing their output. See docs/trust.md and docs/adversarial-evidence.md.
