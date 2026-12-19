# Recipe: Playwright to okproof

Two ways. Use the reporter when you can: it counts real `expect` steps and detects flaky tests. Use Playwright's JUnit output when you cannot change the config.

## A. The okproof reporter (recommended)

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';
export default defineConfig({
  reporter: [['list'], ['okproof/playwright', { strictAssertions: true }]],
});
```

Tag the test, not the describe block:

```ts
test('a free user sees the upgrade prompt [okproof:142.1]', async ({ page }) => {
  await page.goto('/billing');
  await expect(page.getByRole('button', { name: 'Upgrade' })).toBeVisible();
});
```

Then `npx playwright test` writes the ledgers, and `npx okproof gate` (or the GitHub Action) judges them. A test with no `expect` step is `unproven`; a test that passed only on a retry is `flaky`, never `met`.

Limits: assertions made with `node:assert` or chai are not `expect` steps and count as 0. With `--shard`, each shard writes its own ledger and no PR comment; ingest all shard results in the gate job (see [several results files](../results-and-runners.md#several-results-files-several-proof-folders)).

## B. Playwright's JUnit output

```bash
PLAYWRIGHT_JUNIT_OUTPUT_NAME=junit.xml npx playwright test --reporter=junit
npx okproof gate --results junit.xml --strict-assertions --lint auto
```

Playwright writes no assertion count, so with strict assertions on the count comes from `okproof lint` reading your test source. A retried pass looks like a plain pass in this file, so a flaky test cannot be detected; okproof prints a warning when it recognises the file. Add the reporter (A) or a CTRF reporter if you need flaky detection.

## Check it worked

Break one assertion on purpose and re-run: the criterion must turn `failed`. Remove the `expect` and re-run: it must turn `unproven`. If neither happens, the tag is not in the reported title.
