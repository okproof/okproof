# Design: Firefox and WebKit in the browser driver

Status: design only. Nothing here is built, because it cannot be built or tested without the engines installed, and
the rule that the driver has no dependencies stays.

## Today

`src/driver` talks to Chrome, Chromium or Edge over the DevTools protocol (CDP, `cdp.ts`) and exposes a small `Page`
(`page.ts`, `snapshot.ts`, `contexts.ts`). The verifier's probes, variants, sequences and replay use only that `Page`.

## Approach

1. **Firefox through WebDriver BiDi.** Firefox ships a BiDi endpoint (`--remote-debugging-port`, a WebSocket speaking
   `session.new`, `browsingContext.*`, `script.evaluate`, `input.performActions`, `network.*`). It is a plain WebSocket plus
   JSON, so it needs no dependency. Chrome also speaks BiDi, so one BiDi transport could later replace CDP.
2. **WebKit is not reachable without a dependency.** Safari's `safaridriver` speaks classic WebDriver over HTTP;
   Playwright's patched WebKit speaks a private protocol. Only `safaridriver` fits the zero-dependency rule, on macOS only.
   Treat WebKit as a later, macOS-only step.
3. **A `Page` interface split.** Extract the methods the verifier uses into an interface (`goto`, `url`, `evaluate`,
   `snapshot` text, `click`/`type`/`press` by role and name, viewport, `setOffline`, history, screenshots) and implement
   it once for CDP and once for BiDi. `launch.ts` gains `--browser chrome|firefox` and finds the binary the way
   `findChrome` does (`OKPROOF_FIREFOX` wins).
4. **Feature matrix.** The accessibility snapshot is the hard part: BiDi has no accessibility tree command in the core spec
   yet, so the snapshot would be built from `script.evaluate` over the DOM (roles and names computed in page). Probes that
   need CDP-only features (emulation of media features, `Network.emulateNetworkConditions`, some focus checks) would report
   `not-comparable` on Firefox instead of guessing.

## Done when (from the issue)

- Approach agreed (this document, for comment).
- Probes and replay run on Firefox with tests: needs a Firefox in CI and a fake BiDi server for unit tests. Not done.
- README lists the engines and features supported: until then the README states Chrome, Chromium and Edge only.
