# Exporting ledgers: traceability, Xray, proof rate

`okproof export` turns ledger files (`ledger-<issue>.json`, from a run or from CI artifacts) into formats other tools
and people read. The verdicts are the ledgers' own; nothing is re-judged. Every ledger is validated first, as
`okproof report` does, and an invalid one stops the export.

```sh
npx okproof export --format csv   --out traceability.csv .okproof
npx okproof export --format xray  --requirement-key "PROJ-{issue}" --out xray.json .okproof
npx okproof export --format stats runs/claude runs/copilot
```

## csv: traceability matrix

One row per criterion and test (a criterion with no test still gets a row): `run, issue, issue_title, criterion,
criterion_text, verdict, level, required, test, test_status, test_file, evidence, commit, run_at`. This is the
requirement-to-test-to-run record that change-management controls ask for (for example SOC 2 CC8.1 or ISO 27001 A.8.32),
taken from the run that gated the merge. Keep the CSV with the signed ledgers
([attestation-policy.md](attestation-policy.md)) so the record can be checked, not only read.

A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with `'`, so a test title cannot run as
a formula when the file is opened in a spreadsheet.

## xray: Jira Xray import

The Xray JSON test-execution format: one test per criterion, `PASSED` when met, `TODO` when untested, `FAILED` otherwise,
with the verdict, evidence level and tests in the comment. `--requirement-key "PROJ-{issue}"` links each test to a Jira
requirement; `{issue}` is replaced by the ledger's issue. Import it with Xray's
`POST /api/v2/import/execution` endpoint (Xray Cloud) or `/rest/raven/1.0/import/execution` (Xray Server).

## stats: proof rate per group

```json
{ "schema": "okproof/stats", "schemaVersion": 1,
  "groups": [{ "group": "claude", "ledgers": 12, "criteria": 40, "met": 37, "rate": 92.5, "proven": 10, "byVerdict": { "met": 37, "untested": 3 } }] }
```

A group is the folder the ledgers came from. Keep each agent's, model's or team's CI artifacts in a folder of its own
and the stats compare them: how often their work was proven, and what kept it from being proven.
