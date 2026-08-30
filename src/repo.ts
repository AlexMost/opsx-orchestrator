import { spawnSync } from "node:child_process";
import path from "node:path";

/** The repository opsx-orch is working on: the one the developer is standing in. */
export interface Repo {
  /** Working tree root — where the config lives. */
  root: string;
}

/** Repo-relative path of the config, so a project's settings travel with it. */
export const CONFIG_FILE: string = path.join(".claude", "opsx-orch.json");

/** Find the repository containing `cwd`, or undefined when there is none. */
export function findRepo(cwd: string, env: NodeJS.ProcessEnv): Repo | undefined {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, env, encoding: "utf8" });
  if (result.status !== 0) return undefined;

  const root = result.stdout.trim();
  return root === "" ? undefined : { root };
}

export function configPath(repo: Repo): string {
  return path.join(repo.root, CONFIG_FILE);
}
