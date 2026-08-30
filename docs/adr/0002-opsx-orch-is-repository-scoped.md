# 2. opsx-orch is repository-scoped

Date: 2026-08-30

## Status

Accepted. Replaces the project registry described in the v1 spec (issue #1).

## Context

The v1 spec has a global tool: a user-level config at `$XDG_CONFIG_HOME/opsx-orchestrator/`
holding a *project registry* of aliases to paths (*"a project registry of aliases to paths in
the config, so that I can say `neuro-vault` instead of typing a path"*), and an entry point
that takes the project as its first argument: `opsx-orch new <project-alias-or-path> "<description>"`.

That registry was the only machine-specific thing in the whole config, and it existed only to
turn a name back into a directory the developer was often already standing in. It also has to
be maintained: every new project means editing the config before the tool can touch it.

Claude Code plugins can be installed per project (`--scope project` declares them in the
project's `.claude/settings.json`). If the plugin lives in the project, the project is already
known.

## Decision

opsx-orch works on the repository containing the current directory, found with
`git rev-parse --show-toplevel`.

- **No project registry, no project argument.** `opsx-orch new "<description>"` orchestrates
  the repository you are in. Outside a git repository every command stops with a clear error
  rather than guessing.
- **Config: `.claude/opsx-orch.json` in the repository**, committed with it. It holds the
  per-phase model, effort and permission mode and the optional `review.codex` block — no
  paths, nothing machine-specific — so the whole team shares one set of phase settings, and
  a fresh clone is configured already.
- **State: `.git/opsx-orch/`**, one JSON file per change. Never committed, gone when the clone
  is, and visible from the change's worktree because git shares one common directory. Resolve
  it with `git rev-parse --git-common-dir`, which is returned *relative to the current
  directory*, not to the repository root.

## Consequences

- The `opsx-orch project <alias>` command disappears, and with it the last reason for a
  user-level config: there is no `$XDG_CONFIG_HOME/opsx-orchestrator/` any more.
- `doctor` gains a `repository` check and reports the config found for that repository, so
  running it in the wrong directory is visible rather than silent.
- Installing the plugin becomes a per-project step. That is one more step for a new project
  and one less thing to configure afterwards.
- The tickets that mention a project argument (#3 in particular) change shape: `new` takes
  only a description or change name.
- Two projects can hold different phase settings without any per-project override mechanism —
  the thing the spec explicitly kept out of scope is now simply how it works.
