import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { createWorkspace } from "./helpers/harness.ts";

test("fake executables come first on PATH and record their arguments", (t) => {
  const workspace = createWorkspace(t);

  const result = execFileSync("cmux", ["hooks", "codex", "install", "--yes"], {
    env: workspace.env(),
    encoding: "utf8",
  });

  assert.equal(result, "Installed cmux hooks for codex\n");
  assert.deepEqual(workspace.calls("cmux"), [
    { tool: "cmux", args: ["hooks", "codex", "install", "--yes"] },
  ]);
});

test("fakes replay fixtures, including files the real tool would write", (t) => {
  const workspace = createWorkspace(t);
  const hooksFile = path.join(workspace.codexHome, "hooks.json");
  assert.equal(fs.existsSync(hooksFile), false);

  execFileSync("cmux", ["hooks", "codex", "install"], { env: workspace.env() });

  assert.match(fs.readFileSync(hooksFile, "utf8"), /cmux/);
});

test("removing a fake makes the tool missing from the isolated PATH", (t) => {
  const workspace = createWorkspace(t);
  workspace.removeFake("gh");

  assert.throws(() => execFileSync("gh", ["--version"], { env: workspace.env() }));
});

test("createRepo gives further independent repositories", (t) => {
  const workspace = createWorkspace(t);

  const other = workspace.createRepo("other-project");

  assert.notEqual(other.path, workspace.repo.path);
  assert.equal(
    execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: other.path, encoding: "utf8" }).trim(),
    other.path,
  );
});

test("HOME and the XDG directories are isolated from the developer's own", (t) => {
  const workspace = createWorkspace(t);

  assert.ok(workspace.home.startsWith(workspace.root));
  assert.ok(workspace.configHome.startsWith(workspace.root));
  assert.ok(workspace.stateHome.startsWith(workspace.root));
  assert.notEqual(workspace.home, process.env.HOME);
  assert.equal(fs.existsSync(workspace.configPath), false);
});

test("every workspace comes with a real git repository and a bare remote", (t) => {
  const workspace = createWorkspace(t);

  const repo = workspace.repo;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo.path, encoding: "utf8" }).trim();

  assert.equal(git("rev-parse", "--abbrev-ref", "HEAD"), "main");
  assert.equal(git("remote", "get-url", "origin"), repo.remotePath);
  assert.equal(
    execFileSync("git", ["rev-parse", "--is-bare-repository"], { cwd: repo.remotePath, encoding: "utf8" }).trim(),
    "true",
  );
  assert.equal(git("rev-parse", "HEAD"), git("rev-parse", "origin/main"));
});
