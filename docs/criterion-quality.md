# Writing criteria that can be proven

A criterion is the unit okproof judges, so a weak criterion gives a weak proof however good the tests are. This page is the one place for criterion-quality guidance; the checks that exist today are named, and the ones that do not exist yet are marked.

## Rules of thumb

1. **One observable outcome per criterion.** "Users can sign up and are emailed a receipt" is two criteria. A compound criterion lets one test prove half of it and call it met. Split on "and", "then" and "also".
2. **Say who sees what.** Name the actor and the observable result: "A free user sees the upgrade prompt on /billing". Avoid passive phrases with no actor ("is handled").
3. **Make it checkable by a test.** "The page is fast" and "the UI is intuitive" cannot be proven by a passing test. Give a number or a state ("the list renders 100 rows in under 2 seconds on the CI runner"), or move the point out of the acceptance list and review it by hand.
4. **Include the failure case when it matters.** "Rejects a password under 8 characters" is a criterion; "validates the password" is not.
5. **No implementation words.** "Calls `stripe.charge`" tests the code, not the behaviour. State what the user or caller can observe.
6. **Stable wording.** The wording is hashed. Changing it after tests exist is a criteria change that the guard reports; add a criterion rather than editing a proven one.
7. **Do not tick boxes by hand.** A hand-ticked `[x]` is ignored; only tests prove a criterion.

## What okproof checks today

| Check | What it catches | Where |
| --- | --- | --- |
| Criteria guard (`criteria-diff`, `gate --base`) | A criterion removed or reworded in the pull request that is being judged | [trust](trust.md), [reviewing and sync](reviewing-and-sync.md) |
| `okproof check` | A proof file that does not parse or has duplicate IDs; prints the criterion tags. It does not scan tests or results. | [proof files and the gate](proof-files-and-gate.md) |
| `okproof lint` | Static signals for tagged tests, such as a missing or trivial assertion or weak wording overlap. These heuristics do not establish that a test ran or fulfilled a criterion. | [weak tests](weak-tests.md) |
| `okproof ingest` and `gate --results` | Which tagged criteria have evidence in the recorded results and whether they meet the configured gate requirements. Incomplete runs can limit that conclusion. | [results and runners](results-and-runners.md) |
| `okproof suggest` | Untagged existing tests that probably prove an untested criterion | [weak tests](weak-tests.md) |
| `okproof brief-check` | A must/never/always rule in a brief that no criterion covers | [verifier](verifier.md) |
| Tag in the criterion text | A criterion that contains its own `[okproof:...]` tag is refused | `okproof check` |

## What is not checked (yet)

- **Vague, compound or untestable wording.** There is no linter for rules 1 to 3 above; reviewers apply them. A criterion-quality lint is a possible future addition.
- **Whether the criteria match the issue's intent.** `okproof sync` keeps the proof file in step with the issue text, not with what the author meant.

## A short template

```md
## #142 Pro upgrade

- [ ] A free user who clicks Upgrade on /billing reaches the checkout page
- [ ] A payment that is declined shows the card error and keeps the user on checkout
- [ ] After a successful payment the account shows the Pro badge on the next page load
```

Each line has an actor, an action and an observable result, and is one test.
