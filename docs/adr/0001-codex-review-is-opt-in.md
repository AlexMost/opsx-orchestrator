# 1. Codex review is opt-in

Date: 2026-08-30

## Status

Accepted. Narrows a decision in the v1 spec (issue #1).

## Context

The v1 spec describes the review phase as *"two automated reviewers — Claude and Codex —
review the pull request in parallel panes"*, and lists `codex` among the prerequisites
`doctor` must check, together with cmux's Codex hooks.

Taken literally that makes Codex a hard requirement of the whole plugin: a developer who
only wants Claude to review still has to install Codex and let cmux write hooks into
`$CODEX_HOME`, or live with `doctor` failing forever. For a public plugin that is a
needless barrier, and it makes `doctor` report a problem the developer has no intention
of fixing.

## Decision

Codex review is a choice recorded in the user's config:

```json
"review": { "codex": { "enabled": true, "model": "gpt-5.6-sol" } }
```

- `review.codex.enabled` defaults to absent, which means off. `config init` asks for it and
  defaults to no.
- With it off, Claude reviews alone and **nothing** about Codex is required: `doctor` does
  not check `codex` on PATH and does not check or offer to install cmux's Codex hooks.
- With it on, `doctor` checks both and offers the hook install, exactly as the spec asks.

The Codex hooks check stays coupled to this flag because it exists only for Codex: the
master waits on `agent.hook.Stop`, and for a Codex pane those events come from cmux's Codex
hooks. No Codex reviewer, no reason to care.

## Consequences

- The default install has one fewer prerequisite, and `doctor` on a Codex-free machine is
  green rather than permanently one-problem-red.
- The review phase must read the flag before launching panes, and fall back to a
  Claude-only review when it is off (issue #7).
- The spec's "two reviewers" remains the recommended setup, not the required one.
