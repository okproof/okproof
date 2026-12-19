# Known issues and review findings: status

Status of the known issues and review findings for okproof 0.4.0: security findings (H-, M-, L-), correctness and design points, work packages (WP-) and enhancements (E-), test findings (OK-1 to OK-11), product horizons (H1 to H3), and GitHub issues and pull requests by number. Each row says what the point is, its status, and where in the repository it is handled.

Status legend:

| Status | Meaning |
| --- | --- |
| done | The change is in the repository (code or docs), with a changelog fragment where users see it |
| documented | The behaviour is a stated limit or a design choice, written down in the docs |
| maintainer-action | Needs an account, a setting, a secret or another person; the steps are in [maintainer-actions.md](maintainer-actions.md) |
| open | Not started; tracked in [ROADMAP.md](ROADMAP.md) |

## A. Security findings

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| H-1 | Forged `verify-`/`diff-`/`revert-<n>.json` lifted a criterion to E3 | done | `src/evidence.ts`, `changelog.d/adversarial-evidence-binding.security.md`, [adversarial-evidence.md](adversarial-evidence.md) |
| H-2 | Criterion text and page snapshots in the verifier prompt undelimited; `held` was the model's word | done | `src/verify/agent.ts`, [trust.md](trust.md) ("What the verifier believes", threat-model notes), `changelog.d/verifier-injection-and-actor-origin.security.md` |
| M-1 | `existedBefore` ran `git show` with an unvalidated revision | done | `src/verify-findings.ts`, `changelog.d/verify-findings-hardening.fixed.md` |
| M-2 / WP-05 | PR code runs in a job with write permissions before the gate | done (code existed) and documented (template) | `okproof init --workflow --split`, [split-trust.md](split-trust.md), [docs/workflows/split-trust.yml](workflows/split-trust.yml), [fork-pull-requests.md](fork-pull-requests.md), [trust.md](trust.md) |
| M-3 | `replayWithActors` had no origin lock | done | `src/verify/sequences.ts`, `changelog.d/verifier-injection-and-actor-origin.security.md` |
| M-4 / WP-11 / #65 | Long-lived npm token; main-ancestry check only in `move-major-tag` | done (workflow) and maintainer-action (register the trusted publisher) | `.github/workflows/release.yml`, `changelog.d/release-gate.security.md`, [maintainer-actions.md](maintainer-actions.md) item 1 |
| L-1 | Broken-link check used `startsWith(origin)` | done | `src/verify/detectors.ts` (`isSameOriginUrl`) |
| L-2 | Writes into the proof folder followed symlinks | done | `src/safe-write.ts`, `changelog.d/worktree-symlinks.security.md`, `changelog.d/init-hardening.fixed.md`, `changelog.d/mcp-hardening.fixed.md` |
| L-3 | Deleting `repro/<id>.json` or editing `quarantine.json` was not flagged | done | criteria guard, `changelog.d/adversarial-evidence-binding.security.md` |
| L-4 | Ledger comment escaping | done | `src/comment.ts`, `changelog.d/output-escaping.fixed.md` |
| L-5 | `&#10;` in titles injected `::` commands | done | `changelog.d/parser-hardening.fixed.md`, `changelog.d/title-line-breaks.security.md` |
| L-6 | Quadratic closing-keyword and heading regexes | done | `changelog.d/parser-hardening.fixed.md`, `changelog.d/lint-regex.fixed.md` |
| L-7 | Test commands inherited the full environment | done | `src/scrub-env.ts`; `OKPROOF_INHERIT_ENV` in [environment.md](environment.md) |
| L-8 | `--remote-debugging-port=0` on a loopback port | done | `src/driver/launch.ts` (pipe transport by default; the port is a fallback) |
| L-9 | `attestation verify` lacked `--signer-workflow` and `--source-ref` | done | `changelog.d/attestation-pins.changed.md` |
| L-10 | Launchers run `npx --yes okproof@ver` without an integrity check | documented | [provenance.md](provenance.md), [adopter-checklist.md](adopter-checklist.md); the launchers pin the exact version |
| L-11 | Stop hook printed criterion text unquoted | done | `changelog.d/hooks-hardening.fixed.md`, [agent-hooks.md](agent-hooks.md) |
| L-12 | `insideRepo` was lexical only | done | `src/verify-findings.ts` (`realpathSync`) |
| L-13 | `persist-credentials: false` missing on checkouts | done | `changelog.d/ci-hardening.changed.md` |
| L-14 | `cla-check.yml` runs a script from the PR merge commit | documented | comment in the workflow; the check is advisory |
| L-15 | `move-major-tag` force-moves `v0` | documented | [github-action.md](github-action.md), [adopter-checklist.md](adopter-checklist.md) (pin by SHA); [maintainer-actions.md](maintainer-actions.md) item 7 |

