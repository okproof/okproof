# Offline walkthrough: an acceptance-gated pull request

Open or download [walkthrough.html](walkthrough.html) and open it in a browser.
It's one static HTML file with no scripts or remote assets. A fictional
audio clip rendering PR claims that all three criteria are done. The artifact shows the
actual fixture inputs, the ledger and the gate decision, not a mock CI result.

- **Met:** the tagged frame-count assertion passes.
- **Failed:** the tagged padding assertion expected 0 frames and got 200.
- **Untested:** no result claims the zero-duration criterion.

The gate exits 1. As a required check, that would block the merge. This is a
local teaching example, not a claim about real deployments or CI provenance.

## Reproduce

From the repository root with Node 20 or later:

```bash
npm ci
npm run build
node examples/offline-walkthrough/generate.mjs
node examples/offline-walkthrough/generate.mjs --check
```

The generator runs two real Node assertions, writes their CTRF results in a
temporary folder, and runs the built okproof CLI's `ingest` and `gate --json`
commands against the same [proof file](.okproof/42.md), with strict assertions
and minimum evidence level E2. It verifies that the ledger and the gate agree.
It removes the ledger's variable run identity (timestamp/commit), but preserves
its evidence, verdicts and input digests. The generator exits successfully
when it has written the intentionally blocked example; the actual gate exit
code is shown in the HTML.

After dependency setup, the generator needs no browser, network, GitHub
credentials or model. To see real browser tests and replay, use the
[full demo](../demo/README.md) instead.
