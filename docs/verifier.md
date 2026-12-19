# Browser driver and verifier

Part of the okproof reference; the [README](../README.md) has the short version and the full list of pages.

## Browser driver

okproof ships its own Chrome driver with zero runtime dependencies. It speaks the
DevTools Protocol directly over Node's built-in WebSocket (Node 22 or later) and
is built for agents: it returns short text snapshots of the accessibility tree
and acts by ref.

```ts
import { Browser } from 'okproof/driver';

const browser = await Browser.launch();
try {
  const page = await browser.newPage();
  await page.goto('https://example.com');
  const { text } = await page.snapshot(); // - link "More information..." [ref=e1]
  await page.click('e1');
  console.log(await page.title(), page.problems());
} finally {
  await browser.close();
}
```

Set `OKPROOF_CHROME` to use a specific Chrome, Chromium or Edge binary. Refs are
only valid until the next snapshot.

## Verifier

`okproof verify` points an adversarial QA agent at your running app (a preview
deployment, say) and tells it to prove each criterion **false**. It tries other
roles, bad and huge input, double submit, reload mid-flow, back, keyboard-only,
a 375px viewport and offline. It acts only through the driver above.

Models guess, so a claim is never trusted on its own. Every action is recorded
as plain JSON. A violation counts only if its assertion **fails again when the
recorded actions are replayed with no model**, in a fresh browser. Otherwise it
is listed as unconfirmed and does not fail the criterion.

```bash
export OKPROOF_ANTHROPIC_API_KEY=...        # explicit key, see below
npx okproof verify --url https://preview.example.com --issue 142
```

