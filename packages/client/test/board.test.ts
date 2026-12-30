import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { ServerFrame } from "@bobnet/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket as WsClient, WebSocketServer } from "ws";
import { BOARD_TOOLS, fitHandoff, handoffBudget } from "../src/board-tools.ts";
import { CaptureQueue, type CaptureSend } from "../src/capture-queue.ts";
import { BrokerConnection, BrokerError } from "../src/connection.ts";
import type { Logger } from "../src/log.ts";
import { createServer } from "../src/server.ts";

// The board from an interactive agent (ADR 0001 §8, §12): the seven tools, the
// capture queue that never waits, and the 60 s wait for everything else.

const quiet: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const WsImpl = WsClient as unknown as NonNullable<ConstructorParameters<typeof BrokerConnection>[0]["WebSocketImpl"]>;
const dir = () => mkdtempSync(join(tmpdir(), "bobnet-captures-"));
const until = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("condition not met");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const queued = (d: string) => readdirSync(d).filter((n) => n.endsWith(".json"));

/** A broker that answers registers, and board_op with what `board` says. */
function fakeBroker(board: (op: Record<string, unknown>) => { ok: unknown } | { code: string; message: string } | { drop: true } = () => ({ ok: {} }), port = 0) {
  const wss = new WebSocketServer({ port });
  const ops: Array<Record<string, unknown>> = [];
  const sockets = new Set<import("ws").WebSocket>();
  wss.on("connection", (ws) => {
    sockets.add(ws);
    const send = (f: ServerFrame) => ws.send(JSON.stringify(f));
    send({ t: "welcome", v: 1, identity: { kind: "laptop", laptop: "mbp-1" } });
    ws.on("message", (raw) => {
      const f = JSON.parse(raw.toString()) as Record<string, unknown>;
      const rid = f["rid"] as string;
      if (f["t"] === "register") send({ t: "ok", rid, result: { address: `${f["name"]}@mbp-1`, queued: 0 } });
      if (f["t"] === "board_op") {
        ops.push(f);
        const r = board(f["op"] as Record<string, unknown>);
        if ("drop" in r) ws.terminate();
        else if ("ok" in r) send({ t: "ok", rid, result: r.ok } as ServerFrame);
        else send({ t: "error", rid, code: r.code, message: r.message } as ServerFrame);
      }
    });
    ws.on("close", () => sockets.delete(ws));
  });
  return {
    url: `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`,
    ops,
    port: (wss.address() as AddressInfo).port,
    close: () => new Promise<void>((r) => wss.close(() => r())),
    /** The broker goes away: its connections drop and it takes no new ones. */
    down: () => {
      for (const ws of sockets) ws.terminate();
      return new Promise<void>((r) => wss.close(() => r()));
    },
  };
}

const cleanup: Array<() => unknown> = [];
afterEach(async () => {
  for (const c of cleanup.splice(0).reverse()) await c();
});

describe("the capture queue", () => {
  it("writes the capture first, and answers its id when the board takes it within two seconds", async () => {
    const d = dir();
    const sent: Array<{ as: string; id: string }> = [];
    const send: CaptureSend = async (as, op) => {
      sent.push({ as, id: op.capture_id });
      expect(queued(d)).toEqual([`${op.capture_id}.json`]);
      return { ref: "LAND-7", seq: 3, duplicate: false, dropped: [] };
    };
    const out = await new CaptureQueue(send, { dir: d }).capture("Luigi", { project: "helix", title: "Slow chart" });
    expect(out).toMatchObject({ ref: "LAND-7", queued: false, capture_id: sent[0]!.id });
    expect(sent[0]!.as).toBe("Luigi");
    expect(queued(d)).toEqual([]);
  });

  it("says queued when the board is away, and the next flush sends it under the same id", async () => {
    const d = dir();
    let up = false;
    const ids: string[] = [];
    const send: CaptureSend = async (_as, op) => {
      ids.push(op.capture_id);
      if (!up) throw new BrokerError("unavailable", "the board is unavailable since then; wait and retry");
      return { ref: "LAND-8", seq: 4, duplicate: false, dropped: [] };
    };
    const q = new CaptureQueue(send, { dir: d, answerMs: 50 });
    const out = await q.capture("Luigi", { project: "helix", title: "x" });
    expect(out).toEqual({ capture_id: expect.any(String), queued: true, message: "queued; it gets its id when the board is back" });
    expect(queued(d)).toHaveLength(1);

    up = true;
    // Only the process hosting the name it was captured as sends it.
    expect(await q.flush((n) => n === "Mario")).toEqual({ sent: 0, kept: 1 });
    expect(await q.flush((n) => n === "Luigi")).toEqual({ sent: 1, kept: 0 });
    expect(new Set(ids)).toEqual(new Set([out.capture_id]));
    expect(queued(d)).toEqual([]);
  });

  it("keeps what the board refuses in refused/, never dropping it in silence", async () => {
    const d = dir();
    const errors: string[] = [];
    const send: CaptureSend = async () => {
      throw new BrokerError("invalid", "No project hlix");
    };
    await expect(new CaptureQueue(send, { dir: d, onError: (m) => errors.push(m) }).capture("Luigi", { project: "hlix", title: "x" })).rejects.toMatchObject({
      code: "invalid",
    });
    expect(queued(d)).toEqual([]);
    expect(readdirSync(join(d, "refused"))).toHaveLength(1);
    expect(errors).toEqual(["capture refused by the board"]);
  });
});

