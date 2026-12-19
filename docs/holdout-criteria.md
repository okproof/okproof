# Holdout criteria

Criteria in the repository can be read, and edited, by the coding agent that is meant to satisfy them. A holdout
criterion is one the agent never sees: it is checked only by the gate.

## How it works

1. Write the holdout criteria as an ordinary proof file (`## #<issue> title`, then `- [ ] ...` lines) somewhere the
   agent cannot read: a CI secret written to a file in the gate job, or a second protected repository checked out by
   that job. Do not put it in the pull request's repository.
2. Commit only the commitment, `<proof dir>/holdout.lock.json`: the sha256 and the count of that file
   (`commitHoldout(text)` and `renderHoldoutLock(lock)` from the `okproof` package build it). The lock reveals no text.
3. Hidden tests, run by the gate job, tag their results `[okproof:<issue>.<id>]` like any test.
4. In the gate job set `OKPROOF_HOLDOUT_FILE=<path>` and run `okproof gate --results ...`. The gate checks the file's
   hash against the lock, builds a ledger from it and the job's test outcomes, and fails unless every holdout criterion is met.

## What the gate prints

A failure names a position and an 8-character hash of the criterion, for example
`holdout criterion 2 (3fa91c0d) is failed.` It never prints the criterion's text, so a report an agent reads does not leak it.

## Fail closed

- A lock without the holdout file in the gate job fails the gate (the criteria cannot be skipped by omitting them).
- A holdout file whose hash differs from the lock fails the gate.
- `OKPROOF_HOLDOUT_FILE` without a committed lock fails the gate.
- Holdout criteria need `--results`; without them the gate fails.
- With neither lock nor variable nothing changes.

## What it protects against

An agent weakening, deleting or special-casing for criteria it can read, and tests written to match visible text only.

## What it does not protect against

- The count and the hash are visible, and the pass/fail position tells the agent which holdout criterion failed.
  A repeated retry loop against the gate can therefore leak information about hidden criteria; limit gate retries.
- Hidden tests must live where the agent cannot read them; okproof does not hide them for you.
- Whoever controls the gate job's secrets controls the holdout.
