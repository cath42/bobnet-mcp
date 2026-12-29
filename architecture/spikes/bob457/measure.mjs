import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
const R = "/Users/ct/Code/bobnet-mcp-toad";
const base = { HOME: tmpdir(), PATH: process.env.PATH, BOBNET_URL: "ws://127.0.0.1:9/v1/ws", BOBNET_ACCESS_CLIENT_ID: "x", BOBNET_ACCESS_CLIENT_SECRET: "y" };
const rss0 = (pid) => Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)], { encoding: "utf8" })) / 1024;
const fp = (pid) => { const o = execFileSync("footprint", ["-p", String(pid)], { encoding: "utf8" }); return [/phys_footprint: (\S+ \S+)/.exec(o)?.[1], /phys_footprint_peak: (\S+ \S+)/.exec(o)?.[1]]; };
const rss = (pid) => { const [f, pk] = fp(pid); return { toFixed: () => `rss ${rss0(pid).toFixed(0)}, footprint ${f}, peak ${pk};` }; };
async function program(label, args, env = {}) {
  const out = [];
  for (let run = 0; run < 3; run++) {
    const c = spawn(process.execPath, [...args, "--for", "Guppy"], { env: { ...base, ...env }, stdio: ["pipe", "pipe", "ignore"] });
    const say = (m) => c.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
    let buf = ""; let got;
    const listed = new Promise((r) => (got = r));
    c.stdout.on("data", (d) => { buf += d; if (buf.includes('"id":2')) got(); });
    const t0 = performance.now();
    say({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "m", version: "0" } } });
    say({ method: "notifications/initialized" });
    say({ id: 2, method: "tools/list" });
    await Promise.race([listed, new Promise((_, j) => setTimeout(() => j(new Error(label + ": no list")), 15000))]);
    const ms = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 3000));
    out.push(`${rss(c.pid).toFixed(0)} ${ms.toFixed(0)} ms`);
    c.stdin.end();
    await once(c, "exit");
  }
  console.log(label.padEnd(46), out.join(" | "));
}
async function plain(label, args, env = {}) {
  const out = [];
  for (let run = 0; run < 2; run++) {
    const c = spawn(process.execPath, args, { env: { ...base, ...env }, stdio: ["pipe", "ignore", "inherit"] });
    await new Promise((r) => setTimeout(r, 2500));
    out.push(rss(c.pid).toFixed(0));
    c.stdin.end(); c.kill("SIGTERM"); await once(c, "exit");
  }
  console.log(label.padEnd(46), out.join(" | "));
}
const which = process.argv[2] ?? "all";
if (which === "all" || which === "prog") {
  await program("source (tools.ts), as released", [`${R}/packages/client/src/tools.ts`]);
  await program("source + NODE_COMPILE_CACHE", [`${R}/packages/client/src/tools.ts`], { NODE_COMPILE_CACHE: "/tmp/toad-457/cc" });
  await program("built: own code one file, SDK+zod as installed", [`${R}/packages/client/.toad457-own.mjs`]);
  await program("built: one file with everything", ["/tmp/toad-457/all.mjs"]);
  await program("built: one file, minified", ["/tmp/toad-457/all.min.mjs"]);
  await program("built one file + compile cache", ["/tmp/toad-457/all.mjs"], { NODE_COMPILE_CACHE: "/tmp/toad-457/cc2" });
  await program("built one file, --max-semi-space-size=1", ["--max-semi-space-size=1", "/tmp/toad-457/all.mjs"]);
}
if (which === "all" || which === "plain") {
  const hold = "setInterval(()=>{},1000);";
  await plain("node alone", ["-e", hold]);
  for (const f of process.argv.slice(3)) await plain(f.replace(R, ""), ["--import", f, "-e", hold]);
}
