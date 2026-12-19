# 0001: Zero runtime dependencies

Status: accepted
Date: 2026-11-24

## Context

okproof runs inside CI with permission to write check results and comments, and reads files an untrusted pull request controls. Every installed package is code that runs there.

## Decision

The published package has no runtime dependencies. Parsers are hand-written and linear-time; no `RegExp` is built from input. Development dependencies (TypeScript, type definitions, fast-check) are allowed. The VS Code extension is a separate package and may have its own.

## Consequences

Smaller supply-chain surface and fast cold starts, at the cost of writing small parsers ourselves and testing them with fuzzing. Adding a runtime dependency needs a new ADR.
