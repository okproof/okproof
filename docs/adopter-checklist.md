# Adopter due-diligence checklist

For a security or platform team deciding whether to run okproof in CI. Each line is something you can verify yourself; the right-hand column says how.

| # | Check | How to verify |
| --- | --- | --- |
| 1 | You run the Action pinned to a full commit SHA, not `@v0` | `uses: okproof/okproof@<40 hex> # vX.Y.Z` in the workflow; the `v0` tag moves on every release ([GitHub Action](github-action.md#pin-the-action-by-commit-sha)) |
| 2 | The Action uses the published, attested package, not a source build | `runtime: published` (the default); the install step runs `npm audit signatures` ([provenance.md](provenance.md)). The package itself is pinned by exact version, not by commit SHA |
| 3 | `.okproof/`, `quarantine.json`, `.github/` and `action.yml` are under CODEOWNERS with required review | `.github/CODEOWNERS` in your repository; the ruleset rule "Require review from Code Owners" |
| 4 | The gate is a required status check, and the name matches your ruleset | `okproof doctor --check <job name>` |
| 5 | Pull requests from people you do not trust use the split-trust pair | [split-trust.md](split-trust.md) |
| 6 | Override labels (`okproof-criteria-change`, `okproof-test-change`) can be applied only by reviewers you trust | Repository label permissions; they are soft controls |
| 7 | Ledgers are rebuilt in CI, not committed | `okproof doctor` warns; [trust.md](trust.md) |
| 8 | You know what the model verifier sends, if you use it | [privacy.md](privacy.md) |
| 9 | You generate your own SBOM for the install and keep a licence allowlist | [sbom-and-licences.md](sbom-and-licences.md): okproof has no runtime dependencies, so its SBOM is one package |
| 10 | Your counsel has read the CLA and the Apache-2.0 licence | [CLA.md](../CLA.md), [LICENSE](../LICENSE); counsel review of the CLA is on the maintainer's list |
| 11 | You know who maintains it and what happens if they stop | [maintainers.md](maintainers.md), [succession.md](succession.md): one maintainer today |
| 12 | A vulnerability report path with response targets exists | [SECURITY.md](../SECURITY.md) |
| 13 | You accept pre-1.0 stability: formats and the CLI may change | [deprecation policy](../RELEASING.md#deprecation-policy), [CHANGELOG](../CHANGELOG.md) |
| 14 | The release you run is the official one | [provenance.md](provenance.md) |

Fit, not just safety: okproof proves that criteria are backed by passing, asserting tests. It does not judge whether the tests are good ([weak tests](weak-tests.md), [trust.md](trust.md)). Decide whether that is the guarantee you need.
