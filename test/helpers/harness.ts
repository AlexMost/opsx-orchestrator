import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";

const HERE = import.meta.dirname;
export const REPO_ROOT: string = path.resolve(HERE, "..", "..");
const CLI = path.join(REPO_ROOT, "bin", "opsx-orch.mjs");

/** A command line recorded by one of the fake executables. */
export interface FakeCall {
  tool: string;
  args: string[];
}

/**
 * How a fake executable answers one invocation. `args` is a prefix match, so
 * `{ tool: "cmux", args: ["hooks", "codex", "install"] }` matches that call with
 * any trailing flags. Rules are consulted in order; the first match wins.
 */
export interface FakeRule {
  tool: string;
  args?: string[];
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  /** Files the fake creates when it matches. `${VAR}` expands from the environment. */
  writeFiles?: Record<string, string>;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  stdin?: string;
  env?: Record<string, string | undefined>;
  cwd?: string;
}

export interface TempRepo {
  /** Working clone the tests operate on. */
  path: string;
  /** Bare repository registered as `origin`. */
  remotePath: string;
}

/** The default executables every workspace puts on PATH. */
export const DEFAULT_FAKE_TOOLS: readonly string[] = ["cmux", "openspec", "gh", "claude", "codex"];

const FAKE_SOURCE = (nodePath: string) => `#!${nodePath}
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const tool = path.basename(process.argv[1]);
const args = process.argv.slice(2);

fs.appendFileSync(process.env.OPSX_FAKE_LOG, JSON.stringify({ tool, args }) + "\\n");

const expand = (value) => value.replace(/\\$\\{(\\w+)\\}/g, (_, name) => process.env[name] ?? "");
const rules = JSON.parse(fs.readFileSync(process.env.OPSX_FAKE_RULES, "utf8"));

for (const rule of rules) {
  if (rule.tool !== tool) continue;
  const want = rule.args ?? [];
  if (!want.every((arg, index) => args[index] === arg)) continue;

  for (const [target, content] of Object.entries(rule.writeFiles ?? {})) {
    const file = expand(target);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  if (rule.stdout) process.stdout.write(rule.stdout);
  if (rule.stderr) process.stderr.write(rule.stderr);
  process.exit(rule.exitCode ?? 0);
}

process.exit(0);
`;

/**
 * An isolated place to drive the CLI from: fake `cmux` / `openspec` / `gh` /
 * `claude` / `codex` first on PATH, a HOME and XDG layout of its own, and git
 * repositories created on demand.
 */
export class Workspace {
  readonly root: string;
  readonly home: string;
  readonly configHome: string;
  readonly stateHome: string;
  readonly codexHome: string;
  readonly binDir: string;
  /** The repository the CLI runs in by default — opsx-orch is repo-scoped. */
  readonly repo: TempRepo;
  private readonly logPath: string;
  private readonly rulesPath: string;

  constructor(root: string) {
    this.root = root;
    this.home = path.join(root, "home");
    this.configHome = path.join(this.home, ".config");
    this.stateHome = path.join(this.home, ".local", "state");
    this.codexHome = path.join(this.home, ".codex");
    this.binDir = path.join(root, "bin");
    this.logPath = path.join(root, "fake-calls.jsonl");
    this.rulesPath = path.join(root, "fake-rules.json");

    for (const dir of [this.home, this.configHome, this.stateHome, this.codexHome, this.binDir]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.logPath, "");
    this.setRules([]);
    for (const tool of DEFAULT_FAKE_TOOLS) this.addFake(tool);
    this.repo = this.createRepo();
  }

  /** Where opsx-orch keeps a repository's config. */
  get configPath(): string {
    return this.configPathIn(this.repo);
  }

  configPathIn(repo: TempRepo): string {
    return path.join(repo.path, ".claude", "opsx-orch.json");
  }

  /** A directory that is not inside any git repository. */
  get outsideRepo(): string {
    return this.home;
  }