describe("a board operation while the broker is away", () => {
  it("waits, then fails saying since when the board is unavailable", async () => {
    const conn = new BrokerConnection({ url: "ws://127.0.0.1:9", credentials: { clientId: "x", clientSecret: "y" }, log: quiet, onPush() {}, WebSocketImpl: WsImpl });
    conn.start();
    cleanup.push(() => conn.stop());
    const t0 = Date.now();
    await expect(conn.boardOp("Luigi", { op: "projects" }, undefined, 200)).rejects.toMatchObject({
      code: "unavailable",
      message: expect.stringMatching(/^the board is unavailable since \d{4}-\d\d-\d\dT.*; wait and retry$/),
    });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);
  });
});

describe("a write the connection resends with its key (ADR 0001 §12)", () => {
  async function connected(board: Parameters<typeof fakeBroker>[0]) {
    const broker = fakeBroker(board);
    cleanup.push(broker.close);
    const conn = new BrokerConnection({ url: broker.url, credentials: { clientId: "x", clientSecret: "y" }, log: quiet, onPush() {}, WebSocketImpl: WsImpl });
    conn.start();
    cleanup.push(() => conn.stop());
    await conn.register({ name: "Luigi" });
    return { broker, conn };
  }
  const create = { op: "create", project: "helix", kind: "backlog", type: "bug", title: "Slow" } as const;

  it("resends a write dropped in flight, under the same key, and answers its result", async () => {
    let sends = 0;
    const { broker, conn } = await connected((op) => (op["op"] === "create" && ++sends === 1 ? { drop: true } : { ok: { ref: "LAND-4", seq: 1 } }));
    await expect(conn.boardOp("Luigi", create)).resolves.toEqual({ ref: "LAND-4", seq: 1 });
    const writes = broker.ops.filter((o) => (o["op"] as { op: string }).op === "create");
    expect(writes).toHaveLength(2);
    expect(writes[0]!["key"]).toEqual(expect.any(String));
    expect(writes[1]!["key"]).toBe(writes[0]!["key"]);
    // Each write gets its own key; a read gets none.
    await conn.boardOp("Luigi", create);
    expect(broker.ops.at(-1)!["key"]).not.toBe(writes[0]!["key"]);
    await conn.boardOp("Luigi", { op: "projects" });
    expect(broker.ops.at(-1)).not.toHaveProperty("key");
  }, 10_000);

  it("resends while the board is unavailable, then fails as unavailable once the wait is spent", async () => {
    let up = false;
    const { broker, conn } = await connected(() => (up ? { ok: { ref: "LAND-5", seq: 2 } } : { code: "unavailable", message: "The board can't be reached; retry" }));
    setTimeout(() => (up = true), 1000).unref();
    await expect(conn.boardOp("Luigi", create, undefined, 5000)).resolves.toEqual({ ref: "LAND-5", seq: 2 });
    expect(new Set(broker.ops.map((o) => o["key"])).size).toBe(1);
    expect(broker.ops).toHaveLength(2);

    up = false;
    await expect(conn.boardOp("Luigi", create, undefined, 3000)).rejects.toMatchObject({
      code: "unavailable",
      message: expect.stringMatching(/^the board is unavailable since \d{4}-.*; wait and retry$/),
    });
  }, 15_000);

  it("doesn't resend a refusal", async () => {
    const { broker, conn } = await connected(() => ({ code: "conflict", message: "Q-1 is answered already" }));
    await expect(conn.boardOp("Luigi", create)).rejects.toMatchObject({ code: "conflict" });
    expect(broker.ops).toHaveLength(1);
  });
});

