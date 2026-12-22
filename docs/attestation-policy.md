# Enforcing the attestation in a policy engine

With `attest: true` ([github-action.md](github-action.md#signed-ledgers)) the Action signs an
[in-toto](https://in-toto.io) statement whose predicate type is `https://okproof.dev/attestation/ledger/v1`. Its
subjects are the ledger files and the commit; its predicate says whether the gate proved the work:

```json
{
  "result": "proven",
  "repository": "owner/name",
  "commit": "<40 hex>",
  "runUrl": "https://github.com/owner/name/actions/runs/1",
  "okproofVersion": "0.5.0",
  "ledgers": [
    { "file": "ledger-142.json", "sha256": "<hex>", "issue": "142", "proven": true,
      "criteria": [{ "id": "142.login", "verdict": "met", "level": 2, "required": 2 }] }
  ]
}
```

A deploy pipeline or admission controller can then refuse a build whose acceptance criteria were not proven, the same
way it refuses an image without build provenance. The predicate is draft (RELEASING.md, per-format stability): pin the
okproof version your policy was written for, and read `okproofVersion`.

## Verify first

A policy only reads a predicate that was verified, so check the signature before the policy runs:

```sh
gh attestation verify ledger-142.json --repo owner/name \
  --predicate-type https://okproof.dev/attestation/ledger/v1 --format json > attestation.json
```

`npx okproof attestation verify ledger-142.json --repo owner/name` does the same and also exits non-zero when the
result is `not-proven`.

## Open Policy Agent (Rego)

```rego
package okproof

import rego.v1

default allow := false

predicate := input[_].verificationResult.statement.predicate

# Every attested run proved its work, at the evidence level each criterion requires.
allow if {
  predicate.result == "proven"
  every l in predicate.ledgers {
    l.proven
    every c in l.criteria {
      c.verdict == "met"
      c.level >= c.required
    }
  }
}

deny contains msg if {
  some l in predicate.ledgers
  some c in l.criteria
  c.verdict != "met"
  msg := sprintf("criterion %s of issue %s is %s", [c.id, l.issue, c.verdict])
}
```

Run it on the verified output: `opa eval -d okproof.rego -i attestation.json "data.okproof.allow"`.

## Kyverno (container images)

When the image built from the commit carries the attestation as well (attach it with
`cosign attest --type https://okproof.dev/attestation/ledger/v1 --predicate okproof-attestation.predicate.json`),
a cluster can refuse unproven images:

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-okproof-proven
spec:
  validationFailureAction: Enforce
  webhookTimeoutSeconds: 30
  rules:
    - name: acceptance-criteria-proven
      match:
        any:
          - resources:
              kinds: [Pod]
      verifyImages:
        - imageReferences: ["ghcr.io/owner/*"]
          attestations:
            - type: https://okproof.dev/attestation/ledger/v1
              attestors:
                - entries:
                    - keyless:
                        issuer: https://token.actions.githubusercontent.com
                        subject: "https://github.com/owner/name/.github/workflows/*"
              conditions:
                - all:
                    - key: "{{ result }}"
                      operator: Equals
                      value: proven
```

Narrow `subject` to the one workflow file that runs the gate, so no other workflow in the repository can produce an
attestation the cluster accepts.
