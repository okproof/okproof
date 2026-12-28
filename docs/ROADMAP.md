# Roadmap

Plans, not promises. See [v1 readiness #451](https://github.com/okproof/okproof/issues/451) and the [incremental milestones](https://github.com/okproof/okproof/milestones). Discuss changes in issues; [adr/](adr/) changes need a new ADR. Delivered work: [changelog](../CHANGELOG.md).

## Now (v0.7.0 preparation)

- Keep the gate honest: forged or stale evidence must never lift a criterion.
- Unify argument parsing and command tables (strict flags exist on `check` and `verify`).
- Draft v1 [proof-record fixtures](spec/fixtures/README.md) and reader tests shipped by v0.6.2; improve conformance, not stability claims.
- npm trusted publishing worked for v0.6.2. CI builds/tests Python, Rust and Docker launchers; registry publication from CI remains planned.
- Verify v0.7.0 acceptance, diagnostics and compatibility before publication.

## Next

- Live issue readers for GitLab, Bitbucket, Jira and Linear (file exports are read today).
- A published verifier benchmark with opt-in live-API tests.
- A criterion-quality lint; a status badge for adopter repositories.

## Later, not built

- Firefox and WebKit in the driver ([browser-engines.md](browser-engines.md)).
- A cross-pull-request dashboard (a static proof page exists: `okproof page`).
- Per-criterion mutation scores; non-functional criteria (latency, accessibility count, bundle size); multi-repository criteria.

## Toward 1.0

No fixed date. Follow [release policy](../RELEASING.md): pre-v1 fixes are patches; new capabilities or breaking changes require a minor release. v1 stabilizes proof, ledger and JSON formats and documented exports. Require independent security review, migrations, at least two minor releases of deprecation, and exact candidate and package verification. Readiness, not patch count.

## Not planned

Replacing your test runner, a browser-agent platform, visual diffing, load testing, monitoring, grading with a model's opinion. See [../WHY.md](../WHY.md).
