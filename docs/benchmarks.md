# Repeatable ingestion and source-scan benchmarks

Use the optional benchmark when investigating changes to proof parsing, result
ingestion, mapping, or source lint. It runs locally, makes no network requests,
does not change a proof verdict, and is not a pull-request timing gate.

From a Git checkout with Node 20 or newer:

~~~sh
npm ci
npm run build
node scripts/benchmark.mjs > benchmark.json
~~~

The harness creates a temporary project from deterministic synthetic data and
cleans it up afterwards. There are two profiles:

| Profile | Criteria | JUnit cases | CTRF tests | Mapping entries | Source files | Tagged source tests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Small | 12 | 120 | 120 | 120 | 6 | 60 |
| Large | 200 | 12,000 | 12,000 | 12,000 | 120 | 6,000 |

The measurements cover proof-file read and parse, the normal file ingestion
path for JUnit and CTRF with a mix of outcomes, mapping read and application,
and discovery and lint of TypeScript and Python source. These are not browser,
pipeline, end-to-end, or above-cap streaming benchmarks.

The JSON records the exact fixture sizes and fingerprint, target Git revision
and whether build inputs changed, Node and OS, CPU model, available parallelism,
and memory. Each workload runs in a separate Node process without `NODE_OPTIONS`.
Its first iteration warms up the path; the report contains the elapsed samples
and their median after warm-up. Peak RSS is the workload process's maximum
resident memory in KiB; it includes Node startup, warm-up, and all samples, not
just allocations in okproof. Fixture generation and build time are excluded.
Cached file reads, runtime load and hardware affect the results; these are
observations rather than portable performance guarantees.

## Record a baseline and compare

Build a baseline and candidate checkout on the **same machine** using the same
Node version. Run the same copy of the harness against both; this keeps the
fixtures and measurement code fixed even when the baseline predates the script.
Use only trusted checkouts, since the harness loads their compiled JavaScript.
For example, with this repository as the candidate:

~~~sh
git worktree add --detach ../okproof-baseline origin/main
(cd ../okproof-baseline && npm ci && npm run build)
npm run build
node scripts/benchmark.mjs --checkout ../okproof-baseline > /tmp/okproof-baseline.json
node scripts/benchmark.mjs > /tmp/okproof-candidate.json
node scripts/benchmark.mjs --compare /tmp/okproof-baseline.json /tmp/okproof-candidate.json
~~~

Replace `origin/main` with the ref you want as the baseline. Use writable output
paths appropriate to your shell. Keep the baseline report
as the record of the revision, fixtures and environment. Prefer a quiet host;
if a change is flagged, repeat both runs before drawing a conclusion. Comparison
refuses different recorded environments, fixtures or sample counts. It reports
a regression when elapsed median or peak RSS increases by at least 50% **and**
by at least 5 ms or 16 MiB, respectively. These floors ignore small changes on
small fixtures. Findings are advisory, not exit failures; invalid reports exit
nonzero.

For a quick smoke run, add `--profile small --samples 1`. The defaults are both
profiles and five measured samples each; `--samples` accepts 1 through 15.
