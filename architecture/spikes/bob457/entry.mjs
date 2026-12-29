// BOB-457 AC 3: the contract's entry, run as Guppy will run it (HOME, PATH and the entry's env, nothing else), in a throwaway layout
// of releases: node entry.mjs <W>, a new folder with rel/a and rel/b (each git archive + pnpm install), rel/current -> a, and an empty
// home/. With an empty HOME the program has no settings, so it never joins BobNet. The cache folder must not be there yet.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync, renameSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
const W = process.argv[2];
const cache = join(W, "home/Library/Caches/Guppy/bobnet-tools");
const tools = join(W, "rel/current/packages/client/src/tools.ts");
const sh = (c, a) => execFileSync(c, a, { encoding: "utf8" });
const size = () => {
  if (!existsSync(cache)) return "no folder";
  const files = readdirSync(cache, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  return `${files.length} files, ${(files.reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0) / 1e6).toFixed(1)} MB`;
};
const point = (to) => { symlinkSync(to, join(W, "rel/.new")); renameSync(join(W, "rel/.new"), join(W, "rel/current")); };
async function run(label, { young = true, cached = true, end = "stdin" } = {}) {
  const c = spawn(process.execPath, [...(young ? ["--max-semi-space-size=2"] : []), tools, "--for", "Guppy"],
    { env: { HOME: join(W, "home"), PATH: process.env.PATH, ...(cached && { NODE_COMPILE_CACHE: cache }) }, stdio: ["pipe", "pipe", "ignore"] });
  const say = (m) => c.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  let buf = "", got; const answered = new Promise((r) => (got = r));
  c.stdout.on("data", (d) => { buf += d; if (buf.includes('"id":3')) got(); });
  const t0 = performance.now();
  say({ id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "m", version: "0" } } });
  say({ method: "notifications/initialized" });
  say({ id: 2, method: "tools/list" });
  say({ id: 3, method: "tools/call", params: { name: "waiting", arguments: {} } });
  await Promise.race([answered, new Promise((_, no) => setTimeout(() => no(new Error(label + ": no answer")), 20000).unref())]);
  const ms = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 3000));
  const ps = Number(sh("ps", ["-o", "rss=", "-p", String(c.pid)])) / 1024;
  const fp = /phys_footprint: (\S+ \S+)/.exec(sh("footprint", ["-p", String(c.pid)]))?.[1];
  const during = size();
  const last = buf.trim().split("\n").map((l) => JSON.parse(l)).find((m) => m.id === 3).result.structuredContent;
  if (end === "stdin") c.stdin.end(); else c.kill(end);
  const [code, signal] = await once(c, "exit");
  console.log(`${label.padEnd(44)} ps ${ps.toFixed(0)} MB, footprint ${fp}, ${ms.toFixed(0)} ms, ${last.status}/${last.reason}, exit ${code ?? signal}; cache while it ran: ${during}; after: ${size()}`);
}
if (existsSync(cache)) throw new Error("the cache folder is there already: use a new <W>");
console.log(sh("sysctl", ["-n", "vm.swapusage"]).trim());
point("a");
await run("neither setting", { young: false, cached: false });
await run("args only", { cached: false });
await run("args only", { cached: false });
await run("both, no cache yet, ended by SIGKILL", { end: "SIGKILL" });
await run("both, no cache yet");
await run("both, second start");
await run("both, third start, ended by SIGTERM", { end: "SIGTERM" });
point("b");
await run("both, first start after a release");
await run("both, second start after a release");
console.log(sh("sysctl", ["-n", "vm.swapusage"]).trim());
