# opsx-orchestrator

Claude Code plugin that orchestrates OpenSpec phases (`propose → apply → review`) as cmux
workspaces: one master session per change, human gates between phases, no manual glue
between sessions.

Running one OpenSpec change by hand means three or more separate Claude Code sessions, each
opened in the right directory with the right model and the right `/opsx:<phase>` command.
That glue is toil. `opsx-orch` starts a **master** session that owns a cmux workspace group
for the lifetime of a change, launches each phase in the change's worktree, waits for it
without polling, and stops only where a human adds value: the proposal gate, the review
digest, and clean-up after the pull request is merged.

## Requirements

- macOS with [cmux](https://cmux.com) installed
- Node 24 or newer (the scripts run under native type stripping — no build step)
- `openspec`, `gh` and `claude` on PATH
- `codex` **only if** you turn Codex on as a second reviewer (`review.codex.enabled`)

## Install

```bash
git clone https://github.com/AlexMost/opsx-orchestrator.git
cd opsx-orchestrator
claude plugin marketplace add .
claude plugin install opsx-orchestrator@opsx-orchestrator
```

Then check the machine and create the config in one guided step:

```bash
node bin/opsx-orch.mjs doctor
```

`doctor` reports cmux, openspec, gh, claude, the Node version and the config, line by line.

Codex is opt-in. `doctor` says nothing about `codex` or cmux's Codex hooks unless your
config sets `review.codex.enabled` — turn it on and it checks both, and offers to install
the hooks when they are missing (`--yes` installs them without asking). The hooks count as
present only when `$CODEX_HOME/hooks.json` holds cmux's hooks *and* Codex's `hooks` feature
is enabled — without both, the `Stop` events the master waits on never arrive.

## Commands

| Command | What it does |
| --- | --- |
| `opsx-orch doctor [--yes]` | Check every prerequisite and the config. |
| `opsx-orch project <alias>` | Print the checkout a project alias points at. |
| `opsx-orch config init` | Create or replace the config, interactively. |
| `opsx-orch config path` | Print the config file path. |

## Config

Lives at `$XDG_CONFIG_HOME/opsx-orchestrator/config.json` (`~/.config/...` by default) and
is created on the first run. Paths, models and projects are yours — nothing
machine-specific lives in the plugin.

```json
{
  "version": 1,
  "projects": {
    "neuro-vault": "/Users/you/git/neuro-vault"
  },
  "phases": {
    "propose": { "model": "fable", "effort": "high", "permissionMode": "auto" },
    "apply": { "model": "opus", "effort": "medium", "permissionMode": "auto" },
    "review": { "model": "opus", "effort": "high", "permissionMode": "auto" }
  },
  "review": { "codex": { "enabled": true, "model": "gpt-5.6-sol" } }
}
```

The `review` block is optional and Codex review is off without it: Claude reviews alone, and
nothing on the machine needs `codex`. Set `review.codex.enabled` to `true` to add Codex as a
second reviewer; `review.codex.model` is optional even then, and without it Codex uses its
own configured model. `doctor` validates the file and names the offending key when something
is wrong.

## Development

Zero runtime dependencies, no build step. The dev dependencies are only for typechecking.

```bash
node --test          # the whole suite
npm run typecheck    # tsc --noEmit (needs npm install first)
```

Tests drive the scripts through their command-line interface against fake `cmux`,
`openspec` and `gh` executables placed first on PATH, an isolated HOME and XDG layout, and
a real temporary git repository with a bare remote. See `test/helpers/harness.ts`.

## Status

The setup surface — `doctor`, `config`, `project` — is implemented. The pipeline itself is
landing ticket by ticket; see [the issues](https://github.com/AlexMost/opsx-orchestrator/issues).
