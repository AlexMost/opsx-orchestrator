import readline from "node:readline";
import type { Readable, Writable } from "node:stream";

export interface AskOptions {
  /** Returned when the answer is blank, or when input has run out. */
  default?: string;
  /** Shown in parentheses before the default, e.g. the allowed values. */
  hint?: string;
}

export interface Prompter {
  ask(question: string, options?: AskOptions): Promise<string>;
  /** True once input has run out, so callers never loop forever on a closed stdin. */
  atEnd(): boolean;
  close(): void;
}

/** Asks questions on `output` and reads answers line by line from `input`. */
export function createPrompter(input: Readable, output: Writable): Prompter {
  const isTty = (input as Readable & { isTTY?: boolean }).isTTY === true;
  const rl = readline.createInterface({ input, output: isTty ? output : undefined, terminal: isTty });
  const lines = rl[Symbol.asyncIterator]();
  let ended = false;

  return {
    async ask(question, options = {}) {
      const fallback = options.default ?? "";
      const hint = options.hint ? ` (${options.hint})` : "";
      const shown = fallback ? ` [${fallback}]` : "";
      output.write(`${question}${hint}${shown}: `);

      if (ended) {
        output.write("\n");
        return fallback;
      }
      const next = await lines.next();
      if (next.done) {
        ended = true;
        output.write("\n");
        return fallback;
      }
      const answer = next.value.trim();
      if (!isTty) output.write(`${answer}\n`);
      return answer === "" ? fallback : answer;
    },
    atEnd() {
      return ended;
    },
    close() {
      rl.close();
    },
  };
}
