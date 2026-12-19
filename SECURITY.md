# Security policy

## Supported versions

okproof is pre-1.0. Only the latest release gets security fixes.

## Reporting a vulnerability

Please report privately through GitHub:
**Security → Report a vulnerability** on
[okproof/okproof](https://github.com/okproof/okproof/security/advisories/new).

Don't open a public issue for a security problem.

You'll get an acknowledgement within 3 working days and a status update within
10. Once a fix ships, we'll credit you in the advisory unless you'd rather stay
anonymous.

## Fix-time targets

These are targets from a solo maintainer, not guarantees. They count from when the report is confirmed.

| Severity | Target for a fix and release |
| --- | --- |
| Critical or high | 14 days |
| Medium | 30 days |
| Low | 90 days, or the next release |

If a fix will take longer, you get a message saying why and a new date. Please keep the report private until a fixed version is published, or for 90 days after the report, whichever comes first; we will agree an earlier date with you when a fix is out. A confirmed vulnerability gets a GitHub security advisory and a CVE through GitHub when it affects a published version. Fixes ship in the next release; older 0.x versions are not patched.

## Scope

okproof reads proof files and test results, and writes ledgers. Reports we
especially want:

- A way to make a ledger say "proven" when a criterion did not pass
- Path traversal or code execution through proof files or options
- Leaking secrets or trace contents into ledgers or PR comments
