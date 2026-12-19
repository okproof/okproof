# Recipe: CTRF to okproof

[CTRF](https://ctrf.io) is a JSON test-report format with reporters for many runners. okproof reads it directly.

```bash
# your runner's CTRF reporter writes ctrf/ctrf-report.json
npx okproof ingest ctrf/ctrf-report.json
npx okproof gate --results ctrf/ctrf-report.json --strict-assertions
```

What okproof reads from each test:

- `name` (the title; put `[okproof:<issue>.<n>]` in it) and `status`.
- `flaky: true`, or `retries` above 0: the test is `flaky`, so its criterion is not met.
- `extra.assertions`, a whole number of 0 or more: the assertion count. A missing, negative, fractional or string value means unknown.
- `extra.commit` at the report level: the commit the tests ran against, checked with `--expect-commit` (the Action does it by default).

If your CTRF reporter does not write `extra.assertions`, the count is unknown. With `--strict-assertions` an unknown count is weak, so let `okproof lint` read the test source (`--lint auto`), or add the field in a small post-processing step you review. okproof trusts the reporter that wrote the number; it cannot tell that the count is true.

Several CTRF files (shards, projects) can be given with a glob: `--results 'ctrf/*.json'`. A failure in one file is never hidden by a pass in another.
