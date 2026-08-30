import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { configFixture, createWorkspace } from "./helpers/harness.ts";
import type { Workspace } from "./helpers/harness.ts";

interface ReportedCheck {
  status: string;
  detail: string;
}

/** Parse doctor's report into `label → { status, detail }`. */
function report(stdout: string): Record<string, ReportedCheck> {
  const checks: Record<string, ReportedCheck> = {};
  for (const line of stdout.split("\n")) {
    const match = /^ {2}(ok|missing|invalid) {2,}(\S(?:[^ ]| (?! ))*) {2,}(.*)$/.exec(line);
    if (match) checks[match[2]!] = { status: match[1]!, detail: match[3]! };
  }
  return checks;
}

/** A repository where every prerequisite is satisfied, with Codex review off. */
function healthyWorkspace(t: Parameters<typeof createWorkspace>[0]): Workspace {
  const workspace = createWorkspace(t);
  workspace.writeConfig(configFixture());
  return workspace;
}

/** The same repository, with Codex turned on as a second reviewer. */
function codexReviewWorkspace(t: Parameters<typeof createWorkspace>[0]): Workspace {
  const workspace = createWorkspace(t);
  workspace.installCodexHooks();
  workspace.writeConfig(configFixture({ codex: true }));
  return workspace;
}

test("doctor reports every prerequisite as present on a healthy machine", (t) => {
  const workspace = healthyWorkspace(t);

  const result = workspace.run(["doctor"]);

  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  const checks = report(result.stdout);
  assert.deepEqual(
    Object.fromEntries(Object.entries(checks).map(([label, check]) => [label, check.status])),
    { cmux: "ok", openspec: "ok", gh: "ok", claude: "ok", node: "ok", repository: "ok", config: "ok" },
  );
  assert.equal(checks["cmux"]?.detail, `${workspace.binDir}/cmux`);
  assert.match(checks["node"]?.detail ?? "", /^v\d+\./);
  assert.equal(checks["config"]?.detail, workspace.configPath);
  assert.equal(checks["repository"]?.detail, workspace.repo.path);
});

test("a tool that is not on PATH is reported as missing, with how to get it", (t) => {
  const workspace = healthyWorkspace(t);
  workspace.removeFake("gh");

  const result = workspace.run(["doctor"]);

  assert.equal(result.code, 1);
  const gh = report(result.stdout)["gh"];
  assert.equal(gh?.status, "missing");
  assert.match(gh?.detail ?? "", /not on PATH/);
  assert.match(gh?.detail ?? "", /cli\.github\.com/);
  assert.match(result.stdout, /1 problem found: gh\./);
});

test("an invalid config is rejected with the offending key named", (t) => {
  const workspace = healthyWorkspace(t);
  const broken = configFixture();
  (broken as any).phases.propose.effort = "extreme";
  workspace.writeConfig(broken);

  const result = workspace.run(["doctor"]);

  assert.equal(result.code, 1);
  assert.equal(report(result.stdout)["config"]?.status, "invalid");
  assert.match(result.stdout, /phases\.propose\.effort: expected one of: low, medium, high, xhigh, max — got "extreme"/);
});

test("an unknown config key is named too", (t) => {
  const workspace = healthyWorkspace(t);
  const broken = configFixture();
  (broken as any).phasez = {};
  workspace.writeConfig(broken);

  const result = workspace.run(["doctor"]);

  assert.equal(result.code, 1);
  assert.match(result.stdout, /phasez: unknown key/);
});

test("doctor offers to install the Codex cmux hooks and installs them on yes", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.removeCodexHooks();

  const result = workspace.run(["doctor"], { stdin: "y\n" });

  assert.match(result.stdout, /Install the Codex cmux hooks now\?/);
  assert.deepEqual(workspace.calls("cmux"), [
    { tool: "cmux", args: ["hooks", "codex", "install", "--yes"] },
  ]);
  assert.equal(report(result.stdout)["codex cmux hooks"]?.status, "ok");
  assert.equal(result.code, 0, result.stdout);
});

test("declining the offer leaves the hooks alone and keeps doctor unhappy", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.removeCodexHooks();

  const result = workspace.run(["doctor"], { stdin: "n\n" });

  assert.deepEqual(workspace.calls("cmux"), []);
  assert.match(result.stdout, /Install them later with: cmux hooks codex install/);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /1 problem found: codex cmux hooks\./);
});