## B. Correctness bugs

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| #44 | Retry-then-pass reported failed | done | `changelog.d/retry-as-flaky.fixed.md` |
| #45 | Criteria guard in a shallow clone compared with the base tip | done | `changelog.d/criteria-guard-merge-base.fixed.md`, `changelog.d/doctor-shallow-guards.changed.md` |
| #55 | Second heading without `#` merged criteria | done | `changelog.d/proof-second-heading.fixed.md` |
| #58, #59, #60 | Stale issues for merged features | maintainer-action | close them on GitHub |

## C. Doc, gate and design weaknesses

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| DOC-1 | trust.md vs gate on `verify-*.json` | done | [adversarial-evidence.md](adversarial-evidence.md), [trust.md](trust.md) |
| DOC-2 | Override labels are a soft control | documented | [known-limits.md](known-limits.md), [adopter-checklist.md](adopter-checklist.md) |
| DOC-3 | Lint upgrades E1 to E2 on static evidence | documented | [known-limits.md](known-limits.md), [assertion-proof.md](assertion-proof.md); recording "upgraded by lint" in the ledger is open |
| DOC-4 | Heuristics are English only; Python and Go coverage partial | documented | [known-limits.md](known-limits.md); non-English relevance (#39) is done |
| DOC-5 | Committed ledgers can be hand-written | documented | [trust.md](trust.md), [known-limits.md](known-limits.md) |
| DOC-6 | Protect hook covers only editing tools | documented | [agent-hooks.md](agent-hooks.md), [known-limits.md](known-limits.md) |
| REL-1 | Stamped build not re-tested | open | the release workflow stamps after the tests; a smoke test of the stamped build is not added |
| MCP-1 | `okproof_status` defaults differ from the Action | done | `src/policy.ts`, `changelog.d/mcp-shared-policy.fixed.md` |
| MCP-2 / WP-08 | MCP ingest skipped CTRF, caps, tag scope, quarantine; synchronous git | done for the ingest path and the policy; async git is open | `src/mcp/tools.ts`, `changelog.d/mcp-shared-policy.fixed.md` |
| VER-1 / #50 / WP-16 | Anthropic adapter untested against the live API | maintainer-action | [maintainer-actions.md](maintainer-actions.md) item 5 |
| VER-2 | Only the Anthropic direct API | open | [privacy.md](privacy.md) states it |
| VER-3 | No privacy or retention statement for `verify` | done | [privacy.md](privacy.md) |
| VER-4 | trust.md silent on prompt injection | done | [trust.md](trust.md) threat-model notes |

## D. CLI, code quality and build

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| CLI-1 | No `--help` or `--version` | done | `changelog.d/cli-help-and-strict-flags.fixed.md` |
| CLI-2 | Five argument-parsing styles; typos ignored | done for strict flags on `check` and `verify`; one parser and command table are open | `src/cli.ts` |
| CLI-3 | Two `packageVersion()`; duplicate git and path helpers | done for `packageVersion` and a shared git helper; the remaining helpers are open | `src/release-info.ts` |
| TS-1 | Ledger parsed without validation | done | `changelog.d/ledger-boundary-validation.fixed.md` |
| TS-2 | Ledger has no `schemaVersion` | done for `schemaVersion`; the alias duplicates (`run.commit` and `run.sha`) stay for compatibility | [spec/acceptance-proof-record.md](spec/acceptance-proof-record.md) |
| TS-3 | No exhaustive switch over `Verdict` | done | `assertNever` in `src/ledger.ts` |
| TS-4 | tsconfig strictness | partly done (`noImplicitOverride`, `noFallthroughCasesInSwitch`); `noUncheckedIndexedAccess` and the rest open | `tsconfig.json` |
| TS-5 | Trim the public exports | done | `src/index.ts` |
| DOCS-1 | One table of environment variables, tested | done | [environment.md](environment.md), `test/env-docs.test.ts` |
| DOCS-2 | json-output lists 6 of 8 verdicts | done | [json-output.md](json-output.md) |
| DOCS-3 | editor-integration contradicts the README | done | [editor-integration.md](editor-integration.md) |
| DOCS-4 | README split | done | [README](../README.md) plus the eight reference pages listed in its Documentation section; `llms-full.txt` regenerated |
| DOCS-5 | bestpractices answers outdated | done | [bestpractices-answers.md](bestpractices-answers.md) |
| DOCS-6 | `make-llms --check` not enforced | done | `.github/workflows/ci.yml` |
| DOCS-7 | CONTRIBUTING required checks | done | [CONTRIBUTING.md](../CONTRIBUTING.md) "Required checks", `scripts/apply-rulesets.ps1`; the live ruleset itself is a maintainer-action ([maintainer-actions.md](maintainer-actions.md) item 6) |
| DOCS-8 | Changelog dates, Breaking and Deprecated sections, deprecation window | done | [CHANGELOG.md](../CHANGELOG.md), [RELEASING.md](../RELEASING.md#deprecation-policy), `scripts/changelog.mjs` (`breaking` category) |
| DOCS-9 | Audit reports and launch kit out of the root | done: the point-in-time audit reports were removed (current review: [security-audit-2026-12.md](security-audit-2026-12.md)); the launch kit stays in `docs/launch/`, a subfolder that the site and `llms-full.txt` do not publish | |
| DOCS-10 | Playwright JUnit hides retries; privacy; EU AI Act | done | [recipes/playwright.md](recipes/playwright.md), [privacy.md](privacy.md) |
| MOD-1 | Split `lint.ts`; long functions | partly done (language rules in `src/lint-langs.ts`); the rest open | |
| MOD-2 | VS Code extension duplicates the hash and tag scan | open (guarded by a test) | `editors/vscode` |
| PERF-1 | Proof files re-read several times; stream large results | done for streaming large JUnit and CTRF results (#42); caching proof files is open | `src/results-stream.ts` |
| TEST-1 | Tautological and wall-clock tests | done | `test/` (see `changelog.d/release-hygiene.changed.md`) |
| BUILD-1 | Linter, coverage floor, Windows Node 20, eol conflict | partly done (Windows Node 20 and macOS in CI); linter and coverage floor open | `.github/workflows/ci.yml` |
| BUILD-2 | Version-sync test across launchers, CITATION, CHANGELOG | done | `test/release-hygiene.test.ts` |
| BUILD-3 | macOS untested in CI | done | `.github/workflows/ci.yml` |
| A11Y-1 | Site skip link, focus styles, CSP | done | `scripts/build-site.mjs`, `site/` |
| PR-1 | Cap pull request size | documented | [CONTRIBUTING.md](../CONTRIBUTING.md) (one change per pull request) |

## E. Packaging, CI and process

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| #56 | Build the Rust and Docker launchers in CI | done | `launchers` job in `ci.yml` (publishing them is a maintainer-action, [maintainer-actions.md](maintainer-actions.md) item 6) |
| #52 | VS Code publisher | maintainer-action | item 4 |
| #65 | npm trusted publishing | maintainer-action | item 1 |
| #53 | Signed commits on main | maintainer-action | item 2 |
| #51 | Integration test of the Action against a real repository | maintainer-action | item 5 |
| Dependabot PRs (#26-#29, #14, #22) and cooldown | Unhandled updates | cooldown done (`.github/dependabot.yml`); the open updates were handled in #78; later ones follow the normal review | |
| PRs #72-#76 | Matrix, `sync --from`, CI retry, cancel-superseded, fragments | done (superseded and merged through #77); close the old pull requests on GitHub (maintainer-action) | |
| #34 | Stable ids by default, migration command | done | `src/stable-ids.ts`, `okproof migrate-ids` |
| #35 | Tag hash 4 to 8 hex | done | `src/taghash.ts` |
| #41 | `doctor` warns about workflows that cannot publish a check run or use label overrides | done | `src/doctor.ts` |
| #46 | Reviewer table in the PR comment | done | Action input `reviewer-table` |
| NPM-1 | Deprecate the stub version; 0.1.0 without assets; old bug URLs; floating `v0` | maintainer-action | [maintainer-actions.md](maintainer-actions.md) item 7 |
| GOV-1 | Required checks, last-push approval, second code-owner account | maintainer-action | items 2, 3 and 6 |
| GOV-2 | CLA counsel review, patent clause, DCO author match | maintainer-action for counsel and the required-check decision; the DCO author match is done | [adopter-checklist.md](adopter-checklist.md), `changelog.d/ci-hardening.changed.md` |
| GOV-3 | OpenSSF fields | done (answers written) and maintainer-action (paste them, set the URLs) | [bestpractices-answers.md](bestpractices-answers.md#ready-to-paste-the-four-unfilled-passing-fields), item 8 |
| GOV-4 | SBOM, SPDX headers, licence list | done | [sbom-and-licences.md](sbom-and-licences.md), `scripts/make-sbom.mjs`, `release.yml`, `dependency-review.yml` |
| GOV-5 | Fix-time targets; deprecation window | done | [SECURITY.md](../SECURITY.md), [RELEASING.md](../RELEASING.md#deprecation-policy) |
| GOV-6 | ROADMAP, ADRs, succession plan | done | [ROADMAP.md](ROADMAP.md), [adr/](adr/), [succession.md](succession.md) (naming the backup is a maintainer-action) |
| GOV-7 | Unreleased gap: cut a release | maintainer-action | [RELEASING.md](../RELEASING.md) |
| GOV-8 / #54 | Independent reviewer, second maintainer | maintainer-action | item 3, [reviewers-wanted.md](reviewers-wanted.md) |
| GOV-9 | Adopter guidance: SHA pin, CODEOWNERS | done | [adopter-checklist.md](adopter-checklist.md), [github-action.md](github-action.md) |
| GOV-10 | Status badge for adopter repositories | open | |

## F. Features and enhancements

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| WP-13 / E4 | Red-first proof | done | `okproof red-first`, `test/red-first.test.ts` |
| WP-14 / E21 | Manual test evidence with signed testers | done | [manual-evidence.md](manual-evidence.md) |
| E24 | Defect lifecycle states | open | |
| E5 | Per-criterion mutation score | open | |
| E6 / #64 | Holdout criteria | done | [holdout-criteria.md](holdout-criteria.md) |
| E15 | Criterion-quality lint | open; guidance written | [criterion-quality.md](criterion-quality.md) |
| E16 / #63 / #47 | Cross-PR dashboard, hosted proof page | the static proof page (#47) is done (`okproof page`); the cross-PR dashboard is open | |
| E22 | Non-functional typed criteria | open | |
| E23 | Traceability export | partly done (`okproof matrix --json --html`); CSV and ReqIF open | `okproof matrix` |
| E25 / #61 / #62 / #73 | Issue sources and spec adapters | spec adapters done (`sync --from`, [spec-adapters.md](spec-adapters.md)); the issue source interface with Markdown and JSON export (#62) is done; live Jira, Linear, GitLab and Azure DevOps readers are open | |
| E26 | Multi-repo criteria | open | |
| E27 / #40 | SARIF; in-toto acceptance-proof predicate | the predicate exists (`src/attestation.ts`), SARIF is done (`gate --sarif`); the record is drafted in [spec/acceptance-proof-record.md](spec/acceptance-proof-record.md) | |
| E28 | Criterion-aware test selection; verify cost report | open | |
| E19 | Hook parity for Codex and Cursor | open | |
| #36 #37 #38 #39 #43 #48 #66 | More result formats, other tag mechanisms, more lint languages, non-English relevance, shard-safe reporter, Harden, semantic auditor | done | see the issue table below |
| #49 | Firefox and WebKit | open (design notes) | [browser-engines.md](browser-engines.md) |
| #67 / E18 | Demo repository and first-15-minutes guides | done for the demo and recipes | `examples/agent-demo`, [recipes/README.md](recipes/README.md), [adoption.md](adoption.md) |
| WP-15 | Acceptance Proof Record spec | done as a draft (fixtures still to publish) | [spec/acceptance-proof-record.md](spec/acceptance-proof-record.md) |
| WP-16 | Live-API verifier tests and benchmark | maintainer-action | item 5 |
| Mutation beyond JS/TS and Python | Extend mutation | open | [mutation-and-revert-check.md](mutation-and-revert-check.md) |

## G. Non-code and strategy

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| Reviewer and second maintainer (#54) | Recruit | maintainer-action | [reviewers-wanted.md](reviewers-wanted.md), [succession.md](succession.md) |
| WP-17 | Pilot plan with a testing team | done (template); running it is a maintainer-action | [pilot-plan.md](pilot-plan.md) |
| Adopter due diligence | Checklist | done | [adopter-checklist.md](adopter-checklist.md) |
| Partnerships and listings (CTRF, Spec Kit, OpenSpec, marketplace) | Outreach | maintainer-action | [maintainer-actions.md](maintainer-actions.md) item 6 |
| Strategy (1.0 to 5.0, scenarios, moat) | Not actionable in the repository; the first moves are the High findings, a published benchmark, frozen schemas, the spec and adapters | documented | [ROADMAP.md](ROADMAP.md) |

## Test findings (OK-1 to OK-11)

| ID | Summary | Status | Where |
| --- | --- | --- | --- |
| OK-1 | A weakened criterion passes without a git base | done | the gate now warns when run without `--base`; `changelog.d/criterion-tag-and-ticked.fixed.md` |
| OK-2 | Relevance lint is a keyword match, English forms only | documented | [weak-tests.md](weak-tests.md), [known-limits.md](known-limits.md) |
| OK-3 | JUnit has no assertion count | documented | [assertion-proof.md](assertion-proof.md), [recipes/e2e-junit.md](recipes/e2e-junit.md) |
| OK-4 | A committed ledger can be hand-written | documented | [known-limits.md](known-limits.md) |
| OK-5 | A tag typed inside a criterion's text | done | `changelog.d/criterion-tag-and-ticked.fixed.md` |
| OK-6 | `--help` not recognised | done | `changelog.d/cli-help-and-strict-flags.fixed.md` |
| OK-7 | A hand-ticked criterion is ignored silently | done | the gate prints a note |
| OK-8 | Verifier probes are generic | documented | [known-limits.md](known-limits.md) |
| OK-9 | Subtests via `t.test(...)` are invisible | done | `changelog.d/lint-subtests-quarantine-notes.fixed.md` |
| OK-10 | `brief-check` is English only | documented | [known-limits.md](known-limits.md) |
| OK-11 | Quarantine entries that match nothing are dropped silently | done | `changelog.d/lint-subtests-quarantine-notes.fixed.md` |

## Product horizons (H1 to H3)

| Item | Status | Where |
| --- | --- | --- |
| H1: finish the OpenSSF Passing fields; npm provenance through OIDC | done (answers, workflow) and maintainer-action (paste, register) | [bestpractices-answers.md](bestpractices-answers.md), item 1 |
| H1: trim the npm tarball | done (size is tested) | `test/release-hygiene.test.ts`, `scripts/pack-smoke.mjs` |
| H1: a technical launch with a blocked agent | done (demo), publishing is a maintainer-action | `examples/agent-demo`, `docs/launch/` |
| H2: official skill and a local MCP server | done | `skills/okproof`, `okproof mcp` |
| H2: recipes for Playwright, CTRF and e2e JUnit | done | [recipes/](recipes/README.md) |
| H2: assertion-proof compatibility matrix | done (it existed) | [assertion-proof.md](assertion-proof.md) |
| H3: optional semantic-sufficiency plugin | done as an unpublished package | `packages/semantic-auditor` |
| H3: adapters for Linear, Jira, spec files | spec files and the issue source interface done; live Jira and Linear readers open | [spec-adapters.md](spec-adapters.md) |
| H3: bus factor above 1 | maintainer-action | [succession.md](succession.md), [good-first-issues.md](good-first-issues.md) |

## Verification

Every change was checked against the findings above and the open issues; the security findings were reproduced as tests (`test/security-findings.test.ts`, one test per finding H-1, H-2, M-1, M-3, L-1 to L-13), and the full suite, the build, `make-llms --check`, `npm pack --dry-run` and `packages/semantic-auditor` were run. A row is "closed by code" only when the change is wired into a command and a test exercises it.

| Issue | Verdict | Evidence |
| --- | --- | --- |
| #34 stable ids by default | closed by code | `src/stable-ids.ts`, `sync`, MCP `add_criterion`; `test/stable-ids-default.test.ts`, `test/stable-ids.test.ts` |
| #35 8-hex tag hashes | closed by code | `src/taghash.ts`; `test/taghash.test.ts` |
| #39 relevance beyond English | closed by code | `src/lang.ts`, `relevance.ts`, `brief-check.ts`; `test/lang.test.ts` |
| #40 SARIF output | closed by code | `gate --sarif`, Action `sarif-file`; `test/sarif.test.ts` |
| #41 doctor workflow warnings | closed by code | `src/doctor.ts`; `test/doctor.test.ts` |
| #43 shard-safe reporter | closed by code | `src/playwright.ts`; `test/playwright-reporter.test.ts` |
| #46 reviewer table in the PR comment | closed by code | `ingest-run.ts`, Action `reviewer-table`; `test/reviewer-comment.test.ts` |
| #48 harden | closed by code | `okproof harden`; `test/harden.test.ts` |
| #64 holdout criteria | closed by code | `src/holdout.ts`, gate hook; `test/holdout.test.ts` |
| #66 semantic auditor package | closed by code (scaffold, not published) | `packages/semantic-auditor` (its tests pass), `src/auditor-hook.ts` |
| #36 more result formats | closed by code | TRX, TAP, Cucumber, Jest, Allure in `src/formats.ts`; `test/formats.test.ts`, `test/allure.test.ts` |
| #37 other ways to attach | closed by code | Playwright annotations, `mapping.json`, pytest markers (`src/mapping.ts`, `src/pytest-marker.ts`); `test/mapping.test.ts`, `test/pytest-marker.test.ts` |
| #47 proof page with history | partial: static page generator (`okproof page`); hosting is left to the adopter | `src/proof-page.ts`; `test/proof-page.test.ts` |
| #62 issue sources | partial: Markdown file and Jira/Linear/GitLab JSON exports; no live GitLab, Bitbucket, Jira or Linear API reader | `src/issue-sources.ts`; `test/issue-sources.test.ts` |
| #67 demo | partial: in-repo `examples/agent-demo` with a test, not a separate repository | `test/agent-demo.test.ts` |
| #56 launchers in CI | workflow added, not yet seen green (cargo and docker were not run here) | `ci.yml` `launchers` job |
| #65 trusted publishing | workflow changed; needs the npm trusted-publisher registration before the next release | `release.yml`, [maintainer-actions.md](maintainer-actions.md) |
| #38 Ruby, PHP, Rust lint | closed by code | `src/lint-langs.ts`; `test/lint-langs.test.ts` |
| #42 results over 50 MB | closed by code for JUnit and CTRF (streamed); other formats keep the size limit | `src/results-stream.ts`; `test/results-stream.test.ts` |
| #49 Firefox and WebKit | design notes only | [browser-engines.md](browser-engines.md) |
| #50 #51 #52 #53 #54 | maintainer or other people | [maintainer-actions.md](maintainer-actions.md) |
| #68 tracking issue | stays open | |

Security findings: H-1, H-2, M-1, M-3 and L-1 to L-13 are each reproduced by a passing test against the current code (L-10 by the launcher guard and the documented trust assumption).

Defects found by this check and fixed: TAP `ok 1 # SKIP [tag]` counted as a pass; TRX results were all dropped (camelCase attributes); the gate crashed with ENOENT when no `holdout.lock.json` existed; MCP `add_criterion` wrapped caller-written `{...}` flags in a slug so invalid ids were accepted; lint treated a second tag in the same title as a subtest; `sync --source` crashed on a bad source name or read error; `gate --sarif`, the reporter's results file and `migrate-ids` wrote through symlinks; new `OKPROOF_*` variables were undocumented; `llms-full.txt` was stale.
