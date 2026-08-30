import {
  CONFIG_VERSION,
  DEFAULT_PHASES,
  EFFORTS,
  PERMISSION_MODES,
  PHASE_NAMES,
  writeConfig,
} from "./config.ts";
import type { CodexReview, Config, PhaseConfig, PhaseName } from "./config.ts";
import type { Context } from "./context.ts";
import type { Repo } from "./repo.ts";

export const INIT_COMMAND = "opsx-orch config init";

/**
 * Walk the developer through creating this repository's config and write it.
 * Returns the path it wrote to, or undefined when there was nobody to answer
 * the questions — a config nobody chose is worse than no config at all.
 */
export async function initConfig(context: Context, repo: Repo): Promise<string | undefined> {
  const { stdout, prompter } = context;

  stdout.write(`Setting up opsx-orch for ${repo.root}.\n\n`);
  stdout.write("Phases — model, effort and permission mode for each phase.\n");

  const phases = {} as Record<PhaseName, PhaseConfig>;
  for (const phase of PHASE_NAMES) {
    const fallback = DEFAULT_PHASES[phase];
    const model = await prompter.ask(`${phase} model`, { default: fallback.model });
    if (phase === PHASE_NAMES[0] && prompter.atEnd()) {
      stdout.write(`\nNo answers available — run \`${INIT_COMMAND}\` in a terminal to create the config.\n`);
      return undefined;
    }
    phases[phase] = {
      model,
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
  const config: Config = { version: CONFIG_VERSION, phases };

  if (await askYesNo(context, "Use Codex as a second reviewer?", false)) {
    const codex: CodexReview = { enabled: true };
    const model = await prompter.ask("Codex review model (blank for Codex's default)");
    if (model) codex.model = model;
    config.review = { codex };
  }

  const file = writeConfig(repo, config);
  stdout.write(`\nWrote ${file}\n`);
  stdout.write("Commit it to share these settings with the rest of the project.\n");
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
