---
name: opsx-orch
description: "Run one OpenSpec change end to end as cmux workspaces — set up and diagnose the toolchain, resolve project aliases, and drive the propose → apply → review pipeline from a master session."
---

# opsx-orch

One OpenSpec change, one master session. The master owns a cmux workspace group for the
lifetime of the change, launches each phase as a fresh session in the change's worktree,
and stops only at human gates.

The plugin is installed into a project and works on **the repository the developer is
standing in** — there is no project registry and no path to pass.

**Thin skill, fat scripts.** Every deterministic step is a script with a command-line
interface. This skill sequences those scripts, writes digests and holds the gate dialogue —
it never parses cmux output itself.

## The entry point

`opsx-orch` lives at `${CLAUDE_PLUGIN_ROOT}/bin/opsx-orch.mjs` and runs directly under
Node 24 or newer, with no build step and no runtime dependencies.

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/opsx-orch.mjs" doctor
```

| Command | What it does |
| --- | --- |
| `doctor [--yes]` | Reports every prerequisite line by line. Checks `codex` and cmux's Codex hooks only when the config sets `review.codex.enabled`, and offers to install the hooks when they are missing (they count as present only when `hooks.json` holds them *and* Codex's `hooks` feature is on). `--yes` installs them without asking. |
| `config init` | Walks through creating this repository's config: model / effort / permission mode per phase, then whether Codex reviews alongside Claude. |
| `config path` | Prints the config file path. |

Any command that needs a config and does not find one runs the walkthrough first, so the
first run is one guided step rather than a README to follow. Outside a git repository every
command stops with a clear error instead of guessing.

## Where things live

- **Config** — `.claude/opsx-orch.json` in the repository, committed with it. Holds the
  per-phase model, effort and permission mode and the optional `review.codex` block. It
  carries no paths and nothing machine-specific, so the whole project shares it.
- **State** — `.git/opsx-orch/`, one JSON file per change. Never committed; gone when the
  clone is. Worktrees see the same directory, since git shares one common dir.

Truth about phase completion always comes from OpenSpec's artifact status, never from the
state file.

## Operating rules

These hold for every phase the master drives:

1. **Never take focus.** Every cmux command that creates or messages a workspace, pane or
   surface passes `--focus false`. The pipeline unfolds while the developer types elsewhere.
2. **A stop is not a completion.** After a phase session stops, consult OpenSpec's artifact
   status: complete → move on; incomplete but waiting for input → notify and keep waiting;
   incomplete with nothing pending → hand it to the developer.
3. **No automatic retries or "continue" nudges.** Tokens are never burned blind.
4. **No hooks are injected into phase sessions.** Waiting happens through cmux's event
   stream (`agent.hook.Stop`), which is why `doctor` cares about the Codex hooks — but only
   when Codex is a reviewer. With `review.codex.enabled` off, Claude reviews alone and
   nothing about Codex is required.
5. **Gates are human.** The proposal digest, the review digest and the clean-up card are
   `AskUserQuestion` cards in the cmux Feed; the master decides nothing a human should.

## Status

The setup surface — `doctor`, `config`, `project` — is implemented. The pipeline commands
(`new`, phase launch, gates, review, clean-up) are landing ticket by ticket; see the
repository's GitHub issues.
