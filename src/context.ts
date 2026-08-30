import type { Writable } from "node:stream";

import type { Prompter } from "./prompt.ts";

/** Everything a command needs from the outside world. */
export interface Context {
  env: NodeJS.ProcessEnv;
  cwd: string;
  stdout: Writable;
  stderr: Writable;
  prompter: Prompter;
}
