import path from "node:path";

import { CONFIG_VERSION, EFFORTS, PERMISSION_MODES, PHASE_NAMES } from "./config.ts";

/** One thing wrong with a config, named by its dotted key. */
export interface ConfigProblem {
  key: string;
  message: string;
}

const ROOT_KEYS = ["version", "projects", "phases", "review"];
const PHASE_KEYS = ["model", "effort", "permissionMode"];
const CODEX_REVIEW_KEYS = ["enabled", "model"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Check a parsed config. An empty result means it is safe to use as a `Config`.
 * Every problem names the key it is about, so `doctor` can point straight at it.
 */
export function validateConfig(raw: unknown): ConfigProblem[] {
  const problems: ConfigProblem[] = [];
  if (!isRecord(raw)) {
    return [{ key: "(root)", message: "expected a JSON object" }];
  }

  for (const key of Object.keys(raw)) {
    if (!ROOT_KEYS.includes(key)) {
      problems.push({ key, message: `unknown key — expected one of: ${ROOT_KEYS.join(", ")}` });
    }
  }

  if (raw.version !== CONFIG_VERSION) {
    problems.push({ key: "version", message: `expected ${CONFIG_VERSION}, got ${JSON.stringify(raw.version)}` });
  }

  if (!isRecord(raw.projects)) {
    problems.push({ key: "projects", message: `expected an object of alias → path, got ${describe(raw.projects)}` });
  } else {
    for (const [alias, value] of Object.entries(raw.projects)) {
      if (typeof value !== "string" || value === "") {
        problems.push({ key: `projects.${alias}`, message: `expected a path, got ${describe(value)}` });
      } else if (!path.isAbsolute(value)) {
        problems.push({ key: `projects.${alias}`, message: `expected an absolute path, got ${JSON.stringify(value)}` });
      }
    }
  }

  if (!isRecord(raw.phases)) {
    problems.push({ key: "phases", message: `expected an object, got ${describe(raw.phases)}` });
  } else {
    for (const key of Object.keys(raw.phases)) {
      if (!(PHASE_NAMES as readonly string[]).includes(key)) {
        problems.push({ key: `phases.${key}`, message: `unknown phase — expected one of: ${PHASE_NAMES.join(", ")}` });
      }
    }
    for (const phase of PHASE_NAMES) {
      const value = raw.phases[phase];
      if (!isRecord(value)) {
        problems.push({ key: `phases.${phase}`, message: `expected an object, got ${describe(value)}` });
        continue;
      }
      for (const key of Object.keys(value)) {
        if (!PHASE_KEYS.includes(key)) {
          problems.push({
            key: `phases.${phase}.${key}`,
            message: `unknown key — expected one of: ${PHASE_KEYS.join(", ")}`,
          });
        }
      }
      if (typeof value.model !== "string" || value.model === "") {
        problems.push({ key: `phases.${phase}.model`, message: `expected a model name, got ${describe(value.model)}` });
      }
      checkChoice(problems, `phases.${phase}.effort`, value.effort, EFFORTS);
      checkChoice(problems, `phases.${phase}.permissionMode`, value.permissionMode, PERMISSION_MODES);
    }
  }

  if (raw.review !== undefined) {
    if (!isRecord(raw.review)) {
      problems.push({ key: "review", message: `expected an object, got ${describe(raw.review)}` });
    } else if (raw.review.codex !== undefined) {
      const codex = raw.review.codex;
      if (!isRecord(codex)) {
        problems.push({ key: "review.codex", message: `expected an object, got ${describe(codex)}` });
      } else {
        for (const key of Object.keys(codex)) {
          if (!CODEX_REVIEW_KEYS.includes(key)) {
            problems.push({
              key: `review.codex.${key}`,
              message: `unknown key — expected one of: ${CODEX_REVIEW_KEYS.join(", ")}`,
            });
          }
        }
        if (typeof codex.enabled !== "boolean") {
          problems.push({ key: "review.codex.enabled", message: `expected true or false, got ${describe(codex.enabled)}` });
        }
        if (codex.model !== undefined && (typeof codex.model !== "string" || codex.model === "")) {
          problems.push({ key: "review.codex.model", message: `expected a model name, got ${describe(codex.model)}` });
        }
      }
    }
  }

  return problems;
}

function checkChoice(
  problems: ConfigProblem[],
  key: string,
  value: unknown,
  choices: readonly string[],
): void {
  if (typeof value !== "string" || !choices.includes(value)) {
    problems.push({ key, message: `expected one of: ${choices.join(", ")} — got ${describe(value)}` });
  }
}

function describe(value: unknown): string {
  if (value === undefined) return "nothing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (typeof value === "object") return "an object";
  return JSON.stringify(value);
}
