import { codexHooksState, INSTALL_CODEX_HOOKS_COMMAND, installCodexHooks } from "./codex-hooks.ts";
import { isCodexReviewEnabled } from "./config.ts";
import type { Context } from "./context.ts";
import { createConfigIfMissing } from "./ensure-config.ts";
import { INIT_COMMAND } from "./init.ts";
import { formatProblems, loadConfig } from "./load-config.ts";
import { configPath, findRepo } from "./repo.ts";
import type { Repo } from "./repo.ts";
import { which } from "./which.ts";

export type CheckStatus = "ok" | "missing" | "invalid";

export interface Check {
  label: string;
  status: CheckStatus;
  /** One line, shown next to the label. */
  detail: string;
  /** Extra lines shown underneath, e.g. every offending config key. */
  notes?: string[];
}

/** Node must be new enough to run the scripts without a build step. */
export const MIN_NODE_MAJOR = 24;

interface RequiredTool {
  name: string;
  hint: string;
}

const REQUIRED_TOOLS: readonly RequiredTool[] = [
  { name: "cmux", hint: "install cmux: https://cmux.com" },
  { name: "openspec", hint: "install with: npm i -g @fission-ai/openspec" },
  { name: "gh", hint: "install the GitHub CLI: https://cli.github.com" },
  { name: "claude", hint: "install Claude Code: https://claude.com/claude-code" },
];

/** Only required when the config makes Codex a reviewer. */
const CODEX_TOOL: RequiredTool = { name: "codex", hint: "install with: npm i -g @openai/codex" };

export interface DoctorOptions {
  /** Install the Codex cmux hooks without asking. */
  assumeYes?: boolean;
}

/**
 * Report every prerequisite line by line, offering to install cmux's Codex
 * hooks when they are missing. Exit code 0 only when nothing is wrong.
 */
export async function runDoctor(context: Context, options: DoctorOptions = {}): Promise<number> {
  const { env, stdout } = context;

  const repo = findRepo(context.cwd, env);
  if (repo !== undefined) await createConfigIfMissing(context, repo);

  stdout.write("opsx-orch doctor\n\n");

  const checks = collectChecks(context, repo);
  for (const check of checks) writeCheck(context, check);

  const hooksIndex = checks.findIndex((check) => check.label === CODEX_HOOKS_LABEL);
  if (hooksIndex >= 0 && checks[hooksIndex]?.status !== "ok" && which("cmux", env) !== undefined) {
    if (await offerCodexHooks(context, options)) {
      const rechecked = codexHooksCheck(context);
      writeCheck(context, rechecked);
      checks[hooksIndex] = rechecked;
    }
  }

  const problems = checks.filter((check) => check.status !== "ok");
  stdout.write(
    problems.length === 0
      ? "\nEverything checks out.\n"
      : `\n${problems.length} problem${problems.length === 1 ? "" : "s"} found: ${problems
          .map((check) => check.label)
          .join(", ")}.\n`,
  );
  return problems.length === 0 ? 0 : 1;
}

const CODEX_HOOKS_LABEL = "codex cmux hooks";

const GUTTER = "  ";
const STATUS_WIDTH = 9;
const LABEL_WIDTH = 18;
const NOTE_INDENT = " ".repeat(GUTTER.length + STATUS_WIDTH + LABEL_WIDTH);

function collectChecks(context: Context, repo: Repo | undefined): Check[] {
  const checks: Check[] = REQUIRED_TOOLS.map((tool) => toolCheck(tool, context.env));
  checks.push(nodeCheck());
  checks.push(repositoryCheck(context, repo));

  // Codex is opt-in: nothing about it is required unless it reviews.
  if (repo !== undefined && codexReviews(repo)) {
    checks.push(toolCheck(CODEX_TOOL, context.env));
    checks.push(codexHooksCheck(context));
  }

  checks.push(configCheck(context, repo));
  return checks;
}

function repositoryCheck(context: Context, repo: Repo | undefined): Check {
  return repo !== undefined
    ? { label: "repository", status: "ok", detail: repo.root }
    : {
        label: "repository",
        status: "missing",
        detail: `${context.cwd} is not inside a git repository`,
        notes: ["run opsx-orch from the project you want to orchestrate"],
      };
}

/** Does this repository's config ask for Codex as a second reviewer? */
function codexReviews(repo: Repo): boolean {
  const state = loadConfig(repo);
  return state.status === "ok" && isCodexReviewEnabled(state.config);
}

function toolCheck(tool: RequiredTool, env: NodeJS.ProcessEnv): Check {
  const found = which(tool.name, env);
  return found !== undefined
    ? { label: tool.name, status: "ok", detail: found }
    : { label: tool.name, status: "missing", detail: `not on PATH — ${tool.hint}` };
}

function nodeCheck(): Check {
  const major = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
  return major >= MIN_NODE_MAJOR
    ? { label: "node", status: "ok", detail: process.version }
    : {
        label: "node",
        status: "missing",
        detail: `${process.version} — Node ${MIN_NODE_MAJOR} or newer is required to run the scripts without a build step`,
      };
}

function codexHooksCheck(context: Context): Check {
  const state = codexHooksState(context.env);
  if (state.installed) return { label: CODEX_HOOKS_LABEL, status: "ok", detail: state.path };
  return {
    label: CODEX_HOOKS_LABEL,
    status: "missing",
    detail: `${state.path} ${state.reason} — install with: ${INSTALL_CODEX_HOOKS_COMMAND}`,
  };
}

function configCheck(context: Context, repo: Repo | undefined): Check {
  if (repo === undefined) {
    return { label: "config", status: "missing", detail: "needs a git repository to live in" };
  }

  const state = loadConfig(repo);

  switch (state.status) {
    case "ok":
      return { label: "config", status: "ok", detail: state.path };
    case "missing":
      return {
        label: "config",
        status: "missing",
        detail: `${state.path} does not exist`,
        notes: [`create it with: ${INIT_COMMAND}`],
      };
    default:
      return {
        label: "config",
        status: "invalid",
        detail: state.path,
        notes: formatProblems(state),
      };
  }
}

function writeCheck(context: Context, check: Check): void {
  const line = `${GUTTER}${check.status.padEnd(STATUS_WIDTH)}${check.label.padEnd(LABEL_WIDTH)}${check.detail}`;
  context.stdout.write(`${line.trimEnd()}\n`);
  for (const note of check.notes ?? []) context.stdout.write(`${NOTE_INDENT}${note}\n`);
}

/** Ask before running cmux's installer; `--yes` skips the question. */
async function offerCodexHooks(context: Context, options: DoctorOptions): Promise<boolean> {
  const { stdout, stderr } = context;

  if (!options.assumeYes) {
    const answer = await context.prompter.ask(`\nInstall the Codex cmux hooks now? (${INSTALL_CODEX_HOOKS_COMMAND})`, {
      default: "n",
      hint: "y/n",
    });
    if (!/^y(es)?$/i.test(answer)) {
      stdout.write(`Skipped. Install them later with: ${INSTALL_CODEX_HOOKS_COMMAND}\n\n`);
      return false;
    }
  }

  const result = installCodexHooks(context.env);
  if (result.output) stdout.write(`${result.output}\n`);
  if (!result.ok) {
    stderr.write(`opsx-orch: ${INSTALL_CODEX_HOOKS_COMMAND} failed\n`);
    return false;
  }
  stdout.write("\n");
  return true;
}
