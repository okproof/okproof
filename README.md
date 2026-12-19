<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img src="docs/assets/logo-light.svg" alt="okproof" width="300">
  </picture>
  <br><br>
  <b>An auditor that tries to disprove "done".</b><br>
  Every acceptance criterion is proven by a passing test, or reported as unproven.<br><br>
  <a href="https://okproof.github.io/okproof/">Docs</a> ·
  <a href="#quick-start-30-seconds">Quick start</a> ·
  <a href="WHY.md">Why</a> ·
  <a href="https://github.com/okproof/okproof/discussions">Discussions</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="SECURITY.md">Security</a>
</p>

# okproof

**Your agent says it's done. okproof proves it, criterion by criterion.**

[![CI](https://github.com/okproof/okproof/actions/workflows/ci.yml/badge.svg)](https://github.com/okproof/okproof/actions/workflows/ci.yml)
[![CodeQL](https://github.com/okproof/okproof/actions/workflows/codeql.yml/badge.svg)](https://github.com/okproof/okproof/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/okproof/okproof/badge)](https://scorecard.dev/viewer/?uri=github.com/okproof/okproof)
[![npm version](https://img.shields.io/npm/v/okproof.svg)](https://www.npmjs.com/package/okproof)
[![License](https://img.shields.io/github/license/okproof/okproof.svg)](LICENSE)
[![npm downloads/week](https://img.shields.io/npm/dw/okproof)](https://www.npmjs.com/package/okproof)
[![npm downloads total](https://img.shields.io/npm/dt/okproof)](https://npm-stat.com/charts.html?package=okproof)
[![GitHub stars](https://img.shields.io/github/stars/okproof/okproof?style=social)](https://github.com/okproof/okproof)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17307/badge)](https://www.bestpractices.dev/projects/17307)
[![Status: pre-1.0](https://img.shields.io/badge/status-pre--1.0-orange.svg)](#project)

![okproof demo: an agent says done 5/5, okproof reports 3 met, 1 failed, 1 untested](docs/assets/demo.svg)

> Browser agents act. Test frameworks run. CI reports. **okproof proves.**
> [Why okproof](WHY.md) · [Project](#project) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

okproof checks a pull request against the acceptance criteria in its issue and fails the merge check until each one is backed by a passing test. It is for teams that let coding agents (or people) open pull requests and want evidence, not a claim, that the work does what the issue asked.

Docs: [okproof.github.io/okproof](https://okproof.github.io/okproof/)

### What we are building toward

An agent saying "done" should never be enough to merge. The aim is an auditor
that tries to **disprove** done: every criterion in the issue either has
evidence behind it or is reported as unproven, with no model's opinion in the
verdict.

- **Today:** proof files, a ledger and a merge gate; Playwright, JUnit and CTRF
  ingest; weak-test detection; differential proof and a revert check; an MCP
  server so agents can check their own work; signed ledgers from the Action.
- **Also built:** TRX, TAP, Cucumber, Jest and Allure results; SARIF output; a
  static proof page with history (`okproof page`); "Harden" (`okproof harden`);
  holdout criteria; red-first proof; signed manual evidence.
- **Next and later:** live issue readers for GitLab, Jira and Linear, and Firefox
  and WebKit in the driver ([docs/ROADMAP.md](docs/ROADMAP.md)).

The full, ordered list is in the [roadmap](#project). Reviewers and contributors
are wanted: see [CONTRIBUTING](CONTRIBUTING.md) and
[reviewers wanted](docs/reviewers-wanted.md).

"Proves" is the promise; here is exactly what is checked. okproof compares a
pull request with the acceptance criteria in its issue. The criteria go in a
proof file in the repo. Tests claim criteria by tag. The run ends with a ledger
that marks each criterion **met**, **failed**, **unproven** or **untested**. A
criterion is met only when a test tagged to it passed and, as far as okproof can
tell, made a real assertion. That judgement rests on the assertion counts your
runner reports and on okproof's own static lint of the test source, which is a
heuristic (see [Weak and unrelated tests](docs/weak-tests.md#weak-and-unrelated-tests)): it
catches the common empty and trivial assertions, not every way to fool a test.
Untested, flaky and assertion-less tests never count. If you run the optional
verifier, a bug it finds counts only when it reproduces on a model-free replay.
okproof does not judge whether a test is a *good* test, and committed ledgers are
not signed. The Action can sign the ledgers it builds in CI (`attest: true`, see
[Signed ledgers](docs/github-action.md#signed-ledgers)); that proves which workflow wrote them, not that the tests are good.

okproof doesn't run your tests. It works with **Playwright Test** directly, and
with **any runner that writes JUnit XML**: Jest, Vitest, pytest, JUnit,
Cypress, Go and more. It has no runtime dependencies.

## Quick start (30 seconds)

```bash
npx okproof init --agents --workflow --runner playwright
```

That one command, in your repo:

- creates `.okproof/` with an example proof file (use `--issue 142 --title "Pro upgrade"` for a real one);
- writes `.github/workflows/okproof.yml`: it runs your tests with a JUnit reporter, then `okproof/okproof` ingests the results and gates the merge (`--runner` is one of `playwright`, `junit`, `ctrf`, `vitest`, `jest`, `pytest`). In a published release the Action is pinned to the release's full commit SHA with the version in a comment; a build that does not know its commit writes `@v0` plus a comment telling you to pin (see [Pin the Action by commit SHA](docs/github-action.md#pin-the-action-by-commit-sha));
- teaches coding agents the loop: it adds an okproof section to `AGENTS.md` and `CLAUDE.md`, copies the skill to `.claude/skills/okproof/SKILL.md`, and adds the okproof server to `.mcp.json` without touching your other servers. Everything `init` writes that runs okproof names the exact version (`npx -y okproof@<version> mcp`, `npx okproof@<version> gate`), so an agent session never runs whatever the registry serves that day.
- with `--hooks` (not part of the one command above) it also writes Claude Code hooks that block an agent from finishing while the gate fails and from editing `.okproof/` ([docs/agent-hooks.md](docs/agent-hooks.md)).

Then edit the proof file, tag your tests with `[okproof:<id>]`, and push. The
pull request gets one okproof comment, and the check fails until every criterion
is met. `init` never overwrites a file; it prints what it skipped. Run it again
and nothing changes.

## How okproof thinks

okproof is an auditor that tries to **disprove** "done", not to confirm it.
"Done" stands only if the audit fails to knock it down. The principles (more in
[WHY.md](WHY.md)):

1. **The criterion is the unit, not the test.** Verdicts are per acceptance criterion.
2. **Silence counts against you.** Untested, flaky, assertion-less or untagged tests are not met.
3. **The auditor is never the author.** An independent verifier attacks; only model-free replay-confirmed bugs count.
4. **Graded evidence, not pass/fail.** Evidence levels: E0 claimed, E1 tagged test passed, E2 real relevant assertion, E3 survived adversarial attack, E4 verified in CI from the base branch (all shipped; see Evidence levels). An optional Sigstore attestation of the ledgers is separate: see [Signed ledgers](docs/github-action.md#signed-ledgers).
5. **Neutral across vendors.** It audits runs from any agent or runner through open JUnit and CTRF formats.

## Works with

Write JUnit XML (or CTRF JSON), then `npx okproof ingest <file>`.

| Runner | Reporter flag | Then |
| --- | --- | --- |
| Playwright | `npx playwright test --reporter=junit` (set `PLAYWRIGHT_JUNIT_OUTPUT_NAME=junit.xml`). Playwright's JUnit file shows a test that passed on retry as a plain pass, so use the okproof reporter or CTRF if you need **flaky** to be detected. | `npx okproof ingest junit.xml` |
| Vitest | `npx vitest run --reporter=junit --outputFile=junit.xml` | `npx okproof ingest junit.xml` |
| Jest | `npx jest --reporters=default --reporters=jest-junit` (needs `jest-junit`) | `npx okproof ingest junit.xml` |
| pytest | `python -m pytest --junitxml=junit.xml` | `npx okproof ingest junit.xml` |
| Cypress | `npx cypress run --reporter junit --reporter-options mochaFile=results/junit-[hash].xml` (one file per spec) | `npx okproof ingest --results 'results/*.xml'` |
| Go | `gotestsum --junitfile junit.xml ./...` (needs gotestsum) | `npx okproof ingest junit.xml` |
| Anything with CTRF | a CTRF reporter writing `ctrf-report.json` | `npx okproof ingest ctrf-report.json` |

How okproof knows a test made an assertion differs by input: see [What counts as an assertion, runner by runner](docs/assertion-proof.md).

## Install

```bash
npm i -D okproof
npx okproof check
```

okproof has no runtime dependencies. The core (proof files, ledger, gate,
ingest, MCP server, Playwright reporter) runs on Node 20 or later. The browser
driver and the verifier use Node's built-in WebSocket and need Node 22 or later;
on Node 20 they stop with a message that says so (`engines` can only say `>=20`).
The repository's CI runs the browser and verifier tests on Node 22 only.

## See it in action

An agent says "All 5 acceptance criteria are implemented and tested. Done."
okproof checks the claim against the criteria in the issue:

```text
  Agent says: Done (5/5)
  okproof: 3 met · 1 failed · 1 untested — NOT PROVEN
```

Three criteria pass in a real browser. One fails, and a verifier refutation is
confirmed by replaying it with no model. One has no test at all. The gate exits
1. Run it yourself with `npm run demo` (no API key needed), or read
[the demo](examples/demo/README.md) and its
[ledger](examples/demo/out/ledger-101.md).

| Before reload | After reload |
| --- | --- |
| ![Team notes with one note in the list](examples/demo/out/before-reload.png) | ![Team notes with an empty list after reload](examples/demo/out/after-reload.png) |

## Proof-first checks

An auditor should try to disprove "done", and silence is not proof. These checks, all deterministic and model-free, cover the ways a green run can still be wrong. Details, limits and schemas: [docs/proof-first.md](docs/proof-first.md).

- **Partial runs.** A results file with fewer testcases than `--baseline`, an abort marker, a summary that disagrees with its testcases, or a truncated end makes uncovered criteria `partial` (never a pass), and a test cut off at the end of the file is not trusted.
- **Wrong build.** `--expect-commit <sha>` (the Action sets it by default; `--expect-url` optional): results recorded against another commit, or none, make every criterion `wrong-build`. Have your test run write `okproof.commit` into its report (JUnit property, or CTRF `extra.commit`); the `GITHUB_SHA` fallback only shows where okproof ran.
- **Decision header.** The ledger and PR comment open with counts, the one blocking reason, and the criteria that still need a live check after deploy (met at E1/E2 only).
- **Root-cause variants.** A confirmed failure is re-run with varied input, repeats, reload, back and forward, 375px and offline-then-online. The repro file records `variants`; `verify --replay-only --variants` calls a fix **narrow** if the exact example passes but variants still fail. `--no-variants` skips it.
- **Sequence checks.** `n-records` (the second record must not overwrite the first), `two-actors` (two independent browser contexts: no lost data, no leaked values) and `in-app-navigation`, run when a criterion's words match. `--no-sequences` skips them.
- **`okproof verify-findings <file>`** checks review findings against the code: confirmed, fixed, false-positive-suspect, outside-scope or unverified. Exit 1 on a confirmed blocking finding. [docs/review-findings.md](docs/review-findings.md)
- **`okproof brief-check <brief.md>`** compares a brief's must/never/always/shall rules with the criteria: uncovered rules (warnings, errors with `--strict`) and contradictions (exit 1). Keyword-based and English-only.

## Documentation

The README is the short version. The reference pages:

| Topic | Page |
| --- | --- |
| Proof files, tags, the ledger and the merge gate | [docs/proof-files-and-gate.md](docs/proof-files-and-gate.md) |
| Runners, several results files, flaky tests, JSON output, check run | [docs/results-and-runners.md](docs/results-and-runners.md) |
| Evidence levels E0 to E4 | [docs/evidence-levels.md](docs/evidence-levels.md) |
| Weak and unrelated tests, `okproof lint` | [docs/weak-tests.md](docs/weak-tests.md) |
| Differential proof, revert check, mutation mode | [docs/differential-and-revert.md](docs/differential-and-revert.md) |
| Reviewing a pull request, keeping criteria in sync with the issue | [docs/reviewing-and-sync.md](docs/reviewing-and-sync.md) |
| The GitHub Action, pinning, signed ledgers, fork pull requests | [docs/github-action.md](docs/github-action.md) |
| Browser driver and verifier | [docs/verifier.md](docs/verifier.md) |
| What the gate trusts, and its known limits | [docs/trust.md](docs/trust.md), [docs/known-limits.md](docs/known-limits.md) |
| Split-trust workflow template for untrusted pull requests | [docs/split-trust.md](docs/split-trust.md) |
| Writing criteria that can be proven | [docs/criterion-quality.md](docs/criterion-quality.md) |
| What assertion counts mean per runner (compatibility matrix) | [docs/assertion-proof.md](docs/assertion-proof.md) |
| What `verify` sends to a model | [docs/privacy.md](docs/privacy.md) |
| Adopting: checklist, pilot plan, SBOM and licences, succession | [docs/adopter-checklist.md](docs/adopter-checklist.md), [docs/pilot-plan.md](docs/pilot-plan.md), [docs/sbom-and-licences.md](docs/sbom-and-licences.md), [docs/succession.md](docs/succession.md) |
| Draft specification of the acceptance proof record | [docs/spec/acceptance-proof-record.md](docs/spec/acceptance-proof-record.md) |
| Every environment variable | [docs/environment.md](docs/environment.md) |
| Recipes (Playwright, CTRF, JUnit producers) | [docs/recipes/](docs/recipes/README.md) |
| All open points and their status | [docs/open-points-status.md](docs/open-points-status.md) |

## Use with coding agents

`okproof mcp` runs an MCP server over stdio (no dependencies) so Claude Code,
Cursor and Codex can check the definition of done before they claim a task is
finished. For Claude Code, add this to `.mcp.json`:

```json
{ "mcpServers": { "okproof": { "command": "npx", "args": ["-y", "okproof@0.5.0", "mcp"] } } }
```

Tools (all take an optional `dir`, default `.okproof`, which must stay inside the
working directory):

- `okproof_criteria` lists criteria and the `[okproof:<issue>.<n>]` tag for each test title.
- `okproof_status` says "Done" or "Not done" and lists the unmet criteria. Call it before saying a task is finished.
- `okproof_ingest_junit` builds ledgers from a JUnit XML report.
- `okproof_lint` finds tagged tests with no assertion or only trivial ones, tests that never mention their criterion ("possibly unrelated"; `okproof_lint` itself only warns, `strictRelevance` makes it fail), dangling tags and untested criteria. `okproof_status` reports criteria whose tests passed without asserting as unproven and names the tests.
- `okproof_add_criterion` appends a criterion. Through this server agents can add criteria but not remove or edit them; that limit covers the MCP tools only, not direct file edits (see CODEOWNERS below).
- `okproof_suggest` ranks existing untagged tests for each untested criterion (advisory; a similar name is not proof).
- `okproof_explain` (read-only) takes a criterion id such as `142.3` and optional `results` file(s), and returns what `okproof explain` prints: which tests claim it, what each did and why it is in its state.
- `okproof_verify_findings` checks review findings against the code with no model: confirmed, fixed, false-positive-suspect, outside-scope or unverified.

`skills/okproof/SKILL.md` is a Claude Code skill that tells agents to follow this
loop. `okproof init --agents` copies it to `.claude/skills/okproof/SKILL.md`.

A skill is a request, not a rule. To enforce the loop in Claude Code, run `okproof init --hooks`: it writes a
`Stop` hook that blocks the agent from finishing while `okproof gate` fails (it never blocks twice in a row) and a
`PreToolUse` hook that blocks `Edit`, `Write` and `MultiEdit` on files under `.okproof/` (set
`OKPROOF_ALLOW_PROOF_EDIT=1` to allow it). It merges into an existing `.claude/settings.json` only with `--yes`,
keeps your own hooks, and does nothing on a second run. The hooks do not cover shell commands that edit files, so
they are not a security boundary; [docs/agent-hooks.md](docs/agent-hooks.md) has the limits and how to remove them.

`okproof init --agents` also appends this section (marked `<!-- okproof -->` so
it is added once) to `AGENTS.md` and `CLAUDE.md`. You can paste it by hand:

```md
<!-- okproof -->
## okproof: definition of done

This repo checks work against acceptance criteria in `.okproof/<issue>.md`.

1. Read `.okproof/<issue>.md` before you start. Each criterion has an id such as `142.1`.
2. Tag every test that covers a criterion with `[okproof:<id>]` in its title, for example
   `test('member can upgrade [okproof:142.1]', ...)`.
3. Run the tests, then `npx okproof@0.5.0 ingest <results>` (JUnit XML or CTRF JSON) and
   `npx okproof@0.5.0 gate` (or call the MCP tool `okproof_status`). Keep working until it says proven.
4. Never edit or remove existing criteria without telling the user exactly what you changed and why.
5. Add a real assertion to every tagged test. Untested, flaky and assertion-less tests never count.
```

An agent with file access can still edit `.okproof/*.md`. To stop that, protect
the folder with CODEOWNERS (for example `/.okproof/ @your-team`) and require
review, so criteria cannot change without a person approving.

## Project

**Status.** Shipped: proof files, ledger, merge gate, PR comment, Playwright
reporter, JUnit and CTRF ingest, weak-test check, `lint`, issue sync, MCP server,
`init`, own Chrome driver, and the verifier with model-free replay. The
verifier's Anthropic adapter is tested against a fake client only, not the live
API.

**Roadmap.** Ordered by priority; dates are intentions, not promises. Open an
issue to argue for a change. The longer version is [docs/ROADMAP.md](docs/ROADMAP.md); design decisions are recorded in [docs/adr/](docs/adr/).

**Reference.** Every `OKPROOF_*` environment variable: [docs/environment.md](docs/environment.md). Editors: [docs/editor-integration.md](docs/editor-integration.md). Reproducible demo of a blocked agent: [examples/agent-demo](examples/agent-demo).

- Next and later: see [docs/ROADMAP.md](docs/ROADMAP.md) (live issue readers,
  Firefox and WebKit in the driver, a cross-pull-request dashboard).

**Non-goals.** Replacing your test runner or browser library, a browser-agent
platform, visual diffing, load testing, monitoring, and grading pull requests
with a model's opinion. See [WHY.md](WHY.md) for principles.

**Maintenance and support.** okproof is maintained independently. There is no guaranteed response time and no SLA:
issues and pull requests are looked at when time allows. Ask "how do I...?" questions in Discussions so Issues stay
about reproducible bugs. The scope is what this README describes, and a request outside it may be closed to keep the
project maintainable. Bug fixes are welcome; open an issue to agree the design before a large change. An issue labelled
`needs-info` that gets no reply for 30 days is marked stale and closed 14 days later
([`stale.yml`](.github/workflows/stale.yml)); anyone can reopen it by adding the details. Support routes are in
[SUPPORT.md](SUPPORT.md) and security reports go through [SECURITY.md](SECURITY.md).

**Who decides.** The maintainer and project lead is Rudra Kumar Pandey
([@hexrkp](https://github.com/hexrkp)). Small changes: a pull request with
passing checks and maintainer approval. Larger changes (new commands, file
formats, anything touching the principles in [WHY.md](WHY.md)): open an issue
with a short proposal first and leave it open at least 5 days; the maintainer
decides if there is no agreement and writes down why. Committers may be added
later and are listed in [CODEOWNERS](.github/CODEOWNERS).

**Compatibility.** The proof file format and ledger JSON are public interfaces;
breaking them needs a major version and a migration note. Until 1.0, minor
versions may break APIs, and the [changelog](CHANGELOG.md) says how.

**Releases.** Cut from `main` by the release workflow only, each npm version
with a provenance attestation linking it to the commit and workflow run. Builds
from anywhere else are not official releases. See [RELEASING.md](RELEASING.md). To check that a release is the
official one, or what to do about a copy that claims to be okproof, see [docs/provenance.md](docs/provenance.md).

## Cite

If okproof helps your research or writing, cite it with the metadata in [CITATION.cff](CITATION.cff); GitHub shows a "Cite this repository" button from it.

## License

Apache-2.0 for this package. Copyright © 2026 Rudra Kumar Pandey and
contributors. "okproof" is a trademark of its author; see
[TRADEMARK.md](TRADEMARK.md). Contributions are made under the
[CLA](CLA.md) and signed off under the DCO (see [CONTRIBUTING.md](CONTRIBUTING.md)).
