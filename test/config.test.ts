import assert from "node:assert/strict";
import test from "node:test";

import { configFixture, createWorkspace } from "./helpers/harness.ts";

const BLANK = "";

/** Answers for the phase and Codex questions, all accepting the defaults. */
const acceptPhaseDefaults = [BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK];

function answers(...lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

test("config init walks the developer through creating a config", (t) => {
  const workspace = createWorkspace(t);
  const repo = workspace.createRepo("neuro-vault");

  const result = workspace.run(["config", "init"], {
    stdin: answers("neuro-vault", repo.path, BLANK, ...acceptPhaseDefaults),
  });

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(workspace.readConfig(), {
    version: 1,
    projects: { "neuro-vault": repo.path },
    phases: {
      propose: { model: "fable", effort: "high", permissionMode: "auto" },
      apply: { model: "opus", effort: "medium", permissionMode: "auto" },
      review: { model: "opus", effort: "high", permissionMode: "auto" },
    },
  });
  assert.match(result.stdout, new RegExp(workspace.configPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("a known project alias resolves to its checkout", (t) => {
  const workspace = createWorkspace(t);
  const repo = workspace.createRepo("neuro-vault");
  workspace.writeConfig(configFixture({ "neuro-vault": repo.path }));

  const result = workspace.run(["project", "neuro-vault"]);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.trim(), repo.path);
});

test("an unknown project alias names the alias and the ones that do exist", (t) => {
  const workspace = createWorkspace(t);
  const repo = workspace.createRepo("neuro-vault");
  workspace.writeConfig(configFixture({ "neuro-vault": repo.path }));

  const result = workspace.run(["project", "nuero-vault"]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /unknown project "nuero-vault"/);
  assert.match(result.stderr, /neuro-vault/);
  assert.match(result.stderr, /opsx-orch config init/);
});

test("a command that needs a config explains how to make one when nobody can answer", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["project", "neuro-vault"]);

  assert.equal(workspace.hasConfig(), false);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /opsx-orch config init/);
});

test("config init leaves Codex review off unless the developer asks for it", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "init"], { stdin: answers(BLANK, ...acceptPhaseDefaults) });

  assert.equal(result.code, 0, result.stderr);
  assert.equal(workspace.readConfig().review, undefined);
});

test("config init records Codex as a reviewer and the model to review with", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["config", "init"], {
    stdin: answers(BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, BLANK, "y", "gpt-5.6-sol"),
  });

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(workspace.readConfig().review, { codex: { enabled: true, model: "gpt-5.6-sol" } });
});