describe("a board tool while the broker is down (BOB-2 #12, ADR 0001 §12)", () => {
  async function away() {
    const broker = fakeBroker(() => ({ ok: { item: { ref: "LAND-1" } } }));
    cleanup.push(broker.close);
    const s = createServer({ url: broker.url, credentials: { clientId: "x", clientSecret: "y" }, log: quiet, WebSocketImpl: WsImpl, captureDir: dir() });
    s.connection.start();
    cleanup.push(() => s.connection.stop());
    await s.register({ name: "Luigi" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "1" });
    await Promise.all([s.server.connect(a), client.connect(b)]);
    const lost = Date.now();
    await broker.down();
    await until(() => !s.connection.connected);
    // The agent's own MCP client allows the tool longer than the board waits.
    const get = () =>
      client.callTool({ name: "board_get", arguments: { project: "helix", ref: "LAND-1" } }, undefined, { timeout: 120_000 }) as Promise<{ isError?: boolean; content: Array<{ text: string }> }>;
    return { broker, get, lost };
  }

  it("waits the full 60 s, then fails saying since when, for the agent to retry", async () => {
    const { get, lost } = await away();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    cleanup.push(() => vi.useRealTimers());
    let settled = false;
    const result = get().finally(() => (settled = true));
    await vi.advanceTimersByTimeAsync(59_900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    const r = await result;
    expect(r.isError).toBe(true);
    const since = /^unavailable: the board is unavailable since (\S+); wait and retry$/.exec(r.content[0]!.text);
    expect(since).not.toBeNull();
    // Since the broker was lost, not since the call.
    expect(Date.parse(since![1]!)).toBeGreaterThanOrEqual(lost - 1);
    expect(Date.parse(since![1]!)).toBeLessThan(lost + 1000);
  });

  it("goes through when the broker is back within the wait", async () => {
    const { broker, get } = await away();
    const result = get();
    await new Promise((r) => setTimeout(r, 300));
    const back = fakeBroker(() => ({ ok: { item: { ref: "LAND-1" } } }), broker.port);
    cleanup.push(back.down);
    const r = await result;
    expect(r.isError ?? false).toBe(false);
    expect(JSON.parse(r.content[0]!.text)).toMatchObject({ item: { ref: "LAND-1" } });
    expect(back.ops).toHaveLength(1);
  }, 10_000);
});

describe("the board tools in the channel client", () => {
  async function session(board?: Parameters<typeof fakeBroker>[0], captureDir = dir()) {
    const broker = fakeBroker(board);
    cleanup.push(broker.close);
    const s = createServer({ url: broker.url, credentials: { clientId: "x", clientSecret: "y" }, log: quiet, WebSocketImpl: WsImpl, captureDir });
    s.connection.start();
    cleanup.push(() => s.connection.stop());
    await s.register({ name: "Luigi" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "1" });
    await Promise.all([s.server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text: string }> };
      return { isError: r.isError ?? false, text: r.content[0]!.text };
    };
    return { broker, client, call, captureDir };
  }

  it("lists the seven tools beside the messaging ones", async () => {
    const { client } = await session();
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["board_list", "board_get", "board_capture", "board_write", "board_ask", "close_session", "board_grants"]));
    expect(BOARD_TOOLS).toHaveLength(7);
    // The kinds, as BOB-10 #5 defines them, are in the tools' descriptions.
    const said = (n: string) => BOARD_TOOLS.find((t) => t.name === n)!.description;
    expect(said("board_capture")).toMatch(/type bug: delivered behaviour that breaks an accepted criterion, found after Done/);
    expect(said("board_capture")).toMatch(/A review's blocker or major is not a bug: it is a task of the feature under review/);
    expect(said("board_write")).toMatch(/A bug is Done once its fix has landed/);
    expect(said("close_session")).toMatch(/tasks of the feature under review, never bugs/);
    expect(said("close_session")).toMatch(/bug moved to Done needs its criteria checked first/);
    // The right to answer: what it allows, yes or no and no levels (ADR 0023 §4, §6; BOB-447 AC 2).
    expect(said("board_grants")).toMatch(/answers \(true or false\) is the right to answer: a voice agent's tools name, such as guppy-tools, may record Casper's answers and done marks by voice in this project, correct and take back those it recorded in the last 24 hours, and nothing else\./);
    expect(said("board_grants")).toMatch(/Each one counts as his answer.*It needs read, and only a tools name can use it; left out of a change, it stays as it is\./);
    expect(said("board_grants")).toMatch(/To take it away \(answers: false, or revoke\), name the laptop of the rule that gives it/);
    expect(said("board_grants")).not.toMatch(/level|record_only|counts as a rule/i);
  });

  it("offers keep and withdraw in board_write, and tells a lead to ask Casper in board_ask (ADR 0011 §2, §5)", async () => {
    const { client, broker, call } = await session(() => ({ ok: { ref: "Q-14", seq: 3 } }));
    const tools = (await client.listTools()).tools;
    const write = tools.find((t) => t.name === "board_write")!;
    expect((write.inputSchema.properties as Record<string, { enum?: string[] }>)["op"]!.enum).toEqual(expect.arrayContaining(["keep", "withdraw"]));
    expect(write.description).toMatch(/keep \{ref, reason\}.*withdraw \{ref, reason\}/);
    expect(tools.find((t) => t.name === "board_ask")!.description).toContain("A lead waiting on Casper asks here, with holds_sessions, never only in plain text.");
    await call("board_write", { project: "bobnet", op: "keep", fields: { ref: "Q-14", reason: "Still waits on the move" } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "keep", project: "bobnet", ref: "Q-14", reason: "Still waits on the move" } });
    await call("board_write", { project: "bobnet", op: "withdraw", fields: { ref: "Q-14", reason: "Moot: the laptop moved" } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "withdraw", project: "bobnet", ref: "Q-14", reason: "Moot: the laptop moved" } });
  });

  it("offers plan_sessions in board_write, for the lead to record a feature's sessions, checked before sending (ADR 0022 §1; BOB-369)", async () => {
    let reply: { ok: unknown } | { code: string; message: string } = { ok: { ref: "BOB-359", seq: 5 } };
    const { client, broker, call } = await session(() => reply);
    const write = (await client.listTools()).tools.find((t) => t.name === "board_write")!;
    expect((write.inputSchema.properties as Record<string, { enum?: string[] }>)["op"]!.enum).toContain("plan_sessions");
    expect(write.description).toContain("plan_sessions {feature, sessions: [{kind: design|build|review|retro, label}], final, reason?}");
    expect(write.description).toContain("when the feature starts and again whenever the plan changes, a review that sends work back included");
    const plan = { feature: "BOB-359", sessions: [{ kind: "build", label: "B" }, { kind: "review", label: "B" }], final: false, reason: "Review A sent nothing back" };
    expect((await call("board_write", { project: "bobnet", op: "plan_sessions", fields: plan })).isError).toBe(false);
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "plan_sessions", project: "bobnet", ...plan } });
    const sent = broker.ops.length;
    // final has no default: whether more may come is the lead's to say.
    const { final: _, ...unsaid } = plan;
    expect(await call("board_write", { project: "bobnet", op: "plan_sessions", fields: unsaid })).toMatchObject({ isError: true, text: expect.stringContaining("bad_arguments: final") });
    expect(broker.ops).toHaveLength(sent);
    reply = { code: "forbidden", message: "Luigi may not plan or close sessions on bobnet; Mario may" };
    expect(await call("board_write", { project: "bobnet", op: "plan_sessions", fields: plan })).toEqual({ isError: true, text: `forbidden: ${reply.message}` });
  });

  it("takes an urgent mark and a release hold on an ask and on an edit, and says to name what it holds (ADR 0022 §4; BOB-369)", async () => {
    const { broker, call } = await session(() => ({ ok: { ref: "Q-42", seq: 6 } }));
    await call("board_ask", { project: "bobnet", ask: { text: "Is R10 done?", holds: ["BOB-359"], holds_releases: ["R10"], urgent: true } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "ask", holds: ["BOB-359"], holds_releases: ["R10"], urgent: true } });
    await call("board_ask", { project: "bobnet", edit: { ref: "Q-42", set: { holds_releases: [], urgent: false } } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "edit_question", ref: "Q-42", set: { holds_releases: [], urgent: false } } });
    const sent = broker.ops.length;
    expect((await call("board_ask", { project: "bobnet", ask: { text: "x", holds_releases: ["BOB-359"] } })).text).toMatch(/bad_arguments: holds_releases/);
    expect(broker.ops).toHaveLength(sent);
    expect(BOARD_TOOLS.find((t) => t.name === "board_ask")!.description).toContain(
      "Name what the ask holds up: items (a task or a feature) in holds, sessions in holds_sessions, releases in holds_releases.",
    );
  });

  it("sends operations as the session's own name, with no ctx, and defaults the project to its only one", async () => {
    const { broker, call } = await session((op) => (op["op"] === "projects" ? { ok: { projects: [{ key: "helix" }] } } : { ok: { items: [], total: 0, cursor: null } }));
    await call("board_list", { of: "backlog" });
    expect(broker.ops.at(-1)).toMatchObject({ t: "board_op", as: "Luigi", op: { op: "list", project: "helix", of: "backlog" } });
    expect(broker.ops.at(-1)).not.toHaveProperty("ctx");
    await call("board_write", { project: "helix", op: "update", fields: { ref: "LAND-2", set: { status: "Done" } } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "update", project: "helix", ref: "LAND-2", set: { status: "Done" } } });
    // A feature's release, by the PO's 'release' grant (BOB-122): null takes it out of any.
    await call("board_write", { project: "helix", op: "set_release", fields: { ref: "LAND-1", release: "R2" } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "set_release", project: "helix", ref: "LAND-1", release: "R2" } });
    await call("board_write", { project: "helix", op: "set_release", fields: { ref: "LAND-1", release: null } });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "set_release", ref: "LAND-1", release: null } });
  });

  it("offers the release ops in board_write, checked before sending (BOB-189)", async () => {
    const { client, broker, call } = await session(() => ({ ok: { ref: "R3", seq: 4 } }));
    const write = (await client.listTools()).tools.find((t) => t.name === "board_write")!;
    const ops = ["create_release", "update_release", "order_releases", "close_release", "reopen_release"];
    expect((write.inputSchema.properties as Record<string, { enum?: string[] }>)["op"]!.enum).toEqual(expect.arrayContaining(ops));
    for (const op of ops) expect(write.description).toContain(`${op} {`);
    const sent = [
      { op: "create_release", fields: { title: "Nightly", goal: "Every day starts green" } },
      { op: "update_release", fields: { ref: "R3", set: { spec_url: "https://example.com/r3" } } },
      { op: "order_releases", fields: { refs: ["R0", "R1", "R2", "R3"] } },
      { op: "close_release", fields: { ref: "R0", moves: [{ feature: "LAND-12", to: "R3" }, { feature: "LAND-14", to: null }] } },
      { op: "reopen_release", fields: { ref: "R0", reason: "closed too soon" } },
    ];
    for (const { op, fields } of sent) {
      expect((await call("board_write", { project: "helix", op, fields })).isError).toBe(false);
      expect(broker.ops.at(-1)).toMatchObject({ op: { ...fields, op, project: "helix" } });
    }
    const before = broker.ops.length;
    const bad = await call("board_write", { project: "helix", op: "close_release", fields: { moves: [] } });
    expect(bad).toMatchObject({ isError: true, text: expect.stringContaining("bad_arguments: ref") });
    expect(broker.ops).toHaveLength(before);
  });

  it("offers gate, drop and move in board_write, with Casper's ruling, checked before sending (ADR 0018; BOB-261)", async () => {
    const { client, broker, call } = await session(() => ({ ok: { ref: "LAND-232", seq: 9 } }));
    const write = (await client.listTools()).tools.find((t) => t.name === "board_write")!;
    expect(write.description).toContain("action add|edit|check|uncheck|gate|drop|move");
    expect(write.description).toContain("ruling: {ref} of a question he answered or an action he marked done, or his words verbatim {words, where, when} (needs the questions right)");
    expect(write.description).toContain("Don't ask him again for a decision he has made.");
    const ruling = { words: "Why, I already said so", where: "Riker's session, relayed by poe", when: "2026-11-28 19:56" };
    const change = { action: "move", n: 7, to: "LAND-258", reason: "Casper moved it to LAND-258", ruling };
    expect((await call("board_write", { project: "helix", op: "criteria", fields: { ref: "LAND-232", change } })).isError).toBe(false);
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "criteria", project: "helix", ref: "LAND-232", change } });
    const before = broker.ops.length;
    const both = await call("board_write", { project: "helix", op: "criteria", fields: { ref: "LAND-232", change: { ...change, ruling: { ref: "Q-31", ...ruling } } } });
    expect(both).toMatchObject({ isError: true, text: expect.stringContaining("bad_arguments: change.ruling") });
    expect(broker.ops).toHaveLength(before);
  });

  it("answers a refusal and a bad argument as errors naming why", async () => {
    const { call } = await session(() => ({ code: "forbidden", message: "Luigi may not change status on LAND-2 in helix; Picard may" }));
    expect(await call("board_write", { project: "helix", op: "update", fields: { ref: "LAND-2", set: { status: "Done" } } })).toEqual({
      isError: true,
      text: "forbidden: Luigi may not change status on LAND-2 in helix; Picard may",
    });
    const bad = await call("board_write", { project: "helix", op: "update", fields: { ref: "LAND-2", set: { status: "Blocked" } } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/bad_arguments: set.status/);
  });

  it("captures through the queue, and closes a session with its handoff's text", async () => {
    const { broker, call } = await session((op) => (op["op"] === "capture" ? { ok: { ref: "LAND-9", seq: 1, duplicate: false, dropped: [] } } : { ok: { ref: "x", seq: 2 } }));
    expect(JSON.parse((await call("board_capture", { project: "helix", title: "Slow", sentence: "The chart crawls." })).text)).toMatchObject({ ref: "LAND-9", queued: false });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "capture", title: "Slow", description: "The chart crawls.", capture_id: expect.any(String) } });
    // A bug in one call: what happened, where, the feature it was found in, and whether it blocks use (BOB-10 #1).
    await call("board_capture", { project: "helix", title: "Login fails", sentence: "Twice today.", type: "bug", bug_where: "production", found_in: "LAND-1", blocks_use: true });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "capture", title: "Login fails", description: "Twice today.", type: "bug", bug_where: "production", found_in: "LAND-1", blocks_use: true } });
    expect((await call("board_capture", { project: "helix", title: "x", bug_where: "prod" })).text).toMatch(/bad_arguments/);

    const handoff = join(dir(), "handoff.md");
    writeFileSync(handoff, "# Handoff\nAll done.");
    const s = { feature: "LAND-1", kind: "build", label: "1" };
    await call("close_session", { project: "helix", session: s, need: "none", summary: "Built", handoff });
    expect(broker.ops.at(-1)).toMatchObject({ op: { op: "close_session", session: s, handoff: { path: handoff, text: "# Handoff\nAll done." } } });
    writeFileSync(handoff, "token: sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH");
    expect((await call("close_session", { project: "helix", session: s, need: "none", summary: "Built", handoff })).text).toMatch(/secret_detected/);
  });

  it("edits a question through board_ask edit, exactly one of ask, answer or edit; a refusal or an older broker comes back as an error saying why (BOB-119)", async () => {
    const old = "Invalid discriminator value. Expected 'projects' | 'list' | 'ask' | 'record_answer'";
    let reply: { ok: unknown } | { code: string; message: string } = { ok: { ref: "A-24", seq: 9 } };
    const { broker, call } = await session(() => reply);
    const edit = { ref: "A-24", set: { holds: ["LAND-49"], holds_sessions: [{ feature: "LAND-49", kind: "build", label: "3" }] }, reason: "holds were left out" };
    expect(await call("board_ask", { project: "helix", edit })).toEqual({ isError: false, text: JSON.stringify({ ref: "A-24", seq: 9 }, null, 2) });
    expect(broker.ops.at(-1)).toMatchObject({ t: "board_op", as: "Luigi", op: { op: "edit_question", project: "helix", ...edit } });
    const sent = broker.ops.length;
    // The mode: exactly one; none or two is the caller's mistake, and nothing is sent.
    for (const args of [{}, { ask: { text: "x" }, edit }, { answer: { ref: "Q-1", words: "Yes" }, edit }]) {
      expect(await call("board_ask", { project: "helix", ...args })).toEqual({ isError: true, text: "error: bad_arguments: pass exactly one of ask, answer or edit" });
    }
    expect((await call("board_ask", { project: "helix", edit: { ref: "A-24", set: { kind: "question" } } })).text).toMatch(/bad_arguments: set/);
    expect(broker.ops).toHaveLength(sent);
    reply = { code: "conflict", message: "not_open: A-24 is done; an answered or closed question isn't edited: ask a new one that names it" };
    expect(await call("board_ask", { project: "helix", edit })).toEqual({ isError: true, text: `conflict: ${reply.message}` });
    reply = { code: "forbidden", message: "Luigi may not edit A-24 in helix; its asker, Bob@mbp-1, or an admin may" };
    expect(await call("board_ask", { project: "helix", edit })).toEqual({ isError: true, text: `forbidden: ${reply.message}` });
    // A broker from before edit_question doesn't know the op: it says so, and nothing else is tried.
    reply = { code: "invalid", message: old };
    const before = broker.ops.length;
    expect(await call("board_ask", { project: "helix", edit })).toEqual({
      isError: true,
      text: "unsupported: this broker can't edit yet: it is older than edit_question (BOB-119); ask a new question that names the old one",
    });
    expect(broker.ops).toHaveLength(before + 1);
    // Its other refusals pass through as they are.
    reply = { code: "invalid", message: "No question A-99 in helix" };
    expect((await call("board_ask", { project: "helix", edit: { ...edit, ref: "A-99" } })).text).toBe("invalid: No question A-99 in helix");
    expect(BOARD_TOOLS.find((t) => t.name === "board_ask")!.description).toMatch(/edit \{ref, set: \{text\?, context\?, options\?, holds\?, holds_sessions\?, holds_releases\?, urgent\?, needed_before\?\}, reason\?\}/);
  });

  it("flushes captures made while the broker was away once it is back", async () => {
    const captureDir = dir();
    let up = false;
    const { broker, call } = await session((op) => (up ? { ok: { ref: "LAND-3", seq: 1, duplicate: false, dropped: [] } } : { code: "unavailable", message: `board down (${String(op["op"])})` }), captureDir);
    expect(JSON.parse((await call("board_capture", { project: "helix", title: "Later" })).text)).toMatchObject({ queued: true });
    expect(queued(captureDir)).toHaveLength(1);
    up = true;
    // A reconnect flushes: here, a fresh session of the same name over the same folder.
    await session(() => ({ ok: { ref: "LAND-3", seq: 1, duplicate: false, dropped: [] } }), captureDir);
    await until(() => queued(captureDir).length === 0);
    expect(existsSync(join(captureDir, "refused"))).toBe(false);
    expect(broker.ops.filter((o) => (o["op"] as { op: string }).op === "capture")).toHaveLength(1);
  });
});

