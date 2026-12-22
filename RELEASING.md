# Releasing okproof

Official versions are published only by `.github/workflows/release.yml`, when a
GitHub release is published. The workflow runs the tests, checks that the tag
equals `package.json`'s version, publishes to npm with a provenance
attestation, attests the tarball, attaches the tarball and its attestation bundle (okproof-<version>.intoto.jsonl) to the release, and then moves the `v0` tag to the released
commit so `uses: okproof/okproof@v0` follows it.

Nobody publishes from a laptop. Never run `npm publish` by hand: it would ship
without provenance.

## One time

1. **npm account.** Create one at npmjs.com and turn on 2FA (authorization and
   publishing). Create an npm organization if you want a home for later
   packages.
2. **Reserve the name.** `npm view okproof` returned 404 when this was written,
   so `okproof` is free; re-check with `npm view okproof` right before releasing.
   The first successful release claims the name. Also consider claiming the
   `@okproof` scope (create an npm org named `okproof`), since the bare
   name is a collision risk.
3. **Register a trusted publisher (no token).** On npmjs.com, open the package
   `okproof`, Settings, Trusted Publisher, GitHub Actions: organization `okproof`,
   repository `okproof`, workflow `release.yml`, environment `npm`. The workflow
   then publishes with a short-lived OIDC credential and `--provenance`, so no
   long-lived npm token exists to leak or rotate. (The package must already exist; the
   first ever publish of a new name needs a one-time manual publish.)
4. **Create the `npm` environment.** GitHub repo, Settings, Environments, New
   environment, name it exactly `npm`. Add yourself as a required reviewer, and
   restrict deployment to the `main` branch and `v*` tags.
5. **No secret is needed.** Delete any old `NPM_TOKEN` secret and revoke the token on npmjs.com.
6. **Check tag rules.** The workflow force-moves `v0`. If you use tag
   protection or a tag ruleset, let GitHub Actions (or the repo admin role)
   update `v0`, or the last job will fail after a successful publish.
7. **Check Actions settings.** Settings, Actions, General: workflow permissions
   may stay on read-only. The jobs request what they need.

## Every release

1. Pick the version (Semantic Versioning; the `v0` tag line only covers
   `v0.x.y`).
2. On a branch, bump `version` in `package.json` (and run
   `npm install --package-lock-only --ignore-scripts` so `package-lock.json`
   matches).
3. Move the `[Unreleased]` entries in `CHANGELOG.md` under a new
   `## [x.y.z] - YYYY-MM-DD` heading, and update the compare links if any.
4. Run `npm test` and `npm run smoke` locally. Both must pass.
5. Open a PR, wait for CI (which also runs the pack smoke test on Node 22),
   merge to `main`.
6. Create the GitHub release **from `main`**, with a tag that is exactly
   `v` plus the package version, for example:

   ```bash
   gh release create vX.Y.Z --target main --title "vX.Y.Z" --notes "See CHANGELOG.md"
   ```

   (or use the GitHub web UI: Releases, Draft a new release, choose a new tag
   `vX.Y.Z` on `main`, paste the CHANGELOG entry, publish). Do not mark it as a pre-release: the workflow
   moves `v0` only for tags that match `v0.X.Y`.
7. Approve the `npm` environment deployment when GitHub asks. The workflow then:
   - fails fast if the tag differs from `package.json`'s version;
   - runs `npm ci --ignore-scripts` and `npm test` on the unstamped source, as CI did;
   - then stamps the released commit into `src/release-info.ts` (`scripts/stamp-release.mjs`) and
     rebuilds, so the published package can write `uses: okproof/okproof@<sha> # vX.Y.Z` from
     `okproof init --workflow` (the tests never run on the stamped tree);
   - packs, writes the SBOM (`scripts/make-sbom.mjs`, SPDX JSON, attached to the release), attests the tarball (`actions/attest-build-provenance`), and runs
     `npm publish --provenance --access public --ignore-scripts`;
   - moves `v0` to the released commit.

   The Action's default runtime installs and verifies the published package of the exact version
   in `package.json` at the pinned commit, so a tag is only usable by consumers after step 7's
   publish has finished. Do not point `v0` (or tell anyone to pin) at a commit whose version is
   not on npm.

