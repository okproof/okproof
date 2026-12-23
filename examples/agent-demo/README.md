# Agent demo: a skipped and an assertionless test, blocked

No browser, no network, no model. An agent reports that all three acceptance criteria of issue #7 are done and tested.
The results file ([results/junit.xml](results/junit.xml)) shows one test skipped and two tests that passed without
asserting anything. okproof reads the proof file ([.okproof/7.md](.okproof/7.md)) and the results and blocks.

```bash
npm ci && npm run build
node examples/agent-demo/run.mjs
```

Expected: three problems (`7.sends-email` and `7.rejects-unknown` UNPROVEN with no assertions, `7.expires` blocked because
its only test was skipped) and exit code 1. `test/agent-demo.test.ts` runs this on every build.
