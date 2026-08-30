import fs from "node:fs";

import type { Config } from "./config.ts";
import { configPath } from "./repo.ts";
import type { Repo } from "./repo.ts";
import { validateConfig } from "./validate.ts";
import type { ConfigProblem } from "./validate.ts";

export type ConfigState =
  | { status: "ok"; path: string; config: Config }
  | { status: "missing"; path: string }
  | { status: "unreadable"; path: string; message: string }
  | { status: "invalid"; path: string; problems: ConfigProblem[] };

/** Read a repository's config and say precisely what is wrong with it, if anything. */
export function loadConfig(repo: Repo): ConfigState {
  const file = configPath(repo);
  if (!fs.existsSync(file)) return { status: "missing", path: file };

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return { status: "unreadable", path: file, message: (error as Error).message };
  }

  const problems = validateConfig(raw);
  if (problems.length > 0) return { status: "invalid", path: file, problems };
  return { status: "ok", path: file, config: raw as Config };
}

/** Render config problems as `key: message` lines. */
export function formatProblems(state: ConfigState): string[] {
  if (state.status === "invalid") return state.problems.map((problem) => `${problem.key}: ${problem.message}`);
  if (state.status === "unreadable") return [`not valid JSON — ${state.message}`];
  return [];
}
