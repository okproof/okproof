# Editor integration

A VS Code extension lives in `editors/vscode` in this repository. It is not published to the Marketplace yet (see docs/maintainer-actions.md), so install it from a checkout. It is a separate package with its own dependencies; the okproof npm package keeps zero runtime dependencies. This page says what any editor integration can read from okproof, which is machine-readable already.

## What to read

| Need | Source | Notes |
| --- | --- | --- |
| Criteria and the tag for each | `okproof check` (text) or parse `.okproof/<issue>.md` | A criterion is a `- [ ]` line under `## #<issue> <title>`. A leading `{#id E3 pre}` block holds a stable id, a required level and the `pre` flag. The id is `<issue>.<id>`, or `<issue>.<position>`. |
| The verdict of each criterion | `.okproof/ledger-<issue>.json` | `entries[]` with `id`, `text`, `verdict` (`met`, `failed`, `flaky`, `unproven`, `untested`, `insufficient`, `partial`, `wrong-build`), `level`, `required`, `gaps[]` and `tests[]` (`title`, `status`, `evidence`). |
| Whether a ledger is current | `proof_sha256` in the ledger against a hash of the proof file | A mismatch is the gate's `STALE` state: show the verdict greyed out. |
| Which tests claim a criterion, and why it is in its state | `okproof explain <id> --json` | Released in 0.4.0 (`okproof explain`); you can also read `tests[]` from the ledger. |
| Where a proof file came from | the `<!-- okproof:issue ... -->` line under its heading | See `src/provenance.ts` and the README section on sync. |
| Weak or dangling tags | `okproof lint` (text) | No JSON output yet. |

A ledger written by `okproof ingest` or `gate --results` is the evidence the gate used.
A ledger committed to the repository is not trusted by the gate (anyone can write one),
so an editor should label it "last known result", not "proven".

## Ideas an extension can build on that data

- CodeLens above each `- [ ]` line of a proof file: the verdict, the level, and the number
  of claiming tests, with a command that opens them.
- Go to definition from a tag such as `[okproof:142.login]` in a test title to its
  criterion line, found by matching `<issue>.<id>` against the proof files.
- A diagnostic on a tag that names no criterion (dangling), and one on a criterion that no
  test title claims, using the same tag pattern as okproof: `\[okproof:([\w-]+\.[a-z0-9-]+)\]`.
- A hover on a criterion showing `gaps[]`: what is missing to reach the next evidence level.

## Rules an integration must keep

- Never compute a verdict. Read it from a ledger, or run `okproof gate`. A second
  implementation of the rules will drift.
- Treat criterion text and test titles as untrusted data: they come from issues and test
  files. Escape them in any web view, and never run them.
- Do not write to a ledger or edit criteria on the user's behalf. The MCP server
  (`okproof mcp`) is add-only by design for the same reason.
- Pin the okproof version the extension runs (`npx okproof@<exact version>`), and say which
  one it is.
