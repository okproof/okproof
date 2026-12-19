# Red-first proof

A test that also passes on the base commit proves nothing about the change. `okproof diff` already reports that
("not-differential"). Red-first is the strict version: the criterion's test must be **seen failing** on the base commit
and passing on HEAD.

```sh
npx okproof red-first --base origin/main --test "npm test" --results junit.xml
npx okproof gate --results junit.xml --require-red-first --proof-matches-base
```

## What `okproof red-first` does

It uses the same machinery as `okproof diff`: it carries the changed test files onto the merge base in a temporary git
worktree, runs your test command there and again on HEAD, and removes the worktrees. Your checkout is not touched. It then
writes `.okproof/redfirst-<issue>.json`, bound to the proof file by `criteriaHash` and carrying the same `produced` stamp
(GitHub run id and attempt) as the other technique files. Exit codes: 0 every criterion is red-first or `pre`, 1 some are
not, 2 it could not run.

Status per criterion:

| Status | Meaning |
| --- | --- |
| `red-first` | at least one claiming test failed on the base and every claiming test passes on HEAD |
| `green-on-base` | the tests pass on the base too |
| `not-observed` | no failure was seen on the base: the test did not run there, was skipped, was flaky or timed out |
| `failing` | the tests do not pass on HEAD |
| `untested` | no test claims the criterion |
| `pre` | the proof line is marked `pre` (already true before the change); red-first does not apply |

This is stricter than the design note first proposed: a test that is absent on the base counts as `not-observed`, not
red. Because the changed test files are carried onto the base, a new test normally runs there and fails when the feature
is missing, which is the evidence wanted. A harness that crashes on the base gives no such evidence.

## Policy flag

`okproof gate --require-red-first` (or `OKPROOF_REQUIRE_RED_FIRST=1`, which the MCP tools also read) makes red-first part
of the gate:

- every criterion not marked `pre` needs `red-first` in the record; a missing record, a record for different criteria
  text (stale), or in GitHub Actions a record this job did not produce, fails the gate with the reason;
- a ledger built under the policy can reach E4 only for a criterion with a red-first record (the other E4 conditions are
  unchanged: results from this job, proof folder equal to the base). Without a record the criterion stays at E3 and the
  ledger entry's `gaps` say to run `okproof red-first`.

Without the flag nothing changes, except that a valid record also marks the ledger entry `redFirst: true` and counts as
change-proven evidence for E3 (it is the strongest form of what `okproof diff` reports as proven-by-change).

A pull request cannot commit its own record: like `verify-`, `diff-` and `revert-` files, `redfirst-<n>.json` is listed
by `okproof criteria-diff` as an artifact that must come from a CI job.

## Ledger

A ledger entry gains an optional `redFirst: true`, set only when a valid record produced by this job names the
criterion.

## Not covered

A test that fails on the base for an unrelated reason (a missing fixture) is still red. The record lists each claiming
test and its status on both sides so a reviewer can read them; it does not carry the failure message.
