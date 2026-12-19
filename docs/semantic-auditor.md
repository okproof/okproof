# Semantic auditor (optional, separate package)

The core of okproof is deterministic and has no runtime dependencies. `packages/semantic-auditor` is a separate
package (its own `package.json`, also with no dependencies) that uses a model you supply to judge whether a test body
really matches its criterion. It is not part of the okproof package and is not published with it.

## What it may and may not do

- It sees the criterion, the test text (or diff) and the report's test titles and statuses. It never sees the coding
  agent's own summary of its work.
- It returns advice: `agrees`, `doubtful` or `cannot-tell`, with a reason of at most 300 characters.
- It never turns a criterion green, never changes a verdict and is never read by the gate. A criterion is met only by
  passing tests with real assertions, as before. The core's trust claims do not include the auditor.

## Model problems, and what the package does about them

- Prompt injection from test names or comments: all repository text goes into one JSON-encoded `DATA:` line with the
  instruction that it is untrusted; control characters are removed; the answer must be one JSON object of the exact shape.
  Any other answer, or a failed call, is `cannot-tell`, never `agrees`.
- Cost: `maxCalls` (default 50) and `maxChars` (default 8000) bound a run. Criteria past the budget get `cannot-tell`.
- Variance: advice is one sample and advisory. Run it more than once yourself if you want a vote.
- Bring your own model: `model` is `async (prompt) => string`. The package never reads a key or picks a provider.

## The core hook

The auditor writes `<proof dir>/audit-<issue>.json` (`adviceFile` builds it): `{ "schemaVersion": 1, "issue": "142",
"advice": [{ "criterionId": "142.1", "stance": "doubtful", "reason": "..." }] }`. The core exports `readAuditAdvice(dir, issue)`
and `parseAuditAdvice(text)` (`src/auditor-hook.ts`) so a tool can show the advice beside a criterion, labelled advisory.
The gate does not call them.
