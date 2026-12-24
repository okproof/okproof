# Draft a proof file and test stubs from an issue

`okproof draft` is the first step on a new issue. It reads the issue's acceptance criteria, writes the proof file, and can
write one test stub per criterion, already tagged.

```sh
gh issue view 142 --json body --jq .body > issue.md   # or save the issue text any other way
npx okproof draft --issue 142 --title "Workspace theme settings" --issue-body issue.md --runner vitest
```

```text
okproof draft: wrote .okproof/142.md
okproof draft: wrote tests/okproof-142.test.ts
```

- **Criteria.** The issue's `- [ ]` checkboxes, the same ones `okproof sync` reads (under an "Acceptance criteria"
  heading when the issue has one). An issue without checkboxes can still be drafted: plain bullets under an
  "Acceptance criteria" heading are used, up to the next heading or paragraph. The words are the issue's own; nothing is
  generated.
- **Ids.** Each criterion gets a stable id (`{#member-select-theme}`), as `okproof sync` writes them
  ([stable-ids-default.md](stable-ids-default.md)), so a test tag survives reordering. An id the issue already gives is kept.
- **Stubs.** `--runner vitest|jest|playwright|node|pytest` writes one test per criterion that **fails** until it is
  replaced by a real test, so a stub never meets a criterion, and the first run is red, as
  [red-first proof](red-first.md) wants. pytest stubs use the `okproof` marker ([other-ways-to-attach.md](other-ways-to-attach.md)).
  Vitest, Jest and Playwright write `tests/okproof-<issue>.test.ts`. pytest writes `tests/test_okproof_<issue>.py`.
  The native Node runner writes `tests/okproof-<issue>.test.mjs`; run `node --test` from your project root to discover
  it without a TypeScript loader. Use `--tests-out` to choose a different path for any runner.
- **Never overwrites.** If the proof file or the stub file exists, nothing is written. Use `okproof sync` to update a
  proof file from a changed issue.
- `--dry-run` prints both files and writes nothing.

An agent can run it too: give it the issue, let it draft, then replace each stub until `okproof gate` passes
([agent-platforms.md](agent-platforms.md)).
