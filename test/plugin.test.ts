import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { REPO_ROOT } from "./helpers/harness.ts";

function readJson(relativePath: string): any {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8"));
}

test("the plugin manifest names the plugin and points at files that exist", () => {
  const manifest = readJson(".claude-plugin/plugin.json");

  assert.equal(manifest.name, "opsx-orchestrator");
  assert.ok(manifest.description, "a description is required");
  for (const skill of manifest.skills as string[]) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, skill, "SKILL.md")), `${skill}/SKILL.md is missing`);
  }
});

test("the plugin exposes the opsx-orch skill", () => {
  const skill = fs.readFileSync(path.join(REPO_ROOT, "skills", "opsx-orch", "SKILL.md"), "utf8");
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skill);

  assert.ok(frontmatter, "SKILL.md needs YAML frontmatter");
  assert.match(frontmatter[1]!, /^name: opsx-orch$/m);
  assert.match(frontmatter[1]!, /^description: .+/m);
});

test("the plugin exposes the opsx-orch entry point", () => {
  const packageJson = readJson("package.json");
  const entryPoint = packageJson.bin["opsx-orch"];

  assert.ok(entryPoint, "package.json must declare the opsx-orch bin");
  const file = path.join(REPO_ROOT, entryPoint);
  assert.ok(fs.existsSync(file));
  assert.ok(fs.statSync(file).mode & 0o111, "the entry point must be executable");

  const help = execFileSync(process.execPath, [file, "--help"], { encoding: "utf8" });
  assert.match(help, /opsx-orch doctor/);
});

test("the entry point runs with no dependencies installed", () => {
  const packageJson = readJson("package.json");

  assert.equal(packageJson.dependencies, undefined, "runtime dependencies are not allowed");
  assert.equal(packageJson.scripts.build, undefined, "there is no build step");
  assert.match(packageJson.engines.node, /24/);
});
