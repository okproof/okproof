# Stable criterion ids

**Recommended for every proof file that outlives one pull request.** A positional id is only
the line's position, so editing the list above it re-points your tags at different
criteria without any test failing. A stable id is part of the criterion, not of its position.
Without stable ids, `okproof sync` warns when it renumbers (`[okproof:142.3] -> [okproof:142.2]`),
and the gate marks a committed ledger STALE when the text under an id changed; neither
can see a re-pointing when a gate rebuilds its ledger from this run's tests alone.

If a criterion line has no `{#slug}` prefix, its ID is its position: a third
checklist item in `.okproof/142.md` is `142.3`. Insert or remove a line above
it and later positional IDs shift. `okproof sync` generates stable IDs for new
criteria by default; it does not convert existing positional lines. See
[stable ID defaults](stable-ids-default.md) for migration.

Give a criterion a stable id with a `{#id}` prefix:

```md
## #142 Auth
- [ ] {#login} A user can sign in
- [ ] A user can reset a password
- [ ] {#sign-out} A user can sign out
```

The ids are `142.login`, `142.2` and `142.sign-out`. Tag tests with
`[okproof:142.login]`. Lines without `{#...}` keep their positional id, so
existing proof files work unchanged.

Rules: the id uses only `a-z`, `0-9` and `-`, contains at least one letter, and
is unique within the file. `okproof check`, `sync`, `gate` and `lint` reject
anything else with a message.

`okproof sync` keeps the `{#id}` when it rewrites a proof file and matches
criteria by their text, so ids do not move when the issue's checkboxes are
reordered, added or removed. A `{#id}` written in the issue's checkbox text is
adopted by sync. Ids are matched as plain strings everywhere (ledger, gate,
lint, MCP tools).
