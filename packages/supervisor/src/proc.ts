import { execFile, spawn as spawnProcess } from "node:child_process";

// The git and the commands the supervisor runs for a worker's land and rebase, or another laptop's land.

/** How much of a land's output a worker, a notice or a land event gets: its tail. */
export const LAND_OUTPUT_MAX = 20_000;

export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile("git", ["-C", cwd, ...args], { encoding: "utf8" }, (err, stdout) => (err ? reject(err) : resolve(stdout.trim()))),
  );
}

/** Runs a command without a shell, collecting stdout and stderr together. */
export function runCommand(argv: string[], cwd: string, env: Record<string, string>, timeoutMs: number): Promise<{ code: number; output: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawnProcess(argv[0]!, argv.slice(1), { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let timedOut = false;
    const take = (b: Buffer) => {
      output += b.toString("utf8");
      if (output.length > 4 * LAND_OUTPUT_MAX) output = output.slice(-2 * LAND_OUTPUT_MAX);
    };
    child.stdout.on("data", take);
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