Options: `--dir .okproof`, `--max-steps 15`, `--budget-tokens 20000`,
`--model claude-opus-5-5`, `--effort medium` (see [Keeping verifier cost low](#keeping-verifier-cost-low)). For an app behind a login use `--storage-state <file>`,
`--header 'Name: value'` or `--login <script.mjs>`; `--strict-detectors` turns off
per-detector attribution of findings (see [docs/trust.md](trust.md)). It writes:

- `.okproof/verify-<issue>.json`: a verdict per criterion (`refuted`, `held` or
  `inconclusive`), findings, and the recorded actions
- `.okproof/repro/<criterion>.json`: a model-free regression script
- `.okproof/screenshots/`: a screenshot of each confirmed failure

`okproof ingest` then reads `verify-<issue>.json`: a criterion with a confirmed
refutation becomes **failed** with the evidence `refuted by verifier: <title>
(repro: .okproof/repro/<id>.json)`, whatever the tests said.

**Replay for free.** `okproof verify --replay-only [--url ...]` re-runs the saved
repro scripts with no model and no key. It exits 1 while a bug still
reproduces, so a fixed bug becomes a free regression check in CI. A replay never
leaves the app origin: a `goto` to another host is refused (exit 1, `REFUSED`), and
`--header`, `--storage-state` and `--login` credentials are sent to the app origin only.
With any of them, `--replay-only` needs `--url` and refuses a repro recorded against
another origin. Without `--url`, the base URL comes from the repro file: it must be `http` or `https`,
and a loopback, link-local or private host recorded in a repro is refused unless you pass `--url`
yourself (a repro committed to a repository is data from whoever committed it). `--url` must be
`http` or `https` for every `verify` run. The base URL stored in `repro/*.json` and `verify-*.json`
keeps only the origin and path (no query string, fragment or credentials; a `--url` that has any prints
a warning). `--json [file]` writes the results for `okproof gate --replays`.

**Cost and safety flags for `verify`.**

- `--dry-run` prints the planned criteria, which probes would go first, and a rough
  token ceiling. It starts no browser and no model and needs no key.
- `--read-only` refuses clicks on controls named like delete, remove, destroy, drop,
  pay, purchase, transfer, cancel subscription, confirm, yes, ok, checkout, submit or place order,
  and refuses pressing Enter inside a form or typing text that contains a newline. It is on by default
  when `CI=true`; `--allow-destructive` turns it off (use a disposable environment). The check reads
  the control's name, so it is a guard rail, not a sandbox.
- `--allow-external-navigation` lets the run keep acting after a click, redirect or history step has taken the
  page off the app origin. By default the next action is refused and the run reports `REFUSED`. The request that
  caused the navigation is still sent; see [docs/trust.md](trust.md).
- `--max-steps n` must be an integer from 1 to 200 and `--budget-tokens n` a non-negative integer; both are
  checked before anything starts, also with `--dry-run`. The token budget is checked before each model call
  (the previous call's cost is counted) as well as after.
- `--confirm 2of3` replays each finding three times and counts it only when two
  replays show it (default `1of1`). Also applies to `--replay-only`.
- `--concurrency n` tries up to n criteria at once with `--no-probes` (default 1).
- `--check-links` turns on the broken-link detector (same origin by parsed URL, at most 20 links; redirects to
  another origin are not followed; with `--read-only` only `HEAD` is sent and links that look state-changing, such as
  `/logout`, `/delete` or `/unsubscribe`, are skipped).
- On Linux as root, Chrome starts with `--no-sandbox` (containers need it) and okproof
  prints a warning: point it only at apps you trust, or run it as a non-root user.

**Deterministic detectors** run after every action, with no model: console
errors, uncaught exceptions, failed requests and HTTP 4xx/5xx, interactive
elements with no accessible name, horizontal overflow, and (opt in, same
origin, at most 20 links) broken links. They are confirmed the same way, by
reappearing on replay. A confirmed finding of severity 3 or more refutes the
criterion. Unnamed controls and overflow are severity 2: reported, not failing.

### Zero-token probes

Most adversarial checks need no model. `okproof verify` first runs deterministic
**probes**: scripted attacks that drive the same driver, record plain actions and end
in an assertion that fails when the bug is present. Each finding is **replay-confirmed**
exactly like a model's claim: the recorded actions are run again with no model in a
fresh browser, and only a finding that reproduces counts. A confirmed finding at
severity 3 or more refutes the criterion and writes the usual `.okproof/repro/<id>.json`.

| Probe | What it catches | Criterion words that select it |
| --- | --- | --- |
| `persistence` | fills the first form, submits, and the app says it saved (a success message or a new list item); a fresh page load no longer shows the value | save, persist, reload, refresh, stored, remember, "still there" |
| `back-forward` | follows up to 3 same-origin links and goes Back; wrong URL, blank page, lost heading, uncaught exceptions | back button, go back, history |
| `double-submit` | clicks each submit button (up to 3) twice in the same tick; the same write is sent twice, or the item is listed twice | submit, form, order, checkout, duplicate, twice |
| `narrow-viewport` | 375x812: sideways scrolling, and controls that were usable at desktop width but now have zero size or sit off screen (fixed or transformed off-canvas menus are left alone) | mobile, phone, responsive, viewport, narrow, 375 |
| `keyboard` | tabs through the page: clickable things Tab never lands on (a `div` with `onclick`, `tabindex="-1"` on a button) and focused controls with no visible change | keyboard, accessible, a11y, focus, tab order |
| `offline` | goes offline, uses the page's buttons: uncaught exceptions or a blank page instead of a message | offline, lost connection, network failure |
| `hostile-input` | submits empty, 10,000-character, unicode/right-to-left/emoji and `<script>` text: uncaught exceptions, 5xx responses, a blank page, or the text coming back as live markup (XSS) | input, field, validate, sanitize, escape, xss, injection |

Matching is by whole words, so "formatted" does not select `double-submit`. Console and
network hygiene (console errors, failed requests, 4xx/5xx) stays with the detectors.

```bash
npx okproof verify --url https://preview.example.com --probes-only   # no key, zero tokens
npx okproof verify --url https://preview.example.com                 # probes first, then the model
```

`--probes-only` never reads a key and never calls a model. A criterion with no matching
probe is reported `inconclusive` (`no-probe`), and one the probes could not refute is also
`inconclusive` (`probes-clean`): a clean probe run does not prove the criterion holds.
By default the model runs only for criteria a probe did not refute, so the saving comes from
criteria probes refute: on an app with no bugs the probes find, the model still runs for every
criterion. The run ends with the saving, for example `probes covered 4/6 criteria with 0 model tokens; model used for 2
(1 had no matching probe, 1 survived their probes)`. Without a key the probes still run and
the remaining criteria report why; `--no-probes` restores the model-only behaviour.
Probes act on the app: they type, click and submit, so point them at a preview or test
environment, as with the model. A probe that finds nothing to act on (no form, no link)
says so rather than passing silently.

Known limits: probes fill every text field with the same text and use the first
submit-like button, so forms with validated fields (email, number) may reject the input;
the persistence probe submits, then loads the page again with a fresh navigation (Chrome restores typed form values on Reload, which would hide the bug) and expects a visible sign of success before it expects the data back;
the offline probe uses the page's buttons and never reloads, because without a service worker every site shows the browser's own error page offline; the
keyboard probe covers the top-level document only (no iframes, no focus traps in modals).

**Page load waits.** `--wait-until load|domcontentloaded|networkidle` (and
`page.goto(url, { waitUntil, timeoutMs })` in the driver) choose what a navigation waits
for; `load` is the default. `networkidle` waits for 500 ms with no requests. A page that
does not finish in time fails with the event it waited for and what to try instead.

**Which account pays.** The Anthropic adapter needs an explicit key, either
`new AnthropicModel({ apiKey })` or `OKPROOF_ANTHROPIC_API_KEY`. It never falls
back to `ANTHROPIC_API_KEY`, auth tokens or CLI profiles, so you choose which
account pays. Without a key, `okproof verify` exits 2. `@anthropic-ai/sdk` is an
optional peer dependency (`>=1.0.0 <2.0.0`), loaded only when used: `npm i @anthropic-ai/sdk`. The
core stays dependency free, and any `ModelClient` works:

```ts
import { verify, AnthropicModel } from 'okproof/verify';
await verify({ baseUrl, model: new AnthropicModel({ apiKey }), dir: '.okproof' });
```

Status: the replay, detectors, agent loop and ledger integration are tested
against a scripted fake model. The Anthropic adapter is **not yet tested
against the live API**; its request and response shapes follow the SDK docs
and are checked against a fake client only. Known limits: broken-link checks
send no cookies; the key set is Enter, Tab, Escape, Backspace and arrows; one
tab, no file uploads or dialogs.

`--concurrency <1-8>` (default 1) runs criteria in parallel on the probe-first path.
Each probe still runs once, the model is made once, and results, files and log keep
criterion order.

### Keeping verifier cost low

Every step resends the conversation, so cost grows with the page. okproof does
four things about it:

- **Snapshot diffs.** The first view of the page is a full accessibility snapshot.
  After that each step sends only the lines that were added (`+|`) or removed
  (`-|`) with two lines of context, or "unchanged" when nothing moved. A full
  snapshot is sent again when the diff would be as long as the page, every fifth
  view, and whenever the agent calls the `snapshot` tool. A typical step sends a small
  fraction of the characters.
- **A token budget per criterion.** `--budget-tokens 20000` (the default) caps
  input plus output tokens for one criterion, as the API reports them (cache reads
  are reported separately and not counted). When a run goes over, it stops
  cleanly with the verdict `inconclusive` and the outcome `budget`; it never
  counts as holding. `--budget-tokens 0` removes the cap. The tokens used and the
  budget are in `verify-<issue>.json` (`tokens`, `budgetTokens`, `usage`) and
  printed per criterion by the CLI.
- **Prompt caching.** The system prompt and the tool list never change within a
  run, and the page content comes last, so the API can cache everything before it.
- **A smaller model.** `--model <id>` picks any model your key can use; the
  default is `claude-opus-5-5`. A smaller model makes cheaper runs, with fewer
  and shallower attacks. Lower `--effort` and `--max-steps` also cut cost.
