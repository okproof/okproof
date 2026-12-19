# Succession plan

okproof has one maintainer today ([maintainers.md](maintainers.md)). This page says what happens if that person cannot continue, so adopters can judge the risk and the project can survive the event.

## What already protects continuity

- **Licence.** Apache-2.0: anyone may fork and continue. The name and logo are covered by [TRADEMARK.md](../TRADEMARK.md), so a continuing fork needs a different name unless the trademark is transferred.
- **Official releases follow a process, not a person.** Only `.github/workflows/release.yml` publishes, with npm provenance and a build attestation ([provenance.md](provenance.md)). A new maintainer can continue the line without the old one's machine.
- **No private knowledge.** Release steps are in [RELEASING.md](../RELEASING.md); manual steps are in [maintainer-actions.md](maintainer-actions.md); decisions are in [adr/](adr/).

## What is missing

1. A second person with **admin rights** on the GitHub organization, **publish rights** on the npm package and ownership of the registry accounts (npm, PyPI, crates.io, the container registry, the VS Code publisher, the MCP registry namespace).
2. A **written handover of accounts**: where the two-factor recovery codes are held and who may use them.
3. A named **backup maintainer**.

## The plan

| Trigger | Action |
| --- | --- |
| The maintainer announces a step back | Add a successor as organization owner and npm collaborator with publish rights; transfer registry ownership; update [maintainers.md](maintainers.md) and `.github/CODEOWNERS`; cut a release from the new account to prove the chain works. |
| No commits, releases or issue replies for 90 days and no announcement | Anyone may open an issue titled "Maintainer inactive". After 30 more days with no reply, the backup maintainer (once named) takes over the repositories through the organization's recovery process. |
| No backup maintainer exists | The last public release stays on npm; the repository is marked archived with a pointer to the best-maintained fork; the npm package gets a deprecation message pointing there. |

## Action for the maintainer

Name a backup maintainer and complete items 1 to 3 above; the steps are in [maintainer-actions.md](maintainer-actions.md) (independent reviewer and second maintainer). Until then the single-maintainer risk is real: pin the Action by commit SHA so a change in who controls the repository cannot change what your workflow runs.
