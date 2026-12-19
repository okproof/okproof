# Maintainer actions

Items that need repository-admin rights, a secret, a registry account or another person, so a pull request cannot do them. Each has the exact steps. Tick them off and delete the entry when done.

## 1. npm trusted publishing (issue 65)

The release workflow no longer uses an npm token. Before the next release:

1. npmjs.com, package `okproof`, Settings, Trusted Publisher, GitHub Actions.
2. Organization `okproof`, repository `okproof`, workflow filename `release.yml`, environment `npm`. Save.
3. GitHub, Settings, Environments, `npm`: delete the `NPM_TOKEN` secret.
4. npmjs.com, Access Tokens: revoke the old token.
5. Cut the next release as usual (RELEASING.md). The publish step should print a provenance statement.

## 2. Require signed commits on main (issue 53)

1. Settings, Rules, Rulesets, "Protect main" (or Branches, branch protection).
2. Enable "Require signed commits".
3. Make sure every maintainer has a signing key registered (GitHub, Settings, SSH and GPG keys) and `git config commit.gpgsign true`.
4. Also restrict who may force-move the `v0` tag (Rules, Tag rulesets) except the release workflow.

## 3. Independent reviewer and second maintainer (issue 54)

1. Find a person who is not one of the current maintainer accounts (see docs/reviewers-wanted.md).
2. Add them as a collaborator with Write access; add them to `.github/CODEOWNERS` for `.okproof/`, `.github/` and `action.yml`.
3. Update docs/maintainers.md: their name, what they may release, and the succession plan (who can publish if the current maintainer is unavailable).
4. In the ruleset set "Require approval of the most recent reviewable push" and keep "Require review from Code Owners".

## 4. VS Code extension publisher (issue 52)

1. Create a publisher at <https://marketplace.visualstudio.com/manage> (Microsoft account).
2. Put its id in `editors/vscode/package.json` as `publisher`.
3. Create a Personal Access Token (scope: Marketplace, Manage) and store it as a secret named `VSCE_PAT` in a protected environment.
4. `cd editors/vscode && npx @vscode/vsce package`, test the `.vsix`, then `npx @vscode/vsce publish`.
5. Also publish to Open VSX if wanted (`npx ovsx publish`).

## 5. Live API tests (issues 50 and 51)

These need real credentials and a real repository, so they run only when you opt in.

1. Verifier (issue 50): create a repository secret `OKPROOF_ANTHROPIC_API_KEY` with a low spend limit. Add a scheduled or manual workflow that runs the verifier tests against the live API with that secret, never on pull requests from forks.
2. Action and check-run API (issue 51): create a throwaway repository, install the Action there at a commit SHA, open a pull request with a known-good and a known-bad proof, and assert the check run conclusion and the comment through the API with a fine-grained token limited to that repository.

## 6. Repository settings and registry accounts

- Branch ruleset: require the checks `test`, `launchers`, CodeQL, DCO, dependency review and the Action self-test (scripts/apply-rulesets.ps1 lists the names); then update CONTRIBUTING.md to match.
- OpenSSF Best Practices (project 17307): set the repository and homepage URLs to okproof/okproof, and answer the open criteria (see docs/bestpractices-answers.md).
- Publish the launchers after each npm release (packaging/README.md): PyPI, crates.io, container registry. CI builds them but publishing needs your accounts.
- `npm deprecate okproof@0.0.0-stage "placeholder"` if that stub still exists.
- Counsel review of CLA.md (patent clause) or move to DCO only; decide whether the CLA check becomes required.
- Pilot with a testing team, outreach to the CTRF and spec-tool maintainers, and a marketplace listing for the Action: all people work, not code.

## 7. npm hygiene

Registry state that only an npm account owner can change. Each step is safe to repeat.

1. **Placeholder version.** `npm view okproof versions --json`. If `0.0.0-stage` is listed: `npm deprecate okproof@0.0.0-stage "placeholder, do not use"`.
2. **Versions with no release assets or attestation.** 0.1.0 was published before releases carried a build attestation and tarball. Either attach what exists to its GitHub release, or say so in the release notes; do not unpublish.
3. **Old bug-tracker URLs.** Versions 0.1.0 to 0.3.0 carry a `bugs` URL that points at the previous repository path, and published metadata cannot be edited. `repository`, `bugs` and `homepage` in the current `package.json` already point at okproof/okproof, so a new release fixes it for new installs. For the old versions either leave them, or deprecate them with a message that names the right place: `npm deprecate "okproof@>=0.1.0 <0.4.0" "Please upgrade; report problems at https://github.com/okproof/okproof/issues"`. A deprecation prints a warning at install, so use it only if you want users to move.
4. **Check the package page after each release.** `npm view okproof repository.url bugs.url homepage dist-tags`; `latest` must be the newest stable version, and there must be no stray tag.
5. **Floating `v0` tag.** It is moved by the release workflow. Keep recommending SHA pins (README, docs/adopter-checklist.md) and restrict who may move it (item 2).
6. **Two-factor.** `npm profile get` shows 2FA enabled for authorization and publishing; confirm each maintainer account has it.

## 8. OpenSSF Best Practices form

Paste the four unfilled Passing answers from [bestpractices-answers.md](bestpractices-answers.md#ready-to-paste-the-four-unfilled-passing-fields), then set the repository and homepage URLs on the project page.

## 9. Second maintainer, succession and pilot

[succession.md](succession.md) lists what a second maintainer needs (organization and registry access, account recovery notes, a named backup); [pilot-plan.md](pilot-plan.md) is the plan to run with the first testing team.
