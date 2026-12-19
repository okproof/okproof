# Acceptance Proof Record: specification (draft 0)

Status: **draft, not stable.** This is the first written form of the record okproof produces today, so other tools can read and write it and so the format can be reviewed in the open before it is frozen. Nothing here is a promise until it is marked stable; changes before 1.0 are listed in the [changelog](../../CHANGELOG.md). Tracked as WP-15 in [open-points-status.md](../open-points-status.md).

The key words MUST, SHOULD and MAY are used as in RFC 2119.

## 1. Purpose

An **acceptance proof record** states, for one unit of work (an issue or a pull request), which acceptance criteria were claimed, which evidence was found for each, and at which evidence level. It is a verdict about evidence. It is not a statement that the tests are good, and it is only as trustworthy as the process that produced it (see [trust](../trust.md)).

## 2. Objects

### 2.1 Proof file (the contract)

A Markdown file, normally `.okproof/<issue>.md`, committed to the repository.

- A heading `## #<id> <title>` opens the record for issue `<id>`. A file has exactly one such heading.
- Criteria are Markdown checkboxes under it: `- [ ] <text>`. A criterion id is `<id>.<n>` (positional) or a stable id derived from the text (see [stable ids](../stable-ids.md)).
- A criterion line MAY carry a stable id and a required evidence level in a brace block at the start: `- [ ] {#pay E3} Payments are charged once`. The default level is E2.
- A hand-ticked `[x]` has no meaning. Only evidence changes a verdict.
- Fenced code blocks are ignored.

The hash of a criterion's normalised text (`criterionHash`) identifies the wording. Changing the wording changes the hash.

### 2.2 Claim

A test claims a criterion by containing `[okproof:<criterion id>]` in the title its runner reports.

### 2.3 Ledger (the record)

A JSON object, `ledger-<issue>.json`.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `schemaVersion` | `1` | SHOULD | Format version. A reader MUST refuse a greater value. |
| `issue` | string | MUST | The issue id. |
| `title` | string | MUST | The issue title. |
| `entries` | array of entry | MUST | One per criterion. |
| `proven` | boolean | MUST | True only when every entry is `met`. A reader MUST reject a record whose `proven` disagrees with its entries. |
| `proof_sha256` | string | SHOULD | sha256 of the proof file the record was built from. |
| `results` | array of `{path, sha256}` | SHOULD | Every results file read. |
| `results_sha256` | string | SHOULD | Hash of the one results file, or of the sorted `path:sha256` lines. |
| `run` | object | SHOULD | `commit`, `run_id`, `at` (aliases `sha`, `id`, `timestamp` are accepted by readers). |
| `build` | object | MAY | The build identity check: `ok`, `recorded`, `expected`, `reason`. |
| `incomplete` | array of string | MAY | Why the run looks incomplete. |

An **entry** has `id`, `text`, `verdict`, `tests` (the outcomes of the claiming tests), and MAY have `level` (E0 to E4), `required`, `gaps` (what is missing to reach the next levels), `weak`, `quarantined` and `reason`.

`verdict` is one of: `met`, `failed`, `unproven`, `untested`, `insufficient`, `flaky`, `partial`, `wrong-build`. A criterion is `met` only when a claiming test passed, asserted, and the evidence level reached the required level.

### 2.4 Evidence levels

| Level | Meaning |
| --- | --- |
| E0 | Claimed (listed, no passing test) |
| E1 | A tagged test passed |
| E2 | A real, relevant assertion |
| E3 | Survived an adversarial check (a replay-confirmed attempt to disprove it) |
| E4 | Verified in CI from the base branch's proof files |

### 2.5 Attestation (optional)

A signed in-toto statement over the ledger files. The predicate type is `https://okproof.dev/attestation/ledger/v1`, with `criteria: [{id, verdict, level, required}]` per ledger and the repository and commit as subjects. A signature proves which workflow wrote the files, not that the criteria were met; a reader MUST read the predicate's result.

## 3. Conformance

A **producer** conforms when its records validate against `docs/schemas/ledger-run.schema.json` and obey the MUST rules above. A **consumer** conforms when it refuses a record that is not an object, has a non-array `entries`, an unknown verdict, an evidence level outside E0 to E4, or a `proven` that disagrees with its entries, and ignores unknown fields.

Conformance fixtures (valid and invalid records) are not published yet. Until they are, the test suite (`test/ledger-boundary.test.ts` and `test/ledger.test.ts`) is the reference. Publishing fixtures under `docs/spec/fixtures/` is the next step before this draft can be called stable.

## 4. Not specified yet

- Hosted storage and transport of records.
- A manual-evidence record with a signed tester and an expiry (E14, WP-14 in the open-points list).
- Mapping to CTRF extensions and an OpenTelemetry attribute for the requirement id.
- Signed identity of the verifier.

## 5. Change process

Open an issue labelled `spec` with the change and the reason. Breaking changes need a new `schemaVersion` and a migration note in the changelog, following the [deprecation policy](../../RELEASING.md#deprecation-policy).