## Verify the release

```bash
npm view okproof version dist.tarball          # X.Y.Z
npm view okproof --json | grep -i provenance   # attestation present

# In a scratch project (not this repo):
mkdir /tmp/verify && cd /tmp/verify && npm init -y
npm i -D okproof
npm audit signatures                         # "verified registry signatures" and "verified attestations"
npx okproof nonsense; echo "exit $?"           # prints usage, exit 2: the CLI starts

# Tarball provenance, from a downloaded tarball:
npm pack okproof@X.Y.Z
gh attestation verify okproof-X.Y.Z.tgz --repo okproof/okproof

# The moving tag:
git ls-remote --tags https://github.com/okproof/okproof v0 vX.Y.Z   # same commit
```

## If something fails

- **Tag/version mismatch.** Nothing was published. Delete the release and tag,
  fix `package.json`, and create the release again.
- **Publish failed, nothing on npm.** Fix the cause (usually the token), then
  re-run the failed workflow run from the Actions tab. Re-running is safe: the
  same commit and tag are used.
- **Published, but `v0` did not move.** `move-major-tag` runs only after `publish` and
  `release-assets` both succeed. Fix the failed job and re-run it; `move-major-tag` follows.
- **Rolling back `v0`.** Run the **Repoint major tag** workflow from the Actions tab with the
  release tag `v0` should point at (for example the previous release). It accepts only an existing `v0.X.Y`
  tag on main, and runs in the `npm` environment, so it needs the same approval as a publish.
- **A bad version is live.** Do not unpublish. Run
  `npm deprecate okproof@x.y.z "reason"`, then release a fixed patch.

## Deprecation policy

What is public: the CLI commands and flags, the exit codes, the proof file format, the ledger and other JSON output (each carries a `schemaVersion`), the GitHub Action inputs and outputs, the environment variables in [docs/environment.md](docs/environment.md), and the exports of the package entry points (`okproof`, `okproof/driver`, `okproof/verify`, `okproof/playwright`). Anything else is internal.

Before 1.0 (the current state):

- A change that can break a working setup goes in the changelog under **Breaking**, with the migration step, and is never in a patch release.
- Where it is practical, a feature is first marked **Deprecated** in a minor release (the changelog names the version that removes it, the CLI prints a one-line warning that names the replacement), and removed no sooner than the **second minor release after** the one that deprecated it. Example: deprecated in 0.6.0, removed in 0.8.0 at the earliest.
- A security fix may break something without a window; the changelog says so under **Security**.
- A file format change raises its `schemaVersion`. Readers keep accepting the previous version for at least one minor release and refuse a newer one with "upgrade okproof".

From 1.0: removal needs a major release, a deprecation in a minor release at least 6 months before, and a migration command or note.

Per-format stability: the proof file format and the ledger JSON are public from 0.x and follow the rules above; the verifier's `verify-<n>.json`, `diff-<n>.json`, `revert-<n>.json` and `repro/<id>.json` files and the attestation predicate are draft (they may change in any minor release, with a changelog entry); the experimental surface is listed in [docs/ROADMAP.md](docs/ROADMAP.md).

## Node versions

`engines.node` is `>=20` for the core (proof files, ledger, gate, ingest, MCP
server, Playwright reporter). The Chrome driver and the verifier use Node's
built-in WebSocket and need Node 22 or later; `src/driver/cdp.ts` fails with
"The okproof browser driver needs Node 22 or later" otherwise. CI tests Node 20,
22 and 24. The release job builds, tests and publishes on Node 24, whose bundled npm
supports trusted publishing.

## After the publish: the Docker pin

`packaging/docker/Dockerfile` installs the published tarball and checks it against `OKPROOF_SHA512`. That hash can only be
known once the version is on npm. After the publish, set it to the hex of `npm view okproof@<version> dist.integrity`
(the command is in the Dockerfile header) in a small follow-up pull request. Until then CI builds the image against the
latest published version.
