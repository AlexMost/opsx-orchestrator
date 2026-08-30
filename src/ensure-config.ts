import type { Context } from "./context.ts";
import { initConfig } from "./init.ts";
import { loadConfig } from "./load-config.ts";
import type { Repo } from "./repo.ts";

/**
 * Run the walkthrough when there is no config yet — the first run of any
 * command that needs one. Returns whether a config exists afterwards.
 */
export async function createConfigIfMissing(context: Context, repo: Repo): Promise<boolean> {
  const state = loadConfig(repo);
  if (state.status !== "missing") return true;

  context.stdout.write(`No config yet at ${state.path}.\n\n`);
  const written = await initConfig(context, repo);
  context.stdout.write("\n");
  return written !== undefined;
}
