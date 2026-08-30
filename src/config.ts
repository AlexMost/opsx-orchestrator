import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type PhaseName = "propose" | "apply" | "review";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type PermissionMode = "acceptEdits" | "auto" | "bypassPermissions" | "manual" | "dontAsk" | "plan";

export interface PhaseConfig {
  /** Model alias or full model name, passed to `claude --model`. */
  model: string;
  effort: Effort;
  permissionMode: PermissionMode;
}

/** Codex as a second reviewer, alongside Claude. Off unless asked for. */
export interface CodexReview {
  enabled: boolean;
  /** Model Codex reviews with. Without it, Codex uses its own configured model. */
  model?: string;
}

export interface Config {
  version: number;
  /** Alias → absolute path of the project's main checkout. */
  projects: Record<string, string>;
  phases: Record<PhaseName, PhaseConfig>;
  review?: { codex?: CodexReview };
}

/**
 * Is Codex part of the review phase? Everything Codex-specific — the binary and
 * cmux's Codex hooks — is only required when this is true.
 */
export function isCodexReviewEnabled(config: Config): boolean {
  return config.review?.codex?.enabled === true;
}

export const CONFIG_VERSION = 1;
export const PHASE_NAMES: readonly PhaseName[] = ["propose", "apply", "review"];
export const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];
export const PERMISSION_MODES: readonly PermissionMode[] = [
  "acceptEdits",
  "auto",
  "bypassPermissions",
  "manual",
  "dontAsk",
  "plan",
];

/** Defaults from the spec: strong thinking for propose, cheaper for apply. */
export const DEFAULT_PHASES: Record<PhaseName, PhaseConfig> = {
  propose: { model: "fable", effort: "high", permissionMode: "auto" },
  apply: { model: "opus", effort: "medium", permissionMode: "auto" },
  review: { model: "opus", effort: "high", permissionMode: "auto" },
};

export function homeDir(env: NodeJS.ProcessEnv): string {
  return env.HOME ?? os.homedir();
}

export function configDir(env: NodeJS.ProcessEnv): string {
  const base = env.XDG_CONFIG_HOME ?? path.join(homeDir(env), ".config");
  return path.join(base, "opsx-orchestrator");
}

export function configPath(env: NodeJS.ProcessEnv): string {
  return path.join(configDir(env), "config.json");
}

export function stateDir(env: NodeJS.ProcessEnv): string {
  const base = env.XDG_STATE_HOME ?? path.join(homeDir(env), ".local", "state");
  return path.join(base, "opsx-orchestrator");
}

export function configExists(env: NodeJS.ProcessEnv): boolean {
  return fs.existsSync(configPath(env));
}

export function writeConfig(env: NodeJS.ProcessEnv, config: Config): string {
  const file = configPath(env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return file;
}

/** Expand `~` and make a user-typed path absolute. */
export function resolveUserPath(input: string, env: NodeJS.ProcessEnv, cwd: string): string {
  const expanded = input === "~" || input.startsWith("~/") ? path.join(homeDir(env), input.slice(1)) : input;
  return path.resolve(cwd, expanded);
}
