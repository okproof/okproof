# Recipe: end-to-end runners and other JUnit producers to okproof

Any tool that can write JUnit XML can feed okproof, including end-to-end test runners with a JUnit reporter (for example `e2e run --reporter junit`, if your tool has it), Cypress, Jest, Vitest, pytest, JUnit 5, Go (gotestsum) and .NET.

```bash
# 1. your runner writes junit.xml (see the table in the README for the flag per runner)
# 2. ingest and gate
npx okproof ingest junit.xml
npx okproof gate --results junit.xml --strict-assertions --lint auto
```

## What to check on your producer

1. **The tag reaches the XML.** The test title the runner puts in `<testcase name="...">` must contain `[okproof:<issue>.<n>]`. Look at the file, not the source.
2. **Assertions.** okproof reads the `assertions` attribute of `<testcase>` when it is a whole number. Most producers do not write it, so the count is unknown, and with strict assertions an unknown count needs `--lint auto` to find the assertion in the source. Lint reads JavaScript, TypeScript, Python, Go, Java, Kotlin and C#.
3. **Flaky.** A retried test counts as flaky only if the producer writes `<flakyFailure>`, `<flakyError>`, `<rerunFailure>`, `<rerunError>` or a non-zero `rerun` property. A producer that records only the last attempt hides flakiness.
4. **One file per spec.** If each spec overwrites the same file, only the last one survives. Write one file per spec or shard and pass a glob: `--results 'results/*.xml'`.
5. **Which commit.** Have the run write the commit into the report (`okproof.commit` JUnit property), so a stale result file is refused as `wrong-build`.

## When your runner is not listed

[What counts as an assertion](../assertion-proof.md) ends with the steps for an unlisted runner. If it writes TAP, TRX, Cucumber JSON or Allure, convert it to JUnit first; native readers for those are tracked in the open-points list ([open-points-status.md](../open-points-status.md)).
