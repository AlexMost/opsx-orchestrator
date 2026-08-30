import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { homeDir } from "./config.ts";

/** cmux writes its Codex integration into `$CODEX_HOME/hooks.json`. */
export function codexHome(env: NodeJS.ProcessEnv): string {
  return env.CODEX_HOME ?? path.join(homeDir(env), ".codex");
}

export function codexHooksFile(env: NodeJS.ProcessEnv): string {
  return path.join(codexHome(env), "hooks.json");
}

export function codexConfigFile(env: NodeJS.ProcessEnv): string {
  return path.join(codexHome(env), "config.toml");
}

export interface CodexHooksState {
  installed: boolean;
  path: string;
  /** What is wrong with `path`, when the hooks are not installed. */
  reason?: string;
}

/** Are cmux's Codex hooks — the ones that publish `agent.hook.Stop` — installed? */
export function codexHooksState(env: NodeJS.ProcessEnv): CodexHooksState {
  const file = codexHooksFile(env);
  if (!fs.existsSync(file)) return { installed: false, path: file, reason: "does not exist" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { installed: false, path: file, reason: "is not valid JSON" };
  }

  if (!mentionsCmux(parsed)) return { installed: false, path: file, reason: "has no cmux hook" };

  // cmux also flips Codex's `hooks` feature on; without it the hook scripts never run.
  const configFile = codexConfigFile(env);
  const config = fs.existsSync(configFile) ? fs.readFileSync(configFile, "utf8") : "";
  if (!hooksFeatureEnabled(config)) {
    return { installed: false, path: file, reason: `is installed but not enabled in ${configFile}` };
  }

  return { installed: true, path: file };
}

/** Is `hooks = true` set, either under `[features]` or as `features.hooks`? */
export function hooksFeatureEnabled(configToml: string): boolean {
  let inFeatures = false;
  for (const rawLine of configToml.split("\n")) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (line === "") continue;
    if (line.startsWith("[")) {
      inFeatures = line === "[features]";
      continue;
    }
    if (inFeatures && /^hooks\s*=\s*true$/.test(line)) return true;
    if (/^features\.hooks\s*=\s*true$/.test(line)) return true;
  }
  return false;
}

export const INSTALL_CODEX_HOOKS_COMMAND = "cmux hooks codex install";

export interface InstallResult {
  ok: boolean;
  output: string;
}

/** Hand the job to cmux itself — it owns the hook format. */
export function installCodexHooks(env: NodeJS.ProcessEnv): InstallResult {
  const result = spawnSync("cmux", ["hooks", "codex", "install", "--yes"], { env, encoding: "utf8" });
  if (result.error) return { ok: false, output: result.error.message };
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { ok: result.status === 0, output };
}

function mentionsCmux(value: unknown): boolean {
  if (typeof value === "string") return value.includes("cmux");
  if (Array.isArray(value)) return value.some(mentionsCmux);
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(([key, child]) => key.includes("cmux") || mentionsCmux(child));
  }
  return false;
}
