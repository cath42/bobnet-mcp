import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A temp folder for one test file, inside the run's (run.ts): tmpdir() is it until the function returned removes it. */
export function fileTemp(): () => void {
  const run = process.env.TMPDIR, dir = mkdtempSync(join(tmpdir(), "f-"));
  process.env.TMPDIR = dir;
  return () => {
    if (run === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = run;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  };
}