it("keeps a capture the broker calls a bad frame queued: that broker is older than board_op", async () => {
  const d = dir();
  const send: CaptureSend = async () => {
    throw new BrokerError("bad_frame", "Unknown frame type: board_op");
  };
  expect(await new CaptureQueue(send, { dir: d, answerMs: 50 }).capture("Luigi", { project: "helix", title: "x" })).toMatchObject({ queued: true });
  expect(queued(d)).toHaveLength(1);
  expect(existsSync(join(d, "refused"))).toBe(false);
});

it("gives a close's handoff what the rest of the frame leaves it", () => {
  const ref = (n: number) => `LAND-${100000 + n}`;
  const op = {
    op: "close_session",
    project: "helix",
    session: { feature: "LAND-1", kind: "build", label: "1" },
    need: "none",
    moves: Array.from({ length: 100 }, (_, i) => ({ task: ref(i), status: "In Review" })),
    blockers: Array.from({ length: 50 }, (_, i) => ref(i)),
    majors: Array.from({ length: 50 }, (_, i) => ref(i)),
    sent_back: Array.from({ length: 50 }, (_, i) => ref(i)),
    summary: "é".repeat(300),
    handoff: { path: `/${"p".repeat(499)}`, text: "" },
  };
  const text = fitHandoff("ü".repeat(60_000), handoffBudget(op));
  const frame = JSON.stringify({ t: "board_op", rid: "0000000000", as: "x".repeat(32), op: { ...op, handoff: { ...op.handoff, text } } });
  expect(Buffer.byteLength(frame)).toBeLessThanOrEqual(64 * 1024 - 1024);
});

it("cuts a handoff that won't fit a frame at its end, and says so", () => {
  const big = "x".repeat(70_000);
  const cut = fitHandoff(big);
  expect(Buffer.byteLength(JSON.stringify(cut))).toBeLessThanOrEqual(56 * 1024);
  expect(cut).toMatch(/cut here/);
  expect(fitHandoff("short")).toBe("short");
});
