# Harden: keep a fixed bug as a committed test

When the verifier finds a bug and a fix makes its replay pass, `okproof harden` turns the saved repro
(`.okproof/repro/<criterion>.json`) into a Playwright test tagged to the criterion, so the proof survives without the verifier.

Use `okproof harden --help` or `okproof help harden` to see the options without running the command.

```sh
npx okproof verify --replay-only --json replays.json        # the bug no longer reproduces
npx okproof harden .okproof/repro/142.1.json --replays replays.json
# Wrote tests/okproof/142.1.hardened.spec.ts (2 assertions, 1 verifier-only step left out).
```

Options:

- `--out <file>`: where to write (default `tests/okproof/<criterion>.hardened.spec.ts`, or `.hardened.test.mjs` for node-test).
- `--replays <file>`: a replay result you already have. The command refuses unless that replay shows this repro completed
  and no longer reproduces the bug.
- `--replay [--url <baseUrl>] [--chrome <path>]`: the command runs the replay itself, in a fresh Chrome, before writing
  anything. It refuses unless the replay ran to the end inside the app origin and the recorded assertions and detectors no
  longer fail. Without `--url` the base URL comes from the repro file and must be a public host; name a local app with
  `--url`. Needs Node 22 and Chrome, like `okproof verify --replay-only`. `--replay` and `--replays` cannot be combined.
- `--runner playwright|node-test` (default playwright).

With neither `--replay` nor `--replays` the command says it did not check that the bug is fixed.

## Runners

`playwright` writes a Playwright test. `node-test` writes a plain `node:test` ES module that runs with `node --test`, with
no dependency and no browser: it fetches the page and checks the served HTML text and the final URL. Because it has no
browser it supports only `goto`, `reload`, `assertText` and `assertUrl` (text in the served HTML, not in a page rendered by
script). A repro with a click, a key press or the verifier's detectors is refused for that runner; use playwright for those.

## The generated test

A pure function of the repro file: the same repro always gives the same text. Nothing is read from the clock or the
network. Each recorded action becomes one Playwright call (`goto`, role and name locators with their `nth`, `fill`, key
presses, viewport, reload, back, forward, offline); every string is written as a JSON literal. URLs are written as paths
resolved against `OKPROOF_BASE_URL` (the recorded origin is the default), so the test runs against any environment.
`assertText` and `assertUrl` become `expect` calls. The verifier's own detectors (`assertNoProblems`, `assertCheck`) have
no deterministic Playwright equivalent; they are left out with a comment. A repro with no text or URL assertion is
refused, since the test would prove nothing.

The test title ends in `[okproof:<criterion>]`, so the gate counts it like any tagged test (it passes, asserts, and
claims the criterion). Brackets and line breaks in the violation title are stripped, so a model-written title cannot
claim a second criterion.

## Review

The command only writes a file. It never stages or commits it and never overwrites an existing test. Review and commit
it like any other code.

## Not built

Generators for runners other than Playwright and node:test.
