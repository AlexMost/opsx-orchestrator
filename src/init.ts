import fs from "node:fs";

import {
  CONFIG_VERSION,
  DEFAULT_PHASES,
  EFFORTS,
  PERMISSION_MODES,
  PHASE_NAMES,
  resolveUserPath,
  writeConfig,
} from "./config.ts";
import type { CodexReview, Config, PhaseConfig, PhaseName } from "./config.ts";
import type { Context } from "./context.ts";

export const INIT_COMMAND = "opsx-orch config init";

/**
 * Walk the developer through creating a config and write it. Returns the path
 * it wrote to, or undefined when there was nobody to answer the questions —
 * a config nobody chose is worse than no config at all.
 */
export async function initConfig(context: Context): Promise<string | undefined> {
  const { stdout, prompter } = context;

  stdout.write("Setting up opsx-orch.\n\n");
  stdout.write("Projects — an alias you can pass to `opsx-orch new`, and the checkout it points at.\n");

  const projects: Record<string, string> = {};
  let alias = await prompter.ask("Project alias (blank when done)");
  if (alias === "" && prompter.atEnd()) {
    stdout.write(`\nNo answers available — run \`${INIT_COMMAND}\` in a terminal to create the config.\n`);
    return undefined;
  }

  while (alias !== "") {
    const answer = await prompter.ask(`  Path for "${alias}"`);
    if (answer === "") {
      stdout.write(`  skipped "${alias}" — no path given\n`);
    } else {
      const resolved = resolveUserPath(answer, context.env, context.cwd);
      if (!fs.existsSync(resolved)) stdout.write(`  note: ${resolved} does not exist yet\n`);
      projects[alias] = resolved;
    }
    if (prompter.atEnd()) break;
    alias = await prompter.ask("Project alias (blank when done)");
  }

  stdout.write("\nPhases — model, effort and permission mode for each phase.\n");
  const phases = {} as Record<PhaseName, PhaseConfig>;
  for (const phase of PHASE_NAMES) {
    const fallback = DEFAULT_PHASES[phase];
    phases[phase] = {
      model: await prompter.ask(`${phase} model`, { default: fallback.model }),
      effort: await askChoice(context, `${phase} effort`, EFFORTS, fallback.effort),
      permissionMode: await askChoice(
        context,
        `${phase} permission mode`,
        PERMISSION_MODES,
        fallback.permissionMode,
      ),
    };
  }

  stdout.write("\nReview — Claude always reviews. Codex can review alongside it.\n");
  const config: Config = { version: CONFIG_VERSION, projects, phases };

  const useCodex = await askYesNo(context, "Use Codex as a second reviewer?", false);
  if (useCodex) {
    const codex: CodexReview = { enabled: true };
    const model = await prompter.ask("Codex review model (blank for Codex's default)");
    if (model) codex.model = model;
    config.review = { codex };
  }

  const file = writeConfig(context.env, config);
  stdout.write(`\nWrote ${file}\n`);
  return file;
}

async function askYesNo(context: Context, question: string, fallback: boolean): Promise<boolean> {
  const answer = await context.prompter.ask(question, { default: fallback ? "y" : "n", hint: "y/n" });
  return /^y(es)?$/i.test(answer);
}

/** Ask until the answer is one of `choices`, falling back when input runs out. */
async function askChoice<T extends string>(
  context: Context,
  question: string,
  choices: readonly T[],
  fallback: T,
): Promise<T> {
  while (true) {
    const answer = await context.prompter.ask(question, { default: fallback, hint: choices.join(", ") });
    if ((choices as readonly string[]).includes(answer)) return answer as T;
    context.stdout.write(`  "${answer}" is not one of: ${choices.join(", ")}\n`);
    if (context.prompter.atEnd()) return fallback;
  }
}
