# Good first issues

Start with the issues that are open now:

- [Good first issues](https://github.com/okproof/okproof/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22): scoped tasks intended for a first contribution.
- [Help wanted](https://github.com/okproof/okproof/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22): tasks where maintainer input may help before you start.

## Pick a task

1. Read the issue's acceptance criteria and recent comments. Check whether someone is already working on it or has linked a pull request.
2. If the task is available, comment on the issue with the part you plan to take and ask about anything unclear. If nothing fits, propose a small documentation fix, test fixture, or runner recipe.
3. Follow [CONTRIBUTING.md](../CONTRIBUTING.md) to set up your fork, sign off your commits, and complete the first-pull-request checklist.

## Make the change easy to review

- Keep the pull request focused on one task and link the issue. Explain what changed and how you checked it.
- For a behaviour change, include a regression test. For documentation or a runner recipe, verify the links and commands you changed.
- If you add a test fixture, use a minimal, sanitized example and record the runner version and how to reproduce it. Start with the [existing runner fixtures](../test/fixtures/runners/).
- Add a [changelog fragment](../changelog.d/README.md); do not edit `CHANGELOG.md` directly.

For a security concern, use the private route in [SECURITY.md](../SECURITY.md) instead of a public issue.
