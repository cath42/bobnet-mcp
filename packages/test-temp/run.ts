import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Every package's vitest globalSetup (BOB-436): a run has one temp folder of its own, which TMPDIR names for all it
 * starts, so nothing a test makes lands loose in the system's. At the end it must be empty: what is left is named
 * and fails the run. It is removed either way.
 */
export function setup(): () => void {
  const before = process.env.TMPDIR, root = mkdtempSync(join(tmpdir(), "bobnet-test-"));
  process.env.TMPDIR = root;
  return () => {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
    // Two levels: a test file's own folder, and what is in it, whose names say which test made it.
    // miniflare's own folder (the broker's tests) is still in use here: it goes when vitest closes, after this.
    const left = readdirSync(root).filter((n) => !n.startsWith("miniflare-")).flatMap((n) => {
      const inside = statSync(join(root, n), { throwIfNoEntry: false })?.isDirectory() ? readdirSync(join(root, n)) : [];
      return inside.length ? inside.map((x) => join(n, x)) : [n];
    });
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    if (!left.length) return;
    process.exitCode = 1; // vitest only prints what a teardown throws, and exits 0
    throw new Error(`the tests left ${left.length} in the temp folder (removed now): ${left.slice(0, 20).join(", ")}`);
  };
}
