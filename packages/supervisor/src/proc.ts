import { execFile, spawn as spawnProcess } from "node:child_process";
import { StringDecoder } from "node:string_decoder";

// The git and the commands the supervisor runs for a worker's land and rebase, or another laptop's land.

/** How much of a land's output a worker, a notice or a land event gets: its tail. */
export const LAND_OUTPUT_MAX = 20_000;

/** A land command's stdout line saying its local steps are done: the run slot is freed, the land goes on (BOB-347). */
export const LAND_FREE_SLOT = "BOBNET_FREE_SLOT";

export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile("git", ["-C", cwd, ...args], { encoding: "utf8" }, (err, stdout) => (err ? reject(err) : resolve(stdout.trim()))),
  );
}

/**
 * Runs a command without a shell, collecting stdout and stderr together. `onLine` hears each
 * stdout line as it comes (no newline, one trailing \r dropped; a last line without one at the end).
 */
export function runCommand(
  argv: string[],
  cwd: string,
  env: Record<string, string>,
  timeoutMs: number,
  onLine?: (line: string) => void,
): Promise<{ code: number; output: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawnProcess(argv[0]!, argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let timedOut = false;
    const take = (b: Buffer) => {
      output += b.toString("utf8");
      if (output.length > 4 * LAND_OUTPUT_MAX) output = output.slice(-2 * LAND_OUTPUT_MAX);
    };
    let partial = "";
    const decoder = new StringDecoder("utf8");
    const line = (l: string) => onLine!(l.endsWith("\r") ? l.slice(0, -1) : l);
    child.stdout.on("data", (b: Buffer) => {
      take(b);
      if (!onLine) return;
      const lines = (partial + decoder.write(b)).split("\n");
      // A line that never ends is kept to its tail, as the output is.
      partial = lines.pop()!.slice(-LAND_OUTPUT_MAX);
      for (const l of lines) line(l);
    });
    child.stdout.on("end", () => {
      if (onLine) partial += decoder.end();
      if (onLine && partial) line(partial);
      partial = "";
    });
    child.stderr.on("data", take);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 10_000).unref();
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, output: `${output}\n${err.message}`, timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, output, timedOut });
    });
  });
}

/** `export NAME='value'` lines, as `ops/scripts/local.sh env` prints them. */
export function parseExports(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^\s*export\s+([A-Za-z_][A-Za-z0-9_]*)=(?:'([^']*)'|"([^"]*)"|(\S*))\s*$/.exec(line);
    if (m) out[m[1]!] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}
