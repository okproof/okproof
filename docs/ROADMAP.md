# Roadmap

Intentions in priority order, not promises. The live discussion is in the issue tracker; open an issue to argue for a change. A change to a decision recorded in [adr/](adr/) needs a new ADR. What is already built, item by item, is in [open-points-status.md](open-points-status.md).

## Now (0.x hardening)

- Keep the gate honest: forged or stale evidence must never lift a criterion.
- One argument parser and command table for every command (strict flags exist on `check` and `verify`).
- Publish the launchers (PyPI, crates.io, container image) from CI; they are built on every pull request.
- Register npm trusted publishing, so no long-lived token exists (the release workflow is ready).

## Next

- Live issue readers for GitLab, Bitbucket, Jira and Linear (file exports are read today).
- A published benchmark of the verifier, with opt-in live-API tests.
- Conformance fixtures for the proof record specification ([spec/](spec/acceptance-proof-record.md)).
- A criterion-quality lint; a status badge for adopter repositories.

## Later, not built

- Firefox and WebKit in the driver ([browser-engines.md](browser-engines.md)).
- A cross-pull-request dashboard (a static proof page exists: `okproof page`).
- Per-criterion mutation scores; non-functional criteria (latency, accessibility count, bundle size); multi-repository criteria.

## Toward 1.0

1.0 means the file formats (proof file, ledger, JSON output) are frozen with a deprecation window of at least two minor releases, the public API in `src/index.ts` is trimmed to what is documented, and at least one independent reviewer has been through the security-relevant code. Until then, expect minor versions to change behaviour; every change is in [CHANGELOG.md](../CHANGELOG.md), with a Breaking heading when it breaks something.

## Not planned

Replacing your test runner, a browser-agent platform, visual diffing, load testing, monitoring, grading with a model's opinion. See [../WHY.md](../WHY.md).
