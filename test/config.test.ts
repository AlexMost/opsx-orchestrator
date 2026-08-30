import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { configFixture, createWorkspace } from "./helpers/harness.ts";

const BLANK = "";

/** Answers for the phase questions, all accepting the defaults. */
const acceptPhaseDefaults = [BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK];

function answers(...lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

test("config init writes the config into the repository it is run in", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "init"], { stdin: answers(...acceptPhaseDefaults, BLANK) });

  assert.equal(result.code, 0, result.stderr);
  assert.equal(workspace.configPath, path.join(workspace.repo.path, ".claude", "opsx-orch.json"));
  assert.deepEqual(workspace.readConfig(), {
    version: 1,
    phases: {
      propose: { model: "fable", effort: "high", permissionMode: "auto" },
      apply: { model: "opus", effort: "medium", permissionMode: "auto" },
      review: { model: "opus", effort: "high", permissionMode: "auto" },
    },
  });
  assert.match(result.stdout, /\.claude\/opsx-orch\.json/);
});

test("each repository gets its own config", (t) => {
  const workspace = createWorkspace(t);
  const other = workspace.createRepo("other-project");

  workspace.run(["config", "init"], { stdin: answers("sonnet", ...acceptPhaseDefaults.slice(1), BLANK) });
  workspace.run(["config", "init"], {
    cwd: other.path,
    stdin: answers(...acceptPhaseDefaults, BLANK),
  });

  assert.equal(workspace.readConfig().phases.propose.model, "sonnet");
  assert.equal(workspace.readConfig(other).phases.propose.model, "fable");
});

test("a subdirectory of the repository finds the same config", (t) => {
  const workspace = createWorkspace(t);
  workspace.writeConfig(configFixture());
  const nested = path.join(workspace.repo.path, "src", "deep");
  fs.mkdirSync(nested, { recursive: true });

  const result = workspace.run(["config", "path"], { cwd: nested });

  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.trim(), workspace.configPath);
});

test("outside a git repository the CLI says so instead of guessing", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "path"], { cwd: workspace.outsideRepo });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /not inside a git repository/);
  assert.match(result.stderr, new RegExp(workspace.outsideRepo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("config init leaves Codex review off unless the developer asks for it", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "init"], { stdin: answers(...acceptPhaseDefaults, BLANK) });

  assert.equal(result.code, 0, result.stderr);
  assert.equal(workspace.readConfig().review, undefined);
});

test("config init records Codex as a reviewer and the model to review with", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "init"], {
    stdin: answers(...acceptPhaseDefaults, "y", "gpt-5.6-sol"),
  });

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(workspace.readConfig().review, { codex: { enabled: true, model: "gpt-5.6-sol" } });
});
