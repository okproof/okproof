# Stable ids by default

`okproof sync` and the MCP criterion-writing tool assign stable `{#slug}` IDs
to new criteria by default, so inserting or removing a line does not move those
tags. For a hand-written line without a `{#slug}`, the parser still uses its
position. Use `okproof check` to print the tag in either case.

- `okproof sync` writes `- [ ] {#member-upgrade-pro} A member can upgrade to Pro` for a criterion it adds.
  Criteria already in a file keep the id they have. `okproof sync --positional-ids` (or OKPROOF_POSITIONAL_IDS=1) restores the old
  positional ids for new criteria.
- The `okproof_add_criterion` MCP tool writes a `{#slug}` id and returns the tag to use.
- `okproof migrate-ids [dir] [--tests <path|glob>] [--dry-run]` gives every positional criterion in the
  proof folder a slug and rewrites the matching `[okproof:<issue>.<n>]` tags (with or without a text
  hash) in the test files lint scans. Review the diff and have a code owner approve it: it is a
  proof file change.
- With `--base`, the gate warns about a proof file the pull request changed that still has positional
  ids. `okproof gate --strict-ids` (or `OKPROOF_STRICT_IDS=1`) makes that a failure.

Migration note: slugs are derived from the criterion text once, at migration time. Rewording a
criterion later does not change its id. This is a minor-version change to the file format; old files
work unchanged.
