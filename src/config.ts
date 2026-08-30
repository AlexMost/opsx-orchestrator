import fs from "node:fs";
import path from "node:path";

import { configPath } from "./repo.ts";
import type { Repo } from "./repo.ts";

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
  phases: Record<PhaseName, PhaseConfig>;
  review?: { codex?: CodexReview };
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

/**
 * Is Codex part of the review phase? Everything Codex-specific — the binary and
 * cmux's Codex hooks — is only required when this is true.
 */
export function isCodexReviewEnabled(config: Config): boolean {
  return config.review?.codex?.enabled === true;
}

export function configExists(repo: Repo): boolean {
  return fs.existsSync(configPath(repo));
}

export function writeConfig(repo: Repo, config: Config): string {
  const file = configPath(repo);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return file;
}