  /** Put a fake executable of this name first on PATH. */
  addFake(tool: string): void {
    const file = path.join(this.binDir, tool);
    fs.writeFileSync(file, FAKE_SOURCE(process.execPath), { mode: 0o755 });
  }

  /** Take a fake off PATH, so the CLI sees the tool as missing. */
  removeFake(tool: string): void {
    fs.rmSync(path.join(this.binDir, tool), { force: true });
  }

  /** Replace the fixtures the fakes replay. */
  setRules(rules: FakeRule[]): void {
    fs.writeFileSync(this.rulesPath, JSON.stringify(rules, null, 2));
  }

  /** Every command line the fakes recorded, oldest first. */
  calls(tool?: string): FakeCall[] {
    const lines = fs.readFileSync(this.logPath, "utf8").split("\n").filter(Boolean);
    const calls = lines.map((line) => JSON.parse(line) as FakeCall);
    return tool ? calls.filter((call) => call.tool === tool) : calls;
  }

  env(overrides: Record<string, string | undefined> = {}): Record<string, string> {
    const base: Record<string, string | undefined> = {
      PATH: `${this.binDir}:/usr/bin:/bin`,
      HOME: this.home,
      XDG_CONFIG_HOME: this.configHome,
      XDG_STATE_HOME: this.stateHome,
      CODEX_HOME: this.codexHome,
      OPSX_FAKE_LOG: this.logPath,
      OPSX_FAKE_RULES: this.rulesPath,
      TERM: "dumb",
      ...overrides,
    };
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(base)) if (value !== undefined) env[key] = value;
    return env;
  }

  /** Run the `opsx-orch` entry point the way a developer would: inside a repository. */
  run(args: string[], options: RunOptions = {}): RunResult {
    const result = spawnSync(process.execPath, [CLI, ...args], {
      env: this.env(options.env),
      input: options.stdin ?? "",
      cwd: options.cwd ?? this.repo.path,
      encoding: "utf8",
    });
    if (result.error) throw result.error;
    return {
      code: result.status ?? -1,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
    };
  }

  writeConfig(config: unknown, repo: TempRepo = this.repo): void {
    const file = this.configPathIn(repo);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof config === "string" ? config : JSON.stringify(config, null, 2));
  }

  readConfig(repo: TempRepo = this.repo): any {
    return JSON.parse(fs.readFileSync(this.configPathIn(repo), "utf8"));
  }

  hasConfig(repo: TempRepo = this.repo): boolean {
    return fs.existsSync(this.configPathIn(repo));
  }

  /** Pretend cmux's Codex hooks are already installed, as the real installer leaves them. */
  installCodexHooks(): void {
    fs.mkdirSync(this.codexHome, { recursive: true });
    fs.writeFileSync(path.join(this.codexHome, "hooks.json"), CODEX_HOOKS_FIXTURE);
    fs.writeFileSync(path.join(this.codexHome, "config.toml"), CODEX_CONFIG_FIXTURE);
  }

  /** Leave the hook scripts in place but turn Codex's `hooks` feature off. */
  disableCodexHooksFeature(): void {
    fs.writeFileSync(path.join(this.codexHome, "config.toml"), CODEX_CONFIG_WITHOUT_HOOKS);
  }

  /** Pretend cmux's Codex hooks were never installed. */
  removeCodexHooks(): void {
    fs.rmSync(path.join(this.codexHome, "hooks.json"), { force: true });
    fs.rmSync(path.join(this.codexHome, "config.toml"), { force: true });
  }

  /** A real git repository with a real bare remote, named `origin`. */
  createRepo(name = "repo"): TempRepo {
    const repoPath = path.join(this.root, name);
    const remotePath = path.join(this.root, `${name}-remote.git`);
    const git = (args: string[], cwd: string) =>
      execFileSync("git", args, {
        cwd,
        env: {
          ...this.env(),
          GIT_CONFIG_GLOBAL: path.join(this.home, ".gitconfig"),
          GIT_CONFIG_SYSTEM: "/dev/null",
          GIT_AUTHOR_NAME: "opsx test",
          GIT_AUTHOR_EMAIL: "opsx@example.test",
          GIT_COMMITTER_NAME: "opsx test",
          GIT_COMMITTER_EMAIL: "opsx@example.test",
        },
        encoding: "utf8",
      });

    fs.mkdirSync(repoPath, { recursive: true });
    git(["init", "--quiet", "--initial-branch=main"], repoPath);
    fs.writeFileSync(path.join(repoPath, "README.md"), `# ${name}\n`);
    git(["add", "."], repoPath);
    git(["commit", "--quiet", "-m", "initial commit"], repoPath);

    fs.mkdirSync(remotePath, { recursive: true });
    git(["init", "--bare", "--quiet", "--initial-branch=main"], remotePath);
    git(["remote", "add", "origin", remotePath], repoPath);
    git(["push", "--quiet", "--set-upstream", "origin", "main"], repoPath);

    return { path: repoPath, remotePath };
  }
}

