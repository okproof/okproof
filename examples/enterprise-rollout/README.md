# Enterprise acceptance-evidence walkthrough

A fictional multi-tenant feature-flag control plane, exercised over real loopback HTTP by Node's native test runner. The example answers a question familiar to engineering leaders: **does a passing test job actually cover the required behavior?** It deliberately does not claim real customer use, production readiness, or cryptographic attestation.

## Reproduce

Use Node.js 20+ (the repository's supported floor; this capture was verified on Node 24.24.0) and an actual okproof CLI. To use the published release, retrieve the exact pinned package into a directory outside the checkout:

```sh
mkdir -p /tmp/okproof-rollout-cli
cd /tmp/okproof-rollout-cli
npm pack okproof@0.6.2
tar -xzf okproof-0.6.2.tgz
cd /path/to/okproof
node examples/enterprise-rollout/run.mjs --cli /tmp/okproof-rollout-cli/package/dist/src/cli.js --out /tmp/rollout-evidence
```

Or test the current source: `npm run build`, then `node examples/enterprise-rollout/run.mjs --cli dist/src/cli.js --out /tmp/rollout-candidate-evidence`. The same driver checks the current package against the same control set; it never downloads a package or accesses external services itself.

The published demonstration used the actual registry tarball whose SHA-512 matched the release artifact: `bf2875ed44d56d523b4441064603780d7100841d1a8829fb23707a99fe93b51ad2dfc6a40f37a46350ce594a70048df7f42e9db680e611687932b7ed428612a9`. See [v0.6.2 release](https://github.com/okproof/okproof/releases/tag/v0.6.2). The output folder contains the untouched native JUnit report for each run, exact gate JSON/text/stderr, runner stderr, and the observed `transcript.json`. No report is hand-written; counts come from the tagged testcase records, not version-specific native reporter footer comments. Loopback requests use an explicit direct HTTP agent and child processes exclude inherited proxy/environment gate settings. Each trial creates and removes an isolated fresh fixture directory; the regression only modifies that temporary service copy.

## Architecture and traceability

`HTTP request → authenticated tenant/role → validated mutation → compare-and-commit → flag state + ordered audit → native test report → okproof gate against #701`

| Criterion (in [proof](.okproof/701.md)) | Observable control |
| --- | --- |
| `701.tenant-boundary` | Other tenant's existing flag and audit denied; invalid credentials and read-only mutation rejected; state and audit unchanged. |
| `701.deterministic-allocation` | Repeated subject evaluations agree; 25→60→100% rollout preserves earlier enabled subjects and enables every sampled subject at 100%. |
| `701.idempotency` | Concurrent identical keys replay one result; later replay returns original revision; changed payload conflicts; another tenant uses its own key scope. |
| `701.optimistic-revision` | Two competing HTTP mutations against one revision: exactly one commits, one conflicts, one audit event. |
| `701.emergency-kill` | Kill disables evaluation, rejects reopen/stale writes, and remains final after actual competing update/kill requests. |
| `701.audit-history` | Only committed changes appear in monotonically ordered revision history, with non-secret actor ID, action and rollout percentage. |

The state machine uses one in-memory flag per tenant. Authentication is a deliberately public set of fixture identities (not reusable credentials); the actor ID, not the bearer string, is recorded in audit. Mutations validate request fields and body bounds and compare/commit synchronously after reading the request. Rollout updates require exact revision; a kill request can overtake a just-committed rollout and latches disabled state. Idempotent successful requests are scoped to a tenant and bound to actor/action/payload. No unlock endpoint is supplied.

## Actual published v0.6.2 evidence

| Run | Native runner | okproof gate | Criterion outcome |
| --- | --- | --- | --- |
| Required emergency check omitted | Exit 0, 5/5 pass | Exit 1, 5/6 met | Emergency kill untested |
| Full tagged HTTP tests | Exit 0, 6/6 pass | Exit 0, 6/6 met | All six meet default policy |
| Isolated emergency latch regression | Exit 1, 5/6 pass | Exit 1, 5/6 met | Emergency kill failed |
| Full run, strict assertions | Exit 0, 6/6 pass | Exit 1, 0/6 met | Assertion counts unknown |
| Omitted check, baseline of six | Exit 0, 5/5 pass | Exit 1, 5/6 met | Missing emergency evidence partial |

The native JUnit reporter omits assertion counts, even though the tests really execute Node assertions. Default compatibility policy accepts unknown counts; `--strict-assertions` correctly refuses to upgrade them to required proof. See [captured transcript](published-transcript.json) for exact gate outputs and exit codes. The local gate also explicitly warns that criteria were not compared against a base branch. In production CI retain the original test runner exit, use a reviewed proof baseline and matching commit, and apply the appropriate assertion/evidence policy.

## Boundaries

This is not a distributed control plane. One process serializes the compare-and-commit section; it cannot demonstrate cross-process transactions, durable idempotency, persistent append-only storage, key rotation, production identity federation, fault tolerance or external consistency. Subject allocation uses deterministic hashing, not a statistical guarantee. Audit history records local committed state transitions, not cryptographic integrity. Tests exercise only these six scoped requirements; they are not universal product correctness, security certification, production traffic or adoption evidence.
