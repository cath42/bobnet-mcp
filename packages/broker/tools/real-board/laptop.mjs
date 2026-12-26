// A stand-in laptop: registers as mbp-1's supervisor over the real socket and reports a snapshot of made-up workers. argv: the week's share used, then any of "ask" (a permission with a long command), "lead" (one that a lead answers) and "old" (the week read 3 hours ago)
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
// ws isn't the broker's own dependency; pnpm keeps it beside those that are.
const PNPM = new URL("../../../../node_modules/.pnpm/", import.meta.url).pathname;
const of = (name) => PNPM + readdirSync(PNPM).filter((x) => x.startsWith(name + "@")).sort().at(-1) + "/node_modules/" + name;
const { WebSocket } = createRequire(import.meta.url)(of("ws"));
const used = Number(process.argv[2] ?? 0.84), has = (x) => process.argv.slice(3).includes(x);
const iso = (m) => new Date(Date.now() - m * 60e3).toISOString(), tok = (n) => ({ input: n, output: 0, cache_read: 0, cache_write: 0 });
const w = (id, name, project, session, o = {}) => ({ id, name, project, role: name.toLowerCase(), state: "running", task: "t", model: "opus", effort: "high", checkpoint: null, started_at: iso(55), ended_at: null, last_event_at: iso(1), tokens: tok(1400000), session, calls: 30, context: 88000, ctx: [30000, 60000, 88000], stalled: false, idle: false, ...o });
const even = (from, to, n, min) => ({ ctx: Array.from({ length: n }, (_, i) => Math.round(from + (to - from) * i / (n - 1))), ctx_even: true, ctx_at: Array.from({ length: n }, (_, i) => Math.round(min * 60 * i / (n - 1))), context: to, calls: n * 2 });
const workers = [w("w_lead0001", "Mario", "bobnet", "BOB-359 build B", { role: "mario", idle: true, ...even(38000, 91000, 40, 54), grew_10m: 6000 }),
 w("w_t0000001", "Luigi", "bobnet", "BOB-359 build B", { role: "luigi", ...even(42000, 212000, 60, 54), grew_10m: 52000, tokens: tok(28000000), checkpoint: "BOB-375 · tests pass" }),
 w("w_t0000002", "Bob", "helix", null, { role: "lead", ...even(60000, 168000, 30, 54), grew_10m: 1000 }),
 w("w_t0000003", "Homer", "helix", "LAND-464 build B", { ...even(30000, 77000, 20, 50), stalled: true, last_event_at: iso(42), grew_10m: 0 }),
 w("w_t0000004", "Daisy", "bobnet", null, { context: 0, ctx: [], calls: 0 })];
const LONG = Array.from({ length: 40 }, (_, i) => `node tools/step-${i}.mjs --input data/part-${i}.csv`).join("\n");
const snapshot = { supervisor: { started_at: iso(900), concurrency: 3, active: workers.length, queued: 0 }, workers, usage: [], decided: [], weekly: { used, resets_at: new Date(Date.now() + 40 * 3600e3).toISOString(), read_at: iso(has("old") ? 180 : 4) },
  pending: [has("ask") && { id: "r_1", worker_id: "w_t0000003", name: "Homer", kind: "approval", tool: "Bash", tier: "human", created_at: iso(6), preview: LONG.slice(0, 200), ask: { text: LONG, cut: false, questions: [] } },
    has("lead") && { id: "r_2", worker_id: "w_t0000001", name: "Luigi", kind: "approval", tool: "Bash", tier: "orchestrator", created_at: iso(3), preview: LONG.slice(0, 200), ask: { text: LONG, cut: true, questions: [] } }].filter(Boolean) };
const ws = new WebSocket("ws://localhost:8799/v1/ws", { headers: { "x-as": "laptop" } });
ws.on("message", (d) => console.log(String(d).slice(0, 300)));
ws.on("open", () => { ws.send(JSON.stringify({ t: "register", rid: "1", name: "supervisor", supervisor: true, projects: [], instance: "standin-0001" })); const rep = () => ws.send(JSON.stringify({ t: "report", rid: "2", as: "supervisor", snapshot })); setTimeout(rep, 300); setInterval(rep, 30000); });
ws.on("close", () => process.exit()); ws.on("error", (e) => console.log("err", e.message));
