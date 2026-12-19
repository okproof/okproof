# Pilot plan template (four weeks, one testing team)

Use this to run a structured trial of okproof with a team that already writes acceptance criteria and has CI. It complements [adoption.md](adoption.md) (the 15-minute setup and the feedback form). Copy the template, fill the blanks, and keep the filled copy with the team, not in this repository.

## 0. Preconditions (week 0)

- [ ] One repository with CI, an issue tracker with acceptance criteria on most issues, and a test runner that writes JUnit XML or CTRF, or Playwright.
- [ ] A named sponsor on the team and one person who owns the pilot day to day.
- [ ] Agreement that the gate starts in report-only mode (it comments but does not block) so the pilot cannot stall delivery.
- [ ] Data rules agreed: if the browser verifier will be used, a staging target with synthetic data ([privacy.md](privacy.md)).

## 1. Baseline (week 1, before okproof gates anything)

Measure on the last 20 merged pull requests, by hand or with a script:

| Measure | How | Baseline |
| --- | --- | --- |
| Pull requests whose issue had acceptance criteria | count | ___ / 20 |
| Criteria with no test that mentions them | sample 5 pull requests | ___ % |
| Pull requests merged with a skipped, deleted or assertionless test in the diff | `okproof tamper-check` and `lint` on the merge commits | ___ |
| Defects reopened within 14 days of merge | tracker | ___ |
| Reviewer minutes per pull request on "does it do what the issue said" | ask three reviewers | ___ |

## 2. Install (week 1)

`npx okproof init --agents --workflow --runner <yours>`, then write proof files for the next five issues ([criterion quality](criterion-quality.md)). Run `okproof lint` and `okproof doctor`. Keep the gate report-only.

## 3. Run (weeks 2 and 3)

- Every pull request gets the okproof comment. The owner records, per pull request: criteria count, verdicts, false alarms (a verdict the team disagrees with, and why), and time spent writing the proof file.
- Hold a 20-minute review at the end of week 2: which verdicts were wrong, which were useful.
- Turn the gate on for one directory or one team at the end of week 3 if false alarms are below the agreed limit.

## 4. Decide (week 4)

Re-measure the baseline measures on the pilot's pull requests and compare. Success criteria, agreed in advance (suggested):

- False-alarm rate under 10% of verdicts.
- At least one pull request in which the gate caught a real gap (an untested criterion, a skipped or assertionless test).
- Proof-file writing takes under 10 minutes per issue after the first week.
- The team would keep it on without the pilot owner.

Outcome: adopt, adopt with changes, or stop. Write down why on one page and send it to the okproof maintainers using the form in [adoption.md](adoption.md). With the team's consent a short case study can be published; without it, nothing is published.

## 5. Roles

| Role | Does |
| --- | --- |
| Sponsor | Agrees the success criteria and the decision |
| Pilot owner | Runs the weekly measures and the review |
| Reviewers | Say whether verdicts match their judgement |
| okproof maintainer | Fixes the bugs the pilot finds; the promises are in [adoption.md](adoption.md) |
