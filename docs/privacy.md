# Privacy and data retention for `verify`

This page says what leaves your machine when you run the optional model-driven verifier, and what does not. It is a statement about okproof's behaviour; what a model provider keeps is governed by that provider's terms.

## What okproof sends, and where

| Command | Network use |
| --- | --- |
| `check`, `gate`, `ingest`, `lint`, `suggest`, `explain`, `matrix`, `report`, `diff`, `revert-check`, `tamper-check`, `criteria-diff`, `brief-check` | None beyond what you ask for. They read local files and git. The GitHub Action calls the GitHub API with the job's token to comment and publish the check run. |
| `sync` | Reads the issue from the GitHub API with your token. |
| `verify` with probes only (`--probes-only`, or a criterion a free probe refutes) | Talks to the app you point it at, through a local Chrome. No model, no third party. |
| `verify` with the model | Sends data to the Anthropic API (see below). It needs `OKPROOF_ANTHROPIC_API_KEY`; okproof never reads `ANTHROPIC_API_KEY` or other credentials, so you choose which account pays. |
| `okproof mcp` | Stdio only; it makes no network call of its own. |

okproof has no analytics and no telemetry: it does not report usage, errors or paths anywhere.

## What the model sees during `verify`

For each criterion verified with the model, the request carries:

- the verifier's fixed instructions (open source, `src/verify/agent.ts`);
- the criterion text from your proof file;
- the page under test as accessibility snapshots (element roles, names and values), the URL, console messages and detector findings;
- screenshots, only when the model asks for one;
- the values the model itself types into the app, and the results of its own actions.

So whatever your app shows on the pages the verifier visits, including any personal data on them, can reach the model provider. Treat it like any other third-party processor.

## Reducing exposure

- Point `verify` at a staging environment with synthetic data, never at production.
- Use an account or test user with nothing in it. The browser profile is a fresh temporary one; okproof does not read your own cookies unless you pass `--storage-state`, `--header` or `--login`, which then apply to every request.
- Use `--probes-only` (zero tokens, no model) when the free probes are enough.
- Keep the API key in a protected CI environment, not in the repository, and never run `verify` on pull requests from forks.
- Choose the provider account and its data-retention settings (for example a zero-retention arrangement if your plan has one) on the provider's side; okproof cannot change them.

## What okproof stores

`verify` writes `verify-<n>.json` and `repro/<id>.json` into your proof folder: the verdict, the finding titles, the steps needed to replay and the evidence. These are local files in your repository, and they are what the gate reads. They can contain text taken from your app's pages. Review them before you commit them, and keep them out of public repositories if the app is private.

## Other notes

- Retention of model requests, if any, is the provider's. okproof keeps no copy beyond the files above.
- The verifier supports only the Anthropic API directly (no Bedrock, Vertex or base-URL override yet); see [open-points-status.md](open-points-status.md) (VER-2).
- This statement does not constitute legal advice or a data-processing agreement. EU AI Act: okproof is a developer tool that does not classify or profile people; if you route personal data through the verifier, your own assessment applies.
