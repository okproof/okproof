# Stop until proven, on any coding agent

[agent-hooks.md](agent-hooks.md) wires okproof into Claude Code. Every other agent platform can be held to the same rule
with one contract: **the agent may not report the task done until `okproof gate` exits 0.** This page states the contract
and how to apply it on the platforms that run agents unattended.

## The contract

| Exit code of `npx okproof gate --results <file>` | Meaning | What the agent does |
| --- | --- | --- |
| 0 | Every criterion is met | It may say the task is done. |
| 1 | Not proven | Keep working. The output names each unmet criterion and what to do about it. |
| 2 | Usage or read error (no results file, bad flag, unreadable proof file) | Fix the command or run the tests first; this is not a verdict. |

For a list the agent can work through, use the MCP tool `okproof_status` with `json: true` (`okproof mcp`). It returns
`{ done, met, total, todo: [{ issue, id, verdict, action, tag }] }`, one todo item per unmet criterion. Call it, do the
first item, re-run the tests, call it again, until `done` is true.

Two rules make the contract hold whoever the agent is:

- The agent must not edit `.okproof/`. Protect it with CODEOWNERS and make the gate a required check; the gate's
  criteria and tamper checks then fail a pull request that weakens a criterion or a test ([attacks-blocked.md](attacks-blocked.md)).
- The verdict that counts is the one CI computes from CI's own test run ([trust.md](trust.md)), not the agent's local run.
  The local loop only saves the agent a round trip.

## Instructions file (AGENTS.md and similar)

Most agents read a repository instructions file: `AGENTS.md` (OpenAI Codex, Cursor, Jules, Aider and others),
`.github/copilot-instructions.md` (GitHub Copilot), `.cursor/rules/` (Cursor). `okproof init --agents` writes a
definition-of-done section into `AGENTS.md` that pins the okproof version; copy that section into the file your agent
reads, or use this short form:

```md
## Definition of done

A task is done only when `npx okproof gate --results <results file>` exits 0 after running the tests.
- Read the criteria first: `npx okproof check`.
- Tag each test with the criterion it proves: `[okproof:<id>]` in its title.
- Exit 1: read the unmet criteria it lists, fix the code (never the criterion or the test's assertions), re-run.
- Never edit files under `.okproof/`.
```

## GitHub Copilot coding agent

The agent works in a pull request, so the Action is the gate: add it as a required check
([github-action.md](github-action.md)). The agent sees the failing check and the okproof comment on its pull request and
keeps iterating. Add the instructions above to `.github/copilot-instructions.md`, and install the project's test
dependencies in `.github/workflows/copilot-setup-steps.yml` so the agent can run the gate itself.

## Cursor background agents, OpenAI Codex, Devin, Jules

These run in a cloud sandbox and open a pull request at the end. Give them the instructions file above, and register
the MCP server where the platform supports MCP (`npx okproof mcp` over stdio) so they can call `okproof_status`. The
required check on the pull request is what enforces the contract; the instructions make the agent meet it before it
asks for review instead of after.

## Any other runner

Wrap the agent's "done" step in a script:

```sh
npm test -- --reporter=junit --outputFile=results.xml || true
npx okproof gate --results results.xml   # exit 0: done; 1: not proven, hand the output back to the agent
```

Hand the gate's output back to the agent as its next instruction while the exit code is 1, with a limit on the number
of rounds.