test("--yes installs the hooks without asking", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.removeCodexHooks();

  const result = workspace.run(["doctor", "--yes"]);

  assert.doesNotMatch(result.stdout, /Install the Codex cmux hooks now\?/);
  assert.deepEqual(workspace.calls("cmux"), [
    { tool: "cmux", args: ["hooks", "codex", "install", "--yes"] },
  ]);
  assert.equal(result.code, 0, result.stdout);
});

test("without cmux the hooks are reported but not offered", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.removeCodexHooks();
  workspace.removeFake("cmux");

  const result = workspace.run(["doctor"], { stdin: "y\n" });

  assert.doesNotMatch(result.stdout, /Install the Codex cmux hooks now\?/);
  assert.deepEqual(workspace.calls("cmux"), []);
  assert.equal(report(result.stdout)["codex cmux hooks"]?.status, "missing");
  assert.equal(result.code, 1);
});

test("the first run in a repository walks the developer through the config, then reports", (t) => {
  const workspace = createWorkspace(t);
  assert.equal(workspace.hasConfig(), false);

  // propose model, then defaults for everything else, then no to Codex.
  const result = workspace.run(["doctor"], { stdin: `sonnet${"\n".repeat(10)}` });

  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /No config yet at/);
  assert.equal(workspace.readConfig().phases.propose.model, "sonnet");
  assert.equal(report(result.stdout)["config"]?.status, "ok");
});

test("hook scripts that Codex has not enabled are reported as missing", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.disableCodexHooksFeature();

  const result = workspace.run(["doctor"], { stdin: "n\n" });

  const hooks = report(result.stdout)["codex cmux hooks"];
  assert.equal(hooks?.status, "missing");
  assert.match(hooks?.detail ?? "", /not enabled/);
  assert.equal(result.code, 1);
});

test("a first run with nobody there does not invent a config", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["doctor"]);

  assert.equal(workspace.hasConfig(), false, "no config should be written without answers");
  assert.equal(report(result.stdout)["config"]?.status, "missing");
  assert.match(result.stdout, /opsx-orch config init/);
  assert.equal(result.code, 1);
});

test("with Codex review off, neither codex nor its hooks are checked at all", (t) => {
  const workspace = healthyWorkspace(t);
  workspace.removeFake("codex");
  workspace.removeCodexHooks();

  const result = workspace.run(["doctor"]);

  const checks = report(result.stdout);
  assert.equal(checks["codex"], undefined, "codex should not be checked when it is not a reviewer");
  assert.equal(checks["codex cmux hooks"], undefined);
  assert.equal(result.code, 0, result.stdout);
});

test("with Codex review on, codex and its hooks are checked", (t) => {
  const workspace = codexReviewWorkspace(t);

  const result = workspace.run(["doctor"]);

  const checks = report(result.stdout);
  assert.equal(checks["codex"]?.status, "ok");
  assert.equal(checks["codex cmux hooks"]?.status, "ok");
  assert.equal(result.code, 0, result.stdout);
});

test("with Codex review on, a missing codex is a problem", (t) => {
  const workspace = codexReviewWorkspace(t);
  workspace.removeFake("codex");

  const result = workspace.run(["doctor"]);

  assert.equal(report(result.stdout)["codex"]?.status, "missing");
  assert.equal(result.code, 1);
});

test("doctor outside a git repository reports that, and checks nothing repo-shaped", (t) => {
  const workspace = createWorkspace(t);

  const result = workspace.run(["doctor"], { cwd: workspace.outsideRepo });

  const checks = report(result.stdout);
  assert.equal(checks["repository"]?.status, "missing");
  assert.match(checks["repository"]?.detail ?? "", /not inside a git repository/);
  assert.equal(checks["cmux"]?.status, "ok", "tool checks still run");
  assert.equal(checks["config"]?.status, "missing");
  assert.equal(result.code, 1);
});

test("doctor finds the repository config from a subdirectory", (t) => {
  const workspace = healthyWorkspace(t);
  const nested = path.join(workspace.repo.path, "src", "deep");
  fs.mkdirSync(nested, { recursive: true });

  const result = workspace.run(["doctor"], { cwd: nested });

  assert.equal(report(result.stdout)["config"]?.detail, workspace.configPath);
  assert.equal(result.code, 0, result.stdout);
});
