# Reviewers wanted

Independent review helps okproof see risks the maintainer might miss. Review
feedback is welcome even if you do not have repository access. It does not
substitute for [maintainer approval](maintainers.md#who-may-approve-a-merge).

## What a reviewer can do

- **Review pull requests.** Point out a specific concern or share what you checked and what you could not verify.
- **Attack the gate.** Try to make `okproof gate` say "proven" for a criterion that did not pass. That is the project's core claim; a working attack is a high-value report (private, per [SECURITY.md](../SECURITY.md), if it is exploitable).
- **Attack the weak-test lint.** Write a tagged test that asserts nothing real but is not flagged. Report exploitable gate bypasses privately under SECURITY.md; ordinary lint gaps are bugs.
- **Read the supply chain.** Workflows, release process, ruleset: [RELEASING.md](../RELEASING.md), `.github/workflows/`, `scripts/apply-rulesets.ps1`.

## Reviewer checklist

Copy this into your review.

- [ ] I read the change and the tests, not only the description.
- [ ] I read trusted CI results; never execute untrusted PR code. In a trusted, authorized isolated checkout, run `npm ci --ignore-scripts` and `npm test`; report any skips.
- [ ] The change does one thing and says what and why.
- [ ] There is a test that fails without the change.
- [ ] Untested, flaky, skipped and recorded-zero tests do not supply proof; unknown counts are not measured assertions.
- [ ] No new runtime dependency, no `RegExp` built from input, no secrets or tokens in code, tests or logs.
- [ ] Docs and the "Unreleased" changelog entry match what the code does, with nothing described as shipped that is not.
- [ ] I could not find a way for an author (human or agent) to make this pass without doing the work, or I describe how.
- [ ] I am not the author and I am not a maintainer.

## What you get

The project credits contributions in the changelog or advisories where
appropriate. You can also suggest changes to the review process. Reviewing
regularly does not automatically grant merge authority or repository access.

Contributions follow [CONTRIBUTING.md](../CONTRIBUTING.md) and the [Code of Conduct](../CODE_OF_CONDUCT.md). Reviewing
does not require signing the CLA; contributing code does.
