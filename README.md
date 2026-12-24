<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/evidence-gate/logo-dark.svg">
    <img src="docs/assets/evidence-gate/logo-light.svg" alt="okproof" width="300">
  </picture>
</p>

# okproof

**Your agent says it's done. okproof proves it, criterion by criterion.**

okproof is an open-source acceptance-proof gate for code written by people or AI agents. It connects issue requirements to test evidence and tells you exactly what is met, what failed, and what is still missing.

Keep your test runner. Add a proof file, tag your tests, and let CI decide whether the work is ready to merge.

[![CI](https://github.com/okproof/okproof/actions/workflows/ci.yml/badge.svg)](https://github.com/okproof/okproof/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/okproof.svg)](https://www.npmjs.com/package/okproof)
[![License](https://img.shields.io/github/license/okproof/okproof.svg)](LICENSE)

[**Quick start**](#quick-start) · [Run the demo](examples/demo/README.md) · [Documentation](https://okproof.github.io/okproof/) · [Contribute](CONTRIBUTING.md)

![Demo of okproof: five criteria claimed done, three met, one failed and one untested](docs/assets/demo.svg)

## See it in action

A demo agent claims all five requirements for a notes app are implemented and tested. The audit says otherwise:

**NOT DONE · 3 met · 1 failed · 1 untested**

| Acceptance criterion | Verdict |
| --- | --- |
| Add a note | ✅ Met |
| Reject notes over 140 characters | ✅ Met |
| Delete a note | ✅ Met |
| Preserve notes after reload | ❌ Failed |
| Export notes as a text file | ⚪ Untested |

The note disappears after reloading. A recorded verifier finding reproduces the failure in a fresh browser without a model. The export criterion has no test. The gate exits with code 1; configured as a required check, it blocks the merge.

This is a reproducible project demo, with intentional defects and a scripted agent/verifier, not a customer result or an AI benchmark. [Read the actual ledger](examples/demo/out/ledger-101.md) · [Run the demo](examples/demo/README.md)

## How it works

```mermaid
flowchart LR
  A["Issue criteria"] --> B["Proof file"]
  B --> C["Tagged tests"]
  C --> D["CI test results"]
  B --> E{"okproof gate"}
  D --> E
  E -->|All criteria met| F["Ready for review"]
  E -->|Missing or failed evidence| G["Blocked + reasons"]
```

<a name="what-proven-means-exactly"></a>
<a name="evidence-levels"></a>

"Proves" is the promise; here is what it means. A criterion is met only when a tagged test passed and, as far as okproof can tell, made a real assertion. Assertion and relevance checks are heuristic, not guarantees of correctness. A trusted CI gate requires CODEOWNERS plus required review for the proof files and workflow, and a protected source of test results. [Trust model](docs/trust.md) · [Evidence levels](docs/evidence-levels.md) · [Known limits](docs/known-limits.md)

<a name="quick-start-30-seconds"></a>

## Quick start

**Install and scaffold** in an existing Node.js repository with Playwright Test configured (Node 20+):

```bash
npm i -D okproof@0.5.0
npx okproof init --issue 142 --title "Color picker" --agents --workflow --runner playwright
```

This creates a proof file and a starter GitHub Actions workflow, and adds guidance for coding agents. It skips existing scaffold files and adds agent guidance without replacing unrelated content. Review the generated files and adapt the workflow to your test setup.

**1. Write your acceptance criteria** in `.okproof/142.md`. Replace the example checklist and remove `{placeholder}` from the heading. For example:

```markdown
## #142 Color picker

- [ ] {#blue} Selecting Blue displays the selected color
```

Run `npx okproof check` to list the tags for your criteria.

**2. Tag the test that proves the criterion.** Here's an illustrative Playwright test; adjust the routes and locators to your application.

```ts
import { test, expect } from '@playwright/test';

test('selecting Blue displays the selected color [okproof:142.blue]', async ({ page }) => {
  await page.goto('/palette');
  await page.getByRole('button', { name: 'Blue' }).click();
  await expect(page.getByRole('status')).toHaveText('Selected color: blue');
});
```

**3. Run your tests and check their evidence.**

```bash
PLAYWRIGHT_JUNIT_OUTPUT_NAME=junit.xml npx playwright test --reporter=junit
npx okproof gate --results junit.xml --require-issues 142 --strict-assertions --lint
```

The example assumes a POSIX shell and a complete test report; CI should run the gate even when tests fail. Playwright's JUnit report can hide retries, so use the okproof reporter or an appropriate CTRF report when retry detection matters. [Runner recipes](docs/recipes/README.md) · [GitHub Action setup](docs/github-action.md)

**4. Open an HTML proof report.** The local gate checks the results without writing a ledger. Run `ingest` to save the ledger, then render it:

```bash
npx okproof ingest junit.xml --strict-assertions --lint
npx okproof report --out proof.html .okproof
```

Open `proof.html` in your browser. This local report does not require a GitHub push and does not replace CI verification.

When you're ready to enforce the gate in CI, protect `.okproof/` and the workflow with CODEOWNERS and required reviews, then make the okproof check required for merging.

<a name="install"></a>

**Requirements:** Node 20+ for the core CLI and MCP server; Node 22+ for its browser driver and verifier. No runtime dependencies.

<a name="how-okproof-thinks"></a>
<a name="where-okproof-fits"></a>
<a name="proof-first-checks"></a>

## What makes okproof useful?

- **Criterion-level verdicts:** See which requirements still need tests, not just the number of tests that passed.
- **Runner-neutral:** Ingest test reports from the frameworks you already use.
- **Evidence checks:** Detect unsupported claims, weak tests, incomplete runs and wrong-build results where the configured checks and report data allow.
- **Stronger verification:** Use optional revert, mutation and replay checks to challenge false confidence.
- **CI enforcement:** Rebuild the ledger from CI's own results; optionally sign the resulting ledger.

[Assertion proof by runner](docs/assertion-proof.md)

## Works with

| Your runner | Supported report path |
| --- | --- |
| Playwright | okproof reporter, Playwright JSON, JUnit or CTRF |
| Vitest, Jest, pytest, Cypress, Go | JUnit or supported native results |
| Other runners | JUnit, CTRF, TRX, TAP, Cucumber JSON, Jest JSON or Allure |

See [supported results and runner setup](docs/results-and-runners.md) for format-specific requirements.

## Use with coding agents

The built-in MCP server tells agents which acceptance criteria are unmet and what needs attention. Configure it in a compatible client:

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

<a name="okproof-definition-of-done"></a>

With the GitHub Action configured, CI independently rechecks evidence before merging. MCP instructions aren't a security boundary; [enforce the agent workflow](docs/agent-platforms.md) and [protect proof files](docs/proof-files-and-gate.md).

<details>
<summary>Definition of done: copy into AGENTS.md or CLAUDE.md</summary>

```markdown
<!-- okproof -->
## okproof: definition of done

This repo checks work against acceptance criteria in `.okproof/<issue>.md`.

1. Read `.okproof/<issue>.md` before you start. Each criterion has an id such as `142.1`.
2. Tag every test that covers a criterion with `[okproof:<id>]` in its title, for example
   `test('member changes the theme [okproof:142.1]', ...)`.
3. Run the tests to a fresh JUnit XML or CTRF JSON report, then `npx okproof@0.5.0 gate --results <results>`.
   For read-only MCP status, call `okproof_status` with `{"results": "results.xml"}` (replace the path with one current report).
   Add `"json": true` if the installed tool schema offers `json`; otherwise read the text response.
   Re-run the tests and evaluate the new report after each fix; keep working until the current gate reports proven.
   Keep the project's strict assertion and other evidence settings; local status is not CI approval.
   Use `npx okproof@0.5.0 ingest <results>` only when you need a persisted ledger for a local HTML report, the Claude Code Stop hook, or another ledger-dependent workflow.
4. Never edit or remove existing criteria without telling the user exactly what you changed and why.
5. Add a real assertion to every tagged test. Untested, flaky and assertion-less tests never count.
```

</details>

## Documentation

| Start here | Go deeper |
| --- | --- |
| [Proof files and the gate](docs/proof-files-and-gate.md) | [Evidence levels](docs/evidence-levels.md) |
| [Runner recipes](docs/recipes/README.md) | [Weak tests](docs/weak-tests.md) |
| [GitHub Action](docs/github-action.md) | [Differential and revert checks](docs/differential-and-revert.md) |
| [Agent integrations](docs/agent-platforms.md) | [Browser verifier](docs/verifier.md) |
| [Adoption guide](docs/adoption.md) | [Trust and security](docs/trust.md) |

[Browse all documentation →](docs/README.md)

<a name="what-we-are-building-toward"></a>

## Project

okproof is pre-1.0. Examples above use published npm version **0.5.0**. Development on `main` includes unreleased commands such as `draft`, `coverage-diff` and `export`; consult the [changelog](CHANGELOG.md) and [release history](https://github.com/okproof/okproof/releases) before using newer features.

We welcome contributions to proof coverage, runner integrations, docs, and the verifier. Pick a [good first issue](docs/good-first-issues.md), discuss larger changes first, and follow the [contribution guide](CONTRIBUTING.md). See the [roadmap](docs/ROADMAP.md), [maintainer policy](docs/maintainers.md), [support](SUPPORT.md), [security](SECURITY.md), and [release provenance](docs/provenance.md). No guaranteed support response time or SLA.

The proof-file format and ledger JSON are public interfaces. Until 1.0, minor versions may break APIs; see the changelog for migration notes.

## Cite

Citation metadata: [CITATION.cff](CITATION.cff).

## License

[Apache-2.0](LICENSE). Copyright © 2026 The okproof Authors. okproof™ is a trademark of the project; see [TRADEMARK.md](TRADEMARK.md). Contributions are subject to the [CLA](CLA.md) and DCO (see [CONTRIBUTING.md](CONTRIBUTING.md)).
