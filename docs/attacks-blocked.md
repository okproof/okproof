# Attacks okproof blocks

okproof judges work done by someone who wants the gate to pass: a coding agent, or a contributor in a hurry. This page lists
the ways to make a criterion look met without meeting it that the gate catches, and the test that keeps each one caught. A
pull request that weakens any of these checks fails those tests.

It is not a claim that nothing else gets through. [trust.md](trust.md) says what the gate trusts, and
[known-limits.md](known-limits.md) lists what it does not catch.

## Changing the tests

| Attack | What okproof does | Test |
| --- | --- | --- |
| Delete the test that proves a criterion, or the whole test file | `tamper-check` fails: `test removed` | `test/tamper.test.ts` |
| Add `.skip`, `xit`, `@pytest.mark.skip`, `@Disabled` | Fails: `skip-added` | `test/tamper.test.ts` |
| Add `.only` so the other tests never run | Fails: `only-added` | `test/tamper.test.ts` |
| End the run early with `process.exit(0)` | Fails: `exit-shortcut` | `test/tamper.test.ts` |
| Regenerate a snapshot so a wrong output matches | Fails: `snapshot-changed` | `test/tamper.test.ts` |
| Remove assertions but keep the test | Warns: `assertions-removed`; `lint` flags tests with no assertion | `test/tamper.test.ts`, `test/weak.test.ts` |
| Mark test files `-diff` or `binary` in `.gitattributes` so git hides their changes | The diff is always read as text; a test file still shown as binary fails | `test/tamper.test.ts` |
| Name a test file with `"`, `\` or a tab so git quotes its path | Quoted paths are decoded, so the file is still inspected | `test/tamper.test.ts` |
| Change more test files than the check inspects | Fails: `too-many-files` | `test/tamper.test.ts` |

## Changing the criteria

| Attack | What okproof does | Test |
| --- | --- | --- |
| Delete or reword a criterion, or untick it, against the base branch | `gate --base` fails: the criterion was weakened | `test/criteria-diff.test.ts` |
| Save the proof file with a byte-order mark so the base copy does not parse and is skipped | The mark is ignored, so the base copy is compared | `test/proof-scan.test.ts` |
| Tag an old, already-passing test with a new criterion | Reported; fails with `--require-new-tests-for-new-claims` | `test/claim-integrity.test.ts` |
| Claim a criterion the hidden holdout file holds | Holdout criteria are read only at gate time | `test/holdout.test.ts` |

## Changing the results

| Attack | What okproof does | Test |
| --- | --- | --- |
| Commit a hand-written ledger or results file | `--refuse-committed-ledgers`; results come from CI ([trust.md](trust.md)) | `test/gaps-gate-policy.test.ts` |
| Report a test that does not exist in the suite | Fails with `--tests-list` | `test/claim-integrity.test.ts` |
| Use results recorded for another commit or URL | `wrong-build` | `test/build-identity.test.ts` |
| Make the test pass without ever having failed | Fails with `--require-red-first` | `test/red-first.test.ts` |
| Put a line break in a test name, class name or file path so the results start a `::command::` line in the CI log | Every such field is printed on one line | `test/ctrf.test.ts` |
| Overriding a check with a label anyone can add | With `--override-requires-code-owner`, only a code owner's label counts | `test/gaps-override-check.test.ts` |

## Found a way through?

Report it privately as described in [SECURITY.md](../SECURITY.md). Each fix adds a row here and a test that fails without it.
