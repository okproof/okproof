# Changed code that no test ran

The gate proves each criterion with a passing test. It does not see a change that does more than the issue asked, in
code no test touches. `okproof coverage-diff` closes that gap: it lists the lines a pull request added or changed in
source files that the test run did not execute.

```sh
npx c8 --reporter=lcov npm test              # or: jest --coverage, vitest --coverage, coverage lcov, ...
npx okproof coverage-diff --base origin/main --lcov coverage/lcov.info
```

```text
okproof coverage-diff: 1 of 2 changed executable lines ran (50.0%, minimum 100%).
  src/playlist.js: not run: 3
Changed code that no test ran is not proven by any criterion. Add a tagged test that exercises it, or remove the change.
```

- **Input.** An LCOV report. c8 and istanbul (`--reporter=lcov`), Jest and Vitest (`--coverage`), coverage.py
  (`coverage lcov`) and Go (`gcov2lcov`) all write one. Absolute paths in it are made relative to the repository.
- **What counts.** Lines added or changed between the merge base of `--base` and HEAD, in source files (not tests,
  docs or lock files; the same rule the differential check uses). A changed line the report does not list is not
  executable (a comment, a blank line, a type) and is ignored. A changed source file the report does not list at all was
  never loaded by the tests, and all of its changed lines count as not run.
- **Exit code.** 0 when at least `--min` percent (default 100) of the changed executable lines ran, 1 when fewer did,
  2 for a usage or read error. `--report-only` always exits 0. `--json` prints
  `{ schema, schemaVersion, ok, percent, min, changed, covered, files: [{ file, lines, changed, notLoaded }] }`.
- **For the strongest reading,** collect the coverage from the criterion-tagged tests only (for example
  `vitest --coverage -t "okproof:"`). Then "ran" means "ran under a test that proves a criterion".

Line coverage says a line ran, not that a test checked what it did; [weak-tests.md](weak-tests.md) and the
[revert check](differential-and-revert.md) cover that part.