/**
 * What cmux 0.64.22 writes to `$CODEX_HOME/hooks.json`, trimmed to the events
 * this project depends on. Captured from a real `cmux hooks codex install`.
 */
export const CODEX_HOOKS_FIXTURE: string = JSON.stringify(
  {
    hooks: {
      SessionStart: [
        {
          hooks: [
            { command: "/Users/dev/.cmux/hooks/cmux-codex-hook-1234-persistent-session-start.sh", timeout: 5, type: "command" },
          ],
        },
      ],
      Stop: [
        {
          hooks: [
            { command: "/Users/dev/.cmux/hooks/cmux-codex-hook-5678-persistent-stop.sh", timeout: 5, type: "command" },
          ],
        },
      ],
    },
  },
  null,
  2,
);

/** cmux also turns Codex's `hooks` feature on; without it the hooks never fire. */
export const CODEX_CONFIG_FIXTURE: string = `[features]
# cmux-codex-hooks-feature-78f1e4ba begin
hooks = true
# cmux-codex-hooks-feature-78f1e4ba end
`;

/** A Codex config with the hooks feature left off. */
export const CODEX_CONFIG_WITHOUT_HOOKS: string = `model = "gpt-5.6-sol"
`;

/** Fixtures a workspace replays unless a test overrides them. */
export function defaultRules(): FakeRule[] {
  return [
    {
      tool: "cmux",
      args: ["hooks", "codex", "install"],
      stdout: "Installed cmux hooks for codex\n",
      writeFiles: {
        "${CODEX_HOME}/hooks.json": CODEX_HOOKS_FIXTURE,
        "${CODEX_HOME}/config.toml": CODEX_CONFIG_FIXTURE,
      },
    },
  ];
}

/** Create an isolated workspace that cleans itself up when the test ends. */
export function createWorkspace(t: TestContext): Workspace {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "opsx-test-"));
  const workspace = new Workspace(fs.realpathSync(root));
  workspace.setRules(defaultRules());
  t.after(() => fs.rmSync(workspace.root, { recursive: true, force: true }));
  return workspace;
}

export interface ConfigFixtureOptions {
  /** Turn Codex on as a second reviewer. */
  codex?: boolean;
  /** The model Codex should review with, when it is on. */
  codexModel?: string;
}

/** A valid config, for tests that need one without running the walkthrough. */
export function configFixture(options: ConfigFixtureOptions = {}): Record<string, unknown> {
  const config: Record<string, unknown> = {
    version: 1,
    phases: {
      propose: { model: "fable", effort: "high", permissionMode: "auto" },
      apply: { model: "opus", effort: "medium", permissionMode: "auto" },
      review: { model: "opus", effort: "high", permissionMode: "auto" },
    },
  };
  if (options.codex !== undefined || options.codexModel !== undefined) {
    const codex: Record<string, unknown> = { enabled: options.codex ?? true };
    if (options.codexModel !== undefined) codex.model = options.codexModel;
    config.review = { codex };
  }
  return config;
}
