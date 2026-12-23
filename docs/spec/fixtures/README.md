# Acceptance Proof Record conformance fixtures

Use [v1/manifest.json](v1/manifest.json) with the standalone JSON files beside
it to check readers of [ledger schema version 1](../acceptance-proof-record.md).
Each manifest case names the file, its expected `valid` boolean and the reason.
The fixture documents are synthetic examples. A valid record can be unproven;
accepting the format is not evidence that a claim passed or came from trusted CI.
For example, a wrong-build entry can retain the E2 level of a passing test while
its verdict prevents the record from being proven.

- The positive cases collectively contain all eight current verdicts and
  integer evidence levels 0 to 4. Current writers emit `schemaVersion: 1`;
  the v1 reader also accepts older records with the version field omitted.
- Explicit unsupported versions, missing required fields, invalid verdicts
  and levels, and a contradictory `proven` value are rejected. Unknown
  extension fields do not invalidate otherwise conforming records.
- These are consumer expectations for the draft version, not a promise of API
  stability or an exhaustive producer certification. Match your reader to a
  tagged revision of the fixtures; do not silently interpret a newer
  `schemaVersion` as v1. Breaking changes get a new version and fixture
  directory.

External tools can run the cases with their own reader: parse each named file,
then compare whether it was accepted with its manifest `valid` value. All
fixtures are syntactically valid JSON, including records expected to be
rejected. For the okproof reference check from a repository checkout:

```sh
npm ci
npm run build
node --test dist/test/proof-record-conformance.test.js
```

The suite is also part of `npm test`. It uses the public ledger reader on
every fixture and exercises the `report` command with an accepted unproven
record and a rejected inconsistent record.
