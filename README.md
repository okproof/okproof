<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/evidence-gate/logo-dark.svg">
    <img src="docs/assets/evidence-gate/logo-light.svg" alt="okproof" width="320">
  </picture>
</p>

# okproof

**From acceptance criteria to test evidence. Know what's done before you merge.**

[![npm](https://img.shields.io/npm/v/okproof.svg)](https://www.npmjs.com/package/okproof)
[![CI](https://github.com/okproof/okproof/actions/workflows/ci.yml/badge.svg)](https://github.com/okproof/okproof/actions/workflows/ci.yml)
[![Apache-2.0](https://img.shields.io/github/license/okproof/okproof.svg)](LICENSE)

[Quick start](#quick-start) · [Features](#what-makes-okproof-useful) · [Runners](#works-with) · [CI and agents](#use-with-coding-agents) · [Documentation](#documentation)

okproof is an open-source acceptance-evidence gate for software teams and coding agents. It connects each requirement to the tests that claim it, reads your runner's results, and explains what is met, failed or still missing. Keep your test runner and workflow: okproof adds a criterion-level decision on top.

## See it in action

![Demo of okproof: five criteria claimed done, three met, one failed and one untested](docs/assets/demo.svg)

In the included notes-app demo, all five requirements are claimed complete. The evidence says **NOT DONE: 3 met, 1 failed, 1 untested**. A note is lost after reloading; exporting a note has no test. The gate exits 1, which can block a merge when CI requires it.

[Run the reproducible demo](examples/demo/README.md) · [Inspect the actual ledger](examples/demo/out/ledger-101.md)

This demo contains intentional defects and a scripted agent/verifier; it is neither a customer result nor an AI benchmark.

<a name="quick-start-30-seconds"></a>

## Quick start

**Try your first proof locally, without a browser or external service.** The example uses Node's built-in test runner and the published npm package **0.5.0**. Use Node.js 22+ for this walkthrough; the core CLI supports Node 20+.

### 1. Install and initialize

```bash
mkdir okproof-first-proof
cd okproof-first-proof
npm init -y
npm i -D okproof@0.5.0
npx okproof init --issue 142 --title "Toy palette" --runner junit
```

### 2. Define what done means

Replace `.okproof/142.md` with this proof file. Remove the generated `{placeholder}` marker and example checklist.

```markdown
## #142 Toy palette
- [ ] {#blue} The palette includes blue
```

The stable criterion ID is `142.blue`. Run `npx okproof check` to list the tags.

### 3. Run a real tagged test

Create `tests/palette.test.mjs` (create the `tests` folder first):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

const palette = ['red', 'blue'];

test('The palette includes blue [okproof:142.blue]', () => {
  assert.ok(palette.includes('blue'));
});
```

Run the test and gate its evidence:

```bash
node --test --test-reporter=junit tests/palette.test.mjs > junit.xml
npx okproof gate --results junit.xml --require-issues 142 --strict-assertions --lint
```

```text
#142: 1/1 criteria met
```

The Node JUnit report does not contain a runtime assertion count. Here `--lint` reads the tagged test source to supply assertion evidence under strict mode. It is a heuristic, not a measurement of assertions executed.

> [!TIP]
> Try removing the criterion tag or changing `blue` in the palette to `green`. Re-run the test and gate even when the test command fails. The gate must exit 1 for the untested or failed criterion. Restore the test before continuing.

### 4. Open your first proof report

The gate evaluates fresh results without persisting a ledger. Save the local ledger and render the report:

```bash
npx okproof ingest junit.xml --strict-assertions --lint
npx okproof report --out proof.html .okproof
```

Open `proof.html` in your browser. It is a local report, not a CI attestation. For an existing Playwright project, follow the [retry-aware reporter recipe](docs/recipes/playwright.md) or see [the proof-file workflow](docs/proof-files-and-gate.md) instead.

## How it works

```mermaid
flowchart LR
  A["Acceptance criteria"] --> B["Proof file"]
  B --> C["Tagged tests"]
  C --> D["Runner results"]
  B --> E{"okproof gate"}
  D --> E
  E -->|Met| F["Ready for review"]
  E -->|Not met| G["Blocked with reasons"]
```

| Step | What okproof uses |
| --- | --- |
| Define | A version-controlled Markdown proof file, one issue per file |
| Link | Stable criterion IDs in test titles or supported attachments |
| Evaluate | Fresh reports from your existing test runner |
| Review | Criterion verdicts, evidence levels, explanations and a ledger |

<a name="what-proven-means-exactly"></a>
<a name="evidence-levels"></a>

> [!IMPORTANT]
> A passing gate is not a guarantee that a test is good or that the software is correct. For automated evidence, every claiming test not set aside by quarantine must pass cleanly, and at least one must qualify under the assertion policy. Strict mode rejects unknown assertion counts unless supported source lint supplies evidence; the CLI compatibility default can accept unknown counts. Known-zero counts cannot supply assertion evidence. Manual evidence is a separate explicit opt-in. See the [trust model](docs/trust.md), [evidence levels](docs/evidence-levels.md) and [known limits](docs/known-limits.md).

<a name="how-okproof-thinks"></a>
<a name="where-okproof-fits"></a>
<a name="proof-first-checks"></a>

## What makes okproof useful?

| Capability | What you get |
| --- | --- |
| Acceptance proof | Each criterion gets a verdict, rather than a single green test count. |
| Evidence quality | Weak, missing, failed, flaky and incomplete evidence stay distinguishable; correctness depends on the report and configured checks. |
| Stronger verification | Optional differential, revert and browser-verifier checks challenge claims with additional evidence. |
| CI integration | Rebuild verdicts from the job's results, publish a PR summary and require the gate check before merge. |
| Agent workflow | Read requirements and unmet criteria through MCP; use the gate independently of the agent. |

[Explore evidence levels](docs/evidence-levels.md) · [See exactly what the gate trusts](docs/trust.md)

## Works with

| Runner or report | Start here |
| --- | --- |
| Node's native test runner | JUnit with supported source lint; use the quick start above |
| Playwright | [okproof reporter or JUnit](docs/recipes/playwright.md); prefer retry-aware data |
| Vitest, Jest, pytest, Cypress, Go and other JUnit producers | [JUnit recipe](docs/recipes/e2e-junit.md) |
| CTRF reporters | [CTRF recipe](docs/recipes/ctrf.md) |
| TRX, TAP, Cucumber JSON, Jest JSON, Allure and Playwright JSON | [Supported result formats](docs/results-formats.md) |

A plain JUnit report can hide Playwright retries. Choose the native reporter or an appropriate CTRF reporter when distinguishing retry passes matters. See [runner-specific assertion evidence](docs/assertion-proof.md).

## CI integration

Generate a starter workflow in your existing project. Select your runner and reuse the issue number of your existing proof file. For example, for an existing Playwright project using proof 142:

```bash
npx okproof init --issue 142 --title "Toy palette" --workflow --runner playwright
```

Review and adapt the generated workflow to your test setup. Gate the results from that job, protect proof files and the workflow with CODEOWNERS and required reviews, then configure the appropriate check as required. The CLI's local ledger is not trusted CI evidence; never use a committed ledger as proof of the current run.

[GitHub Action setup](docs/github-action.md) · [Fork pull requests](docs/fork-pull-requests.md) · [Trust model](docs/trust.md)

## Use with coding agents

Use MCP to inspect criteria and their evidence, and independently use CI to enforce the gate. Example stdio server configuration for a compatible client:

```json
{
  "mcpServers": {
    "okproof": {
      "command": "npx",
      "args": ["-y", "okproof@0.5.0", "mcp"]
    }
  }
}
```

Prefer a fresh `okproof gate --results <report> --strict-assertions` (add `--lint` when supported source lint supplies missing counts). An ingested ledger is useful for local reports and hooks, but is not a replacement for fresh results in CI. `init --agents` scaffolds agent guidance; the optional Claude Code hooks give local feedback, not a security boundary.

<a name="okproof-definition-of-done"></a>

<details>
<summary>Definition of done: copy into AGENTS.md or CLAUDE.md</summary>

```markdown
<!-- okproof -->
## okproof: definition of done

This repo checks work against acceptance criteria in `.okproof/<issue>.md`.

1. Read `.okproof/<issue>.md` before you start. Each criterion has an id such as `142.1`.
2. Tag every test that covers a criterion with `[okproof:<id>]` in its title, for example
   `test('member changes the theme [okproof:142.1]', ...)`.
3. Run the tests, then `npx okproof@0.5.0 ingest <results>` (JUnit XML or CTRF JSON) and
   `npx okproof@0.5.0 gate` (or call the MCP tool `okproof_status`). Keep working until it says proven.
4. Never edit or remove existing criteria without telling the user exactly what you changed and why.
5. Add a real assertion to every tagged test. Untested, flaky and assertion-less tests never count.
```

</details>

[Agent integrations and tool guidance](docs/agent-platforms.md) · [Claude Code hooks](docs/agent-hooks.md)

## Documentation

| I want to… | Read this |
| --- | --- |
| Define and tag acceptance criteria | [Proof files and the gate](docs/proof-files-and-gate.md) |
| Connect my test runner | [Runner recipes](docs/recipes/README.md) |
| Understand E0–E4 and weak assertions | [Evidence levels](docs/evidence-levels.md) · [Assertion proof](docs/assertion-proof.md) |
| Challenge a passing claim | [Differential and revert checks](docs/differential-and-revert.md) · [Browser verifier](docs/verifier.md) |
| Enforce acceptance with CI or coding agents | [GitHub Action](docs/github-action.md) · [Agent integrations](docs/agent-platforms.md) |
| Assess readiness and tradeoffs | [Adoption guide](docs/adoption.md) · [Trust model](docs/trust.md) · [Known limits](docs/known-limits.md) |

[**Browse all documentation**](docs/README.md) · [Web documentation](https://okproof.github.io/okproof/) · [Roadmap](docs/ROADMAP.md)

<a name="install"></a>
<a name="what-we-are-building-toward"></a>

## Project

The examples use published npm **0.5.0**. `main` also documents development features that may not yet be released. Check the installed version and [releases](https://github.com/okproof/okproof/releases) before using newer commands, including `draft`, `coverage-diff` and `export`. The core CLI and MCP require Node 20+; the browser driver and verifier require Node 22+. No runtime dependencies. okproof is pre-1.0; minor versions may break APIs.

[Good first issues](docs/good-first-issues.md) · [Contributing](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Security](SECURITY.md) · [Release provenance](docs/provenance.md)

<a name="cite"></a>
<a name="license"></a>

---

[Apache-2.0](LICENSE) · [Trademark](TRADEMARK.md) · [Citation metadata](CITATION.cff) · [Changelog](CHANGELOG.md)
