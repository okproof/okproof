# Results formats

`--results` reads JUnit XML and CTRF JSON, and also:

| Format | Recognised by | `--format` |
| --- | --- | --- |
| TRX (.NET / VSTest) | `.trx`, or a `<TestRun>` root | `trx` |
| TAP (13/14) | `.tap`, or `TAP version` | `tap` |
| Cucumber JSON | an array of features with `elements` | `cucumber` |
| Jest JSON (`jest --json`) | `testResults` with `assertionResults` | `jest` |
| Allure results (`allure-results/*-result.json`) | an object with `uuid`, `name` and `status` | `allure` |

Notes: none of them carry an assertion count, so a criterion's evidence level is judged as for JUnit
("assertions unknown"). A TAP plan (`1..N`) larger than the tests present, or `Bail out!`, marks the run
incomplete. In Cucumber JSON a scenario tag `@okproof:7.1` becomes `[okproof:7.1]` on the test title; a scenario
with any failed step fails, one with undefined or skipped steps counts as skipped. In Allure results each test is its own file: pass the glob `'allure-results/*-result.json'` (quoted), or the
`allure-results` folder, which stands for the `*-result.json` files directly inside it (container files, attachments and
`environment.properties` are ignored). `broken` counts as failed, `skipped` as skipped, `unknown` as not passed; a passed
test with `statusDetails.flaky: true` is flaky. A label `tag` with the value `okproof:7.1` becomes `[okproof:7.1]` on
the title. The suite is the `parentSuite`, `suite` and `subSuite` labels (else `testClass`). A test that Allure retried
appears in several files and is merged to its worst result, so a retried failure stays a failure.

## Results larger than 50 MB

A results file up to 50 MB is read whole. A larger JUnit XML or CTRF JSON file is read as a stream, up to 2 GB, so
a run with a lot of `system-out` no longer has to be split:

- JUnit XML is read in 1 MB pieces. Only the structure okproof uses is kept (suites, testcases, failure, error,
  skipped and rerun markers, properties); text, CDATA and comments are dropped as they are read. The outcomes and the
  completeness check are the same as for the whole file. Memory is the size of that structure, not of the file; if
  the structure alone is over 50 MB the report is refused.
- CTRF JSON is scanned for `results.tests` and each test entry is read on its own (one entry may be up to 16 MB).
  `results.summary`, `results.extra`, `results.environment` and the top-level `extra` are kept for the completeness
  check. The brackets of the whole file are checked; the contents of the parts that are not read are not.
- TRX, TAP, Cucumber JSON and Jest JSON are converted from a whole document, so above 50 MB they are still refused
  with the "larger than the 50 MB limit" message. Split them or drop noisy output.

The digest recorded in the ledger is the SHA-256 of the file's bytes in both cases.
