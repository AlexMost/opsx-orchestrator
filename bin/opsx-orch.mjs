#!/usr/bin/env node
import { runCli } from "../src/cli.ts";
import { createPrompter } from "../src/prompt.ts";

const prompter = createPrompter(process.stdin, process.stdout);
try {
  process.exitCode = await runCli(process.argv.slice(2), {
    env: process.env,
    cwd: process.cwd(),
    stdout: process.stdout,
    stderr: process.stderr,
    prompter,
  });
} finally {
  prompter.close();
}
