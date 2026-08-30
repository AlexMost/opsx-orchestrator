import type { Context } from "./context.ts";
import { runDoctor } from "./doctor.ts";
import { initConfig } from "./init.ts";
import { configPath, findRepo } from "./repo.ts";
import type { Repo } from "./repo.ts";

export const USAGE = `opsx-orch — orchestrate OpenSpec phases as cmux workspaces

Runs on the repository you are standing in; there is no project to name.

Usage:
  opsx-orch doctor [--yes]        Check prerequisites and this repository's config
  opsx-orch config init           Create or replace this repository's config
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

    default:
      context.stderr.write(`opsx-orch: unknown command "${command}"\n\n${USAGE}`);
      return 2;
  }
}

async function runConfigCommand(argv: string[], context: Context): Promise<number> {
  const [subcommand] = argv;

  switch (subcommand) {
    case "init": {
      const repo = requireRepo(context);
      if (repo === undefined) return 1;
      return (await initConfig(context, repo)) === undefined ? 1 : 0;
    }

    case "path": {
      const repo = requireRepo(context);
      if (repo === undefined) return 1;
      context.stdout.write(`${configPath(repo)}\n`);
      return 0;
    }

    default:
      context.stderr.write(`opsx-orch config: unknown subcommand "${subcommand ?? ""}"\n\n${USAGE}`);
      return 2;
  }
}

/** opsx-orch works on the repository you are in, so there always has to be one. */
export function requireRepo(context: Context): Repo | undefined {
  const repo = findRepo(context.cwd, context.env);
  if (repo === undefined) {
    context.stderr.write(
      `opsx-orch: ${context.cwd} is not inside a git repository — run opsx-orch from the project you want to orchestrate\n`,
    );
  }
  return repo;
}
