import type { Dashboard, PeerInfo, ServerFrame } from "@bobnet/protocol";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { migrate } from "../src/schema.ts";
import { agent, Client, errorCode, laptopToken, ORIGIN, ownerToken } from "./helpers.ts";

// A name that only runs BobNet's tools for an agent (ADR 0023 §2; BOB-441). The numbers are the tests of its §7.

type Deliver = Extract<ServerFrame, { t: "deliver" }>;
const isDeliver = (f: ServerFrame): f is Deliver => f.t === "deliver";
const isPresence = (f: ServerFrame) => f.t === "presence";
const TOOLS = "guppy-tools@mbp-1";
const PURPOSE = "BobNet's tools for Guppy; takes only poe's replies";

const owner = async () => Client.open(await ownerToken(), { origin: ORIGIN });

async function tools(): Promise<Client> {
  const c = await Client.open(await laptopToken(1));
  await c.request({ t: "register", name: "guppy-tools", tools_for: "Guppy", purpose: "the client's own words" });
  return c;
}

async function refusal(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await p;
  } catch (e) {
    return { code: (e as { code: string }).code, message: (e as Error).message };
  }
  throw new Error("expected a refusal");
}

describe("what is taken from a tools name (ADR 0023 §7 test 2)", () => {
  it("test 2: send, broadcast, update, status and deregister are refused, whatever its rule says (BOB-441 AC 1)", async () => {
    const o = await owner();
    await o.request({ t: "board_op", op: { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" } });
    await o.request({ t: "board_op", op: { op: "grant", project: "helix", agent: "guppy-tools", role: "lead", read: true, items: "all", fields: ["status", "content", "criteria"], sessions: true, questions: true, admin: true } });
    const bob = await agent(1, "Bob");
    const g = await tools();
    const frames: Parameters<Client["request"]>[0][] = [
      { t: "send", as: "guppy-tools", to: ["Bob"], body: "hi" },
      { t: "broadcast", as: "guppy-tools", scope: "all", body: "hi" },
      { t: "update", as: "guppy-tools", text: "hi" },
      { t: "status", as: "guppy-tools", status: "busy" },
      { t: "deregister", as: "guppy-tools" },
      // The spelling of the name is no way around it.
      { t: "send", as: "GUPPY-tools", to: ["Bob"], body: "hi" },
    ];
    for (const frame of frames) {
      expect(await refusal(g.request(frame)), frame.t).toEqual({ code: "forbidden", message: `${TOOLS} only runs BobNet's tools for Guppy: ${frame.t} isn't taken from it, whatever its rule says` });
    }
    expect(await bob.never(isDeliver)).toBe(true);
    const { peers } = await bob.request<{ peers: PeerInfo[] }>({ t: "peers" });
    expect(peers.find((p) => p.address === TOOLS)).toMatchObject({ online: true, status: null });
    expect((await o.request<Dashboard>({ t: "dashboard" })).updates).toEqual([]);
  });

  it("test 2: of the board's operations only the reads, answer_by_voice and take_back_by_voice are taken, also when its rule would allow the others (BOB-442 AC 2)", async () => {
    const o = await owner();
    await o.request({ t: "board_op", op: { op: "create_project", key: "helix", name: "Helix", prefix: "LAND" } });
    await o.request({ t: "board_op", op: { op: "grant", project: "helix", agent: "guppy-tools", role: "lead", read: true, items: "all", fields: ["status", "content", "criteria"], sessions: true, questions: true, admin: true, answers: true } });
    const g = await tools();
    await expect(g.request({ t: "board_op", as: "guppy-tools", op: { op: "waits" } })).resolves.toBeDefined();
    await expect(g.request({ t: "board_op", as: "guppy-tools", op: { op: "list", project: "helix", of: "backlog" } })).resolves.toBeDefined();
    await expect(g.request({ t: "board_op", as: "guppy-tools", op: { op: "answer_by_voice", project: "helix", ref: "Q-1", words: "Yes", version: 1 } })).resolves.toMatchObject({ outcome: "unknown_ref" });
    await expect(g.request({ t: "board_op", as: "guppy-tools", key: "k", op: { op: "take_back_by_voice", project: "helix", ref: "Q-1", takes_back: "x", words: "No" } })).resolves.toMatchObject({ outcome: "unknown_ref" });

    const item = { project: "helix", ref: "LAND-1" };
    const writes = [
      { op: "capture", project: "helix", capture_id: crypto.randomUUID(), title: "x" },
      { op: "ask", project: "helix", text: "x?" },
      { op: "edit_question", project: "helix", ref: "Q-1", set: { text: "y?" } },
      { op: "withdraw", project: "helix", ref: "Q-1", reason: "moot" },
      { op: "keep", ...item, reason: "current" },
      { op: "record_answer", project: "helix", ref: "Q-1", words: "yes" },
      { op: "create", project: "helix", kind: "feature", type: "increment", title: "x" },
      { op: "update", ...item, set: { title: "y" } },
      { op: "criteria", ...item, change: { action: "uncheck", n: 1, reason: "no" } },
      { op: "grant", project: "helix", agent: "guppy", role: "x", read: true, items: "none", fields: [] },
      { op: "undo", project: "helix", seq: 1 },
    ] as const;
    for (const op of writes) {
      expect(await refusal(g.request({ t: "board_op", as: "guppy-tools", op: op as never })), op.op).toMatchObject({ code: "forbidden", message: expect.stringContaining(`the board operation ${op.op} isn't taken from it`) });
    }
    // Nothing of it reached the board: the project is as it was after its rule.
    await expect(o.request({ t: "board_op", op: { op: "list", project: "helix", of: "features" } })).resolves.toMatchObject({ items: [] });
  });

  it("a name without tools_for isn't touched by the check, nor is one another connection hosts", async () => {
    const g = await tools();
    await g.request({ t: "register", name: "guppy" });
    await agent(1, "Bob");
    await expect(g.request({ t: "send", as: "guppy", to: ["Bob"], body: "hi" })).resolves.toMatchObject({ delivered_to: ["Bob@mbp-1"] });
    const other = await agent(1, "Riker");
    expect(await errorCode(other.request({ t: "send", as: "guppy-tools", to: ["Bob"], body: "hi" }))).toBe("not_hosted");
  });

  it("a supervisor can't be a tools name", async () => {
    const c = await Client.open(await laptopToken(1));
    expect(await errorCode(c.request({ t: "register", name: "guppy-tools", tools_for: "Guppy", supervisor: true }))).toBe("bad_frame");
  });
});

describe("a tools name is out of messages, broadcasts and presence (ADR 0023 §7 test 8; BOB-441 AC 2)", () => {
  it("test 8: a message to it is refused with unknown_peer, all or nothing, and says that it takes none", async () => {
    const g = await tools();
    const bob = await agent(1, "Bob");
    const bill = await agent(2, "Bill");
    const refused = { code: "unknown_peer", message: `${TOOLS} runs BobNet's tools for Guppy and takes no messages` };
    expect(await refusal(bill.request({ t: "send", as: "Bill", to: [TOOLS], body: "hi" }))).toEqual(refused);
    expect(await refusal(bill.request({ t: "send", as: "Bill", to: ["Bob@mbp-1", TOOLS], body: "hi" }))).toEqual(refused);
    expect(await g.never(isDeliver)).toBe(true);
    expect(await bob.never(isDeliver)).toBe(true);
    // Offline it takes none either.
    g.close();
    expect(await refusal(bob.request({ t: "send", as: "Bob", to: ["guppy-tools"], body: "hi" }))).toEqual(refused);
  });

  it("test 8: a broadcast neither counts nor reaches it, to all or to its team", async () => {
    const g = await Client.open(await laptopToken(1));
    await g.request({ t: "register", name: "guppy-tools", tools_for: "Guppy", team: "land" });
    const bob = await agent(1, "Bob", "land");
    await agent(2, "Bill", "land");
    await expect(bob.request({ t: "broadcast", as: "Bob", scope: "all", body: "hi" })).resolves.toMatchObject({ recipients: 1 });
    await expect(bob.request({ t: "broadcast", as: "Bob", scope: "team", body: "hi" })).resolves.toMatchObject({ recipients: 1 });
    expect(await g.never(isDeliver)).toBe(true);
    await expect(g.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" })).resolves.toMatchObject({ queued: 0 });
  });

  it("test 8: no agent hears it come or go, nor it of them; the owner hears it", async () => {
    const o = await owner();
    const bob = await agent(1, "Bob");
    await o.next(isPresence);
    const g = await tools();
    await expect(o.next(isPresence)).resolves.toMatchObject({ event: "joined", peer: { address: TOOLS, tools_for: "Guppy" } });
    const bill = await agent(2, "Bill");
    await bob.next((f) => f.t === "presence" && f.peer.name === "Bill");
    expect(await g.never(isPresence)).toBe(true);
    g.close();
    await o.next((f) => f.t === "presence" && f.event === "left" && f.peer.address === TOOLS);
    expect(await bob.never(isPresence)).toBe(true);
    expect(await bill.never(isPresence)).toBe(true);
  });

  it("what waited for the name from before it was a tools name isn't delivered to it", async () => {
    const plain = await agent(1, "other-tools");
    plain.close();
    const bob = await agent(1, "Bob");
    await bob.request({ t: "send", as: "Bob", to: ["other-tools"], body: "hi" });
    const g = await Client.open(await laptopToken(1));
    await expect(g.request({ t: "register", name: "other-tools", tools_for: "Guppy" })).resolves.toMatchObject({ queued: 0 });
    expect(await g.never(isDeliver)).toBe(true);
  });
});

describe("how a tools name shows (BOB-441 AC 3)", () => {
  it("the reply to register and the peers list carry tools_for and the broker's purpose; other names have neither", async () => {
    const g = await Client.open(await laptopToken(1));
    await expect(g.request({ t: "register", name: "guppy-tools", tools_for: "Guppy", purpose: "the client's own words" })).resolves.toEqual({ address: TOOLS, queued: 0, tools_for: "Guppy", purpose: PURPOSE });
    // An older client registers as before, and its reply has nothing new.
    const bob = await Client.open(await laptopToken(2));
    await expect(bob.request({ t: "register", name: "Bob", purpose: "builds" })).resolves.toEqual({ address: "Bob@mbp-2", queued: 0 });
    const { peers } = await bob.request<{ peers: PeerInfo[] }>({ t: "peers" });
    expect(peers.find((p) => p.address === TOOLS)).toMatchObject({ tools_for: "Guppy", purpose: PURPOSE, online: true });
    const plain = peers.find((p) => p.name === "Bob")!;
    expect(plain.purpose).toBe("builds");
    expect(plain).not.toHaveProperty("tools_for");
    const d = await (await owner()).request<Dashboard>({ t: "dashboard" });
    expect(d.peers.find((p) => p.address === TOOLS)).toMatchObject({ tools_for: "Guppy", purpose: PURPOSE });
  });

  it("a name that TOOLS_ASK has is refused without tools_for, on its own connection too, and stays a tools name (BOB-365 review 1)", async () => {
    const message = `${TOOLS} is kept for a program that only runs BobNet's tools (the broker's TOOLS_ASK setting), so it can't be registered as an ordinary name: register it with tools_for, or take another name`;
    const fresh = await Client.open(await laptopToken(1));
    expect(await refusal(fresh.request({ t: "register", name: "guppy-tools" }))).toEqual({ code: "forbidden", message });
    const g = await tools();
    expect(await refusal(g.request({ t: "register", name: "guppy-tools" }))).toEqual({ code: "forbidden", message });
    expect(await refusal(g.request({ t: "register", name: "Guppy-Tools" }))).toMatchObject({ code: "forbidden" });
    await agent(1, "Bob");
    expect(await refusal(g.request({ t: "send", as: "guppy-tools", to: ["Bob"], body: "hi" }))).toMatchObject({ code: "forbidden" });
    const { peers } = await g.request<{ peers: PeerInfo[] }>({ t: "peers" });
    expect(peers.find((p) => p.address === TOOLS)).toMatchObject({ tools_for: "Guppy", online: true });
  });

  it("another tools name registered again without tools_for is an ordinary one, as is the setting's name on another laptop", async () => {
    const t = await Client.open(await laptopToken(1));
    await t.request({ t: "register", name: "other-tools", tools_for: "Guppy" });
    t.close();
    const g = await agent(1, "other-tools");
    await agent(1, "Bob");
    await expect(g.request({ t: "send", as: "other-tools", to: ["Bob"], body: "hi" })).resolves.toMatchObject({ delivered_to: ["Bob@mbp-1"] });
    const { peers } = await g.request<{ peers: PeerInfo[] }>({ t: "peers" });
    expect(peers.find((p) => p.name === "other-tools")).not.toHaveProperty("tools_for");
    await agent(2, "guppy-tools");
  });
});

describe("migration 9: peers.tools_for", () => {
  it("keeps the peers it finds, as ordinary names", async () => {
    await agent(1, "Bob");
    await runInDurableObject(env.BROKER.getByName("network"), (_, state) => {
      const sql = state.storage.sql;
      // The table as migration 8 left it, then migration 9 over it.
      sql.exec("ALTER TABLE peers DROP COLUMN tools_for");
      sql.exec("UPDATE meta SET value = '8' WHERE key = 'schema_version'");
      migrate(sql);
      expect(sql.exec("SELECT name, tools_for FROM peers").toArray()).toEqual([{ name: "Bob", tools_for: null }]);
      expect(sql.exec("SELECT value FROM meta WHERE key = 'schema_version'").one()).toEqual({ value: "9" });
    });
  });
});
