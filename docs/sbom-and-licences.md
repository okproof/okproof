# SBOM, licences and SPDX headers

## Software bill of materials

okproof has **no runtime dependencies** (`package.json` lists none; `@anthropic-ai/sdk` is an optional peer dependency you install yourself for the verifier). So the SBOM of what you install is one package.

- Each release attaches `okproof-<version>.spdx.json` (SPDX 2.3 JSON) next to the tarball and its attestation. The release workflow produces it with `scripts/make-sbom.mjs`, which wraps `npm sbom` (built into npm, no new dependency), leaves out development dependencies, and **fails the release if the document lists anything besides okproof**: a new runtime dependency cannot ship unnoticed.
- Make your own for a checkout: `node scripts/make-sbom.mjs --check` (writes `okproof-<version>.spdx.json`), or `npm sbom --sbom-format spdx --omit dev` in a project that installs okproof, which also lists your own dependencies.
- The SBOM is not signed on its own. Verify the release assets you download against the build attestation ([provenance.md](provenance.md)).

## Licence allowlist

okproof is Apache-2.0 ([LICENSE](../LICENSE), [NOTICE](../NOTICE)).

Licences accepted for any dependency, runtime or development, without discussion:

`Apache-2.0`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `BlueOak-1.0.0`, `CC0-1.0`, `Unlicense`

Anything else needs a maintainer's written reason in the pull request first. The dependency-review workflow enforces the complement: it denies the copyleft and non-commercial families (GPL, AGPL, LGPL, SSPL, BUSL, CC-BY-NC) on every pull request and blocks moderate-or-worse vulnerabilities. It is a deny list, not an allow list, because the action cannot take both and an allow list fails on a package whose licence field is missing; the allowlist above is applied in review.

Current state (checked from `package-lock.json`): every locked package is MIT or Apache-2.0, and all are development dependencies.

A new **runtime** dependency also breaks the project's first rule ([ADR 0001](adr/0001-zero-runtime-dependencies.md)) and needs a decision record, not only a licence check.

## SPDX headers and REUSE

Policy:

- The licence is declared once, in `LICENSE` and the `license` field of `package.json`. Source files **need no per-file header**.
- A header `// SPDX-License-Identifier: Apache-2.0` is welcome on a new file and is never required in review. Do not rewrite existing files only to add one.
- Files copied from another project keep their original notice and SPDX identifier, and the licence must be on the allowlist.
- REUSE compliance (a `REUSE.toml` plus headers) is not adopted. Revisit if a downstream user needs it; an automated, no-code-change way is a single `REUSE.toml` that annotates `**` as Apache-2.0.
