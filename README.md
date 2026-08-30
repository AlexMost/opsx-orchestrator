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

**It works on the repository you are standing in.** Install it into a project, run it from
that project, and there is never a path or a project name to type.

## Requirements

- macOS with [cmux](https://cmux.com) installed
- Node 24 or newer (the scripts run under native type stripping — no build step)
- `openspec`, `gh` and `claude` on PATH
- `codex` **only if** you turn Codex on as a second reviewer (`review.codex.enabled`)

## Install

Clone the plugin once, then add it to each project you want to orchestrate:

```bash
git clone https://github.com/AlexMost/opsx-orchestrator.git ~/git/opsx-orchestrator

cd ~/git/your-project
claude plugin marketplace add ~/git/opsx-orchestrator --scope project
claude plugin install opsx-orchestrator@opsx-orchestrator --scope project
```

`--scope project` declares both in the project's `.claude/settings.json`, so everyone who
clones the project gets the plugin. Then, from inside that project:

```bash
node ~/git/opsx-orchestrator/bin/opsx-orch.mjs doctor
```

`doctor` reports cmux, openspec, gh, claude, the Node version, the repository and its config,
line by line — and creates the config with a short walkthrough on the first run.

Codex is opt-in. `doctor` says nothing about `codex` or cmux's Codex hooks unless the config
sets `review.codex.enabled`; turn it on and it checks both, and offers to install the hooks
when they are missing (`--yes` installs them without asking). The hooks count as present only
when `$CODEX_HOME/hooks.json` holds cmux's hooks *and* Codex's `hooks` feature is enabled —
without both, the `Stop` events the master waits on never arrive.

## Commands

Every command works on the repository containing the current directory.

| Command | What it does |
| --- | --- |
| `opsx-orch doctor [--yes]` | Check the prerequisites and this repository's config. |
| `opsx-orch config init` | Create or replace this repository's config, interactively. |
| `opsx-orch config path` | Print the config file path. |

## Config

Lives at `.claude/opsx-orch.json` **inside the repository** and is created on the first run.
Commit it: it holds no paths and nothing machine-specific, so the whole project shares one
set of phase settings.

```json
{
  "version": 1,
  "phases": {
    "propose": { "model": "fable", "effort": "high", "permissionMode": "auto" },
    "apply": { "model": "opus", "effort": "medium", "permissionMode": "auto" },
    "review": { "model": "opus", "effort": "high", "permissionMode": "auto" }
  },
  "review": { "codex": { "enabled": true, "model": "gpt-5.6-sol" } }
}
```

The `review` block is optional and Codex review is off without it: Claude reviews alone, and
nothing on the machine needs `codex`. `review.codex.model` is optional even when Codex is on;
without it Codex uses its own configured model. `doctor` validates the file and names the
offending key when something is wrong.

Per-change state lives in `.git/opsx-orch/` — never committed, and gone when the clone is.

## Development

Zero runtime dependencies, no build step. The dev dependencies are only for typechecking.

```bash
node --test                        # the whole suite
node --test test/doctor.test.ts    # one file
node --test --watch test/doctor.test.ts
npm install && npm run typecheck   # tsc --noEmit
```

Tests drive the scripts through their command-line interface against fake `cmux`, `openspec`
and `gh` executables placed first on PATH, an isolated HOME and XDG layout, and a real
temporary git repository with a bare remote — each test runs the CLI inside one. See
`test/helpers/harness.ts`.

To try the CLI by hand without touching a real project, run it in a throwaway repository:

```bash
SANDBOX=$(mktemp -d) && git init -q "$SANDBOX" && cd "$SANDBOX"
node ~/git/opsx-orchestrator/bin/opsx-orch.mjs doctor
```

## Status

The setup surface — `doctor` and `config` — is implemented. The pipeline itself is landing
ticket by ticket; see [the issues](https://github.com/AlexMost/opsx-orchestrator/issues).
