import { configPath } from "./config.ts";
import type { Config } from "./config.ts";
import type { Context } from "./context.ts";
import { runDoctor } from "./doctor.ts";
import { createConfigIfMissing } from "./ensure-config.ts";
import { INIT_COMMAND, initConfig } from "./init.ts";
import { formatProblems, loadConfig } from "./load-config.ts";

export const USAGE = `opsx-orch — orchestrate OpenSpec phases as cmux workspaces

Usage:
  opsx-orch doctor [--yes]        Check prerequisites and the config
  opsx-orch project <alias>       Print the checkout a project alias points at
  opsx-orch config init           Create or replace the config, interactively
  opsx-orch config path           Print the config file path
  opsx-orch --help                Show this help
`;

/** Dispatch one command line. Returns the process exit code. */
export async function runCli(argv: string[], context: Context): Promise<number> {
  const [command, ...rest] = argv;

  switch (command) {
    case undefined:
    case "--help":
    case "-h":
    case "help":
      context.stdout.write(USAGE);
      return 0;

    case "doctor":
      return await runDoctor(context, { assumeYes: rest.includes("--yes") || rest.includes("-y") });

    case "config":
      return await runConfigCommand(rest, context);

    case "project":
      return await runProjectCommand(rest, context);

    default:
      context.stderr.write(`opsx-orch: unknown command "${command}"\n\n${USAGE}`);
      return 2;
  }
}

async function runConfigCommand(argv: string[], context: Context): Promise<number> {
  const [subcommand] = argv;

  switch (subcommand) {
    case "init":
      return (await initConfig(context)) === undefined ? 1 : 0;

    case "path":
      context.stdout.write(`${configPath(context.env)}\n`);
      return 0;

    default:
      context.stderr.write(`opsx-orch config: unknown subcommand "${subcommand ?? ""}"\n\n${USAGE}`);
      return 2;
  }
}

async function runProjectCommand(argv: string[], context: Context): Promise<number> {
  const [alias] = argv;
  if (alias === undefined) {
    context.stderr.write("opsx-orch: usage: opsx-orch project <alias>\n");
    return 2;
  }

  const config = await requireConfig(context);
  if (config === undefined) return 1;

  const projectPath = config.projects[alias];
  if (projectPath === undefined) {
    const aliases = Object.keys(config.projects).sort();
    context.stderr.write(`opsx-orch: unknown project "${alias}"\n`);
    context.stderr.write(
      aliases.length > 0 ? `  known projects: ${aliases.join(", ")}\n` : "  no projects are registered yet\n",
    );
    context.stderr.write(`  add one with: ${INIT_COMMAND}  (or edit ${configPath(context.env)})\n`);
    return 1;
  }

  context.stdout.write(`${projectPath}\n`);
  return 0;
}

/**
 * The config every command needs. Creates it interactively on the first run;
 * reports the offending keys and returns undefined when it is unusable.
 */
export async function requireConfig(context: Context): Promise<Config | undefined> {
  await createConfigIfMissing(context);
  const state = loadConfig(context.env);

  if (state.status === "missing") {
    context.stderr.write(`opsx-orch: no config at ${state.path} — create it with: ${INIT_COMMAND}\n`);
    return undefined;
  }

  if (state.status !== "ok") {
    context.stderr.write(`opsx-orch: config at ${state.path} is not usable:\n`);
    for (const line of formatProblems(state)) context.stderr.write(`  ${line}\n`);
    return undefined;
  }

  return state.config;
}
