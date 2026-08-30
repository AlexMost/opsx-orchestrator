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
- `openspec`, `gh`, `claude` and `codex` on PATH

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

`doctor` reports cmux, openspec, gh, claude, codex, the Node version, cmux's Codex hooks
and the config, line by line, and offers to install the Codex hooks when they are missing
(`--yes` installs them without asking). The hooks count as present only when
`$CODEX_HOME/hooks.json` holds cmux's hooks *and* Codex's `hooks` feature is enabled —
without both, the `Stop` events the master waits on never arrive.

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
  "review": { "codex": { "model": "gpt-5.6-sol" } }
}
```

`review.codex.model` is optional; without it Codex uses its own configured model. `doctor`
validates the file and names the offending key when something is wrong.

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
