# Issue sources

`okproof sync` reads the text of an issue from a source. The sources share one small interface (`IssueSource` in
`src/issue-sources.ts`: a `name` and `read(ref)` returning `{ title, body, updatedAt? }`). Every reader is read-only.

| Source | Use | Needs |
| --- | --- | --- |
| GitHub | `okproof sync --issue 142` | `GITHUB_TOKEN` or `GH_TOKEN` for private repositories; `--repo` or `GITHUB_REPOSITORY` |
| Markdown file in the repository | `okproof sync --issue 142 --source markdown --ref docs/specs/login.md` | nothing |
| JSON export (Jira, Linear, GitLab) | `okproof sync --issue 142 --source json-export --ref export.json#PROJ-12` | nothing |

`--issue <n>` names the proof file (`.okproof/<n>.md`) for every source. The title is `--title`, else the source's.
`--source` combines with `--from` (spec formats), `--table` and `--check` like `--body-file` does, and not with `--push`.

## Markdown file

The file is the body: `- [ ]` lines become criteria. The title is the first heading.

## JSON export

Export the issue with the tracker's own tool or API and commit or pass the file; okproof makes no call to Jira,
Linear or GitLab, so it needs no token for them. Shapes read:

- Jira: `{ "fields": { "summary": "...", "description": "..." } }`. A Jira Cloud description in Atlassian Document
  Format is flattened to text, a list item becoming a `- [ ]` line.
- Linear: `{ "title": "...", "description": "..." }`, optional `updatedAt`.
- GitLab: `{ "title": "...", "description": "..." }`, optional `updated_at`.
- Generic: `{ "title": "...", "body": "..." }`.

A file holding an array, or `{ "issues": [...] }`, needs `path#key` where key matches `key` (Jira), `iid` or `id`
(GitLab), `identifier` or `number` (Linear).

## Writing another source

Implement `IssueSource` and call `syncProofFile` with the result. A network reader should validate every part of the
URL it builds, use only read-only calls and take its token from an environment variable, as the GitHub reader does.
Live GitLab, Bitbucket, Jira and Linear API readers are not built; the JSON export covers them without a token.
