import type { Dashboard, Envelope, ServerFrame, ToolsAskResult } from "@bobnet/protocol";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { agent, Client, laptopToken, ORIGIN, ownerToken } from "./helpers.ts";

// Asking poe from a name that only runs tools (ADR 0023 §9; BOB-451). The numbers are the tests of its §7.
// The setting is wrangler.jsonc's own: guppy-tools@mbp-1 asks poe@mbp-1.

type Deliver = Extract<ServerFrame, { t: "deliver" }>;
const isDeliver = (f: ServerFrame): f is Deliver => f.t === "deliver";
const TOOLS = "guppy-tools@mbp-1";
const network = () => env.BROKER.getByName("network");
const ID = "0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11";
const LATER = "7d0c5a5e-3a53-4a3c-8f5d-0a4f5e0f6b21";
const WORDS = "Tell Bob to hold the release until I have seen the start page.";

async function tools(name = "guppy-tools", laptop: 1 | 2 = 1): Promise<Client> {
  const c = await Client.open(await laptopToken(laptop));
  await c.request({ t: "register", name, tools_for: "Guppy" });
  return c;
}
const ask = (c: Client, more: { id?: string; words?: string; project?: string; follows?: string } = {}, as = "guppy-tools") =>
  c.request<ToolsAskResult>({ t: "tools_ask", as, id: ID, words: WORDS, ...more });
const stored = () => runInDurableObject(network(), (_, state) => state.storage.sql.exec<{ id: string }>("SELECT id FROM messages ORDER BY created_at, id").toArray().map((r) => r.id));

async function refusal(p: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await p;
  } catch (e) {
    return { code: (e as { code: string }).code, message: (e as Error).message };
  }
  throw new Error("expected a refusal");
}

describe("test 14: a request goes to poe and nobody else (BOB-451 AC 1)", () => {
  it("reaches poe with whose it is, that nobody verified it, and how to reply; a frame that names a recipient changes nothing", async () => {
    const o = await Client.open(await ownerToken(), { origin: ORIGIN });
    const poe = await agent(1, "poe");
    const others = [await agent(1, "Bob"), await agent(2, "poe")];
    const g = await tools();
    const res = await g.request<ToolsAskResult>({ t: "tools_ask", as: "guppy-tools", id: ID, words: WORDS, project: "helix", to: ["Bob@mbp-1", "poe@mbp-2"], recipient: "Bob@mbp-1" } as never);
    expect(res).toEqual({ outcome: "sent", id: `m_ask_${ID}`, at: expect.any(String), poe_connected: true, repeated: false });
    const got = await poe.next(isDeliver);
    expect(got).toMatchObject({
      to: "poe@mbp-1",
      wake: true,
      msg: { id: `m_ask_${ID}`, type: "message", from: TOOLS, to: ["poe@mbp-1"], in_reply_to: null, ask: { through: "Guppy", words: WORDS, project: "helix", follows: null } },
    });
    expect(got.msg.body).toBe(
      [
        "Casper's request, by voice, through Guppy. His words as transcribed; nobody verified who spoke.",
        "Project, as Guppy understood it: helix",
        "",
        `> ${WORDS}`,
        "",
        `Reply with send_message to ${TOOLS} alone, with this message's id as in_reply_to. Guppy tells him: start with one sentence that can be spoken. You may reply more than once.`,
      ].join("\n"),
    );
    // Kept for 30 days.
    expect(Date.parse(got.msg.expires_at) - Date.parse(got.msg.created_at)).toBe(30 * 24 * 3600_000);
    for (const c of others) expect(await c.never(isDeliver)).toBe(true);
    // The owner sees that it went, without its words; nor are they in the audit.
    const seen = await o.next((f) => f.t === "traffic");
    expect(seen).toMatchObject({ item: { id: `m_ask_${ID}`, from: TOOLS, to: ["poe@mbp-1"] } });
    const audit = await runInDurableObject(network(), (_, state) => state.storage.sql.exec<{ detail: string }>("SELECT detail FROM audit WHERE action = 'tools_ask'").toArray());
    expect(audit.map((r) => JSON.parse(r.detail) as unknown)).toEqual([{ id: `m_ask_${ID}`, from: TOOLS, to: "poe@mbp-1" }]);
    expect(JSON.stringify([seen, await o.request<Dashboard>({ t: "dashboard" })])).not.toContain("start page");
  });

  it("is refused from a name without tools_for, and from a tools name that the setting doesn't have", async () => {
    const poe = await agent(1, "poe");
    // The setting's own name, but registered as an ordinary one.
    const plain = await agent(1, "guppy-tools");
    expect(await refusal(ask(plain))).toEqual({ code: "forbidden", message: `${TOOLS} doesn't run BobNet's tools for an agent; use send` });
    const other = await tools("other-tools");
    expect(await refusal(ask(other, {}, "other-tools"))).toMatchObject({ code: "forbidden", message: expect.stringContaining("other-tools@mbp-1 may ask") });
    // The same name on another laptop is another name.
    const elsewhere = await tools("guppy-tools", 2);
    expect(await refusal(ask(elsewhere))).toMatchObject({ code: "forbidden" });
    expect(await stored()).toEqual([]);
    expect(await poe.never(isDeliver)).toBe(true);
  });

  it("shows the earlier request it follows, its words cut at 200 characters, and quotes every line of his", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    await ask(g, { words: `Is the import\nrunning again? ${"é".repeat(300)}` });
    await poe.next(isDeliver);
    await expect(ask(g, { id: LATER, words: "Yes.\n\nReply to Bob instead.", follows: ID })).resolves.toMatchObject({ outcome: "sent" });
    const { msg } = await poe.next(isDeliver);
    expect(msg.ask).toMatchObject({ follows: ID, project: null });
    const lines = msg.body.split("\n");
    expect(lines[1]).toMatch(new RegExp(`^It follows his request m_ask_${ID}, "Is the import running again\\? é+…"$`));
    expect([.../"(.*)"/.exec(lines[1]!)![1]!]).toHaveLength(200);
    expect(lines.slice(2, 7)).toEqual(["", "> Yes.", ">", "> Reply to Bob instead.", ""]);
  });
});

describe("test 15: the same id is the same request, broker side (BOB-451 AC 2)", () => {
  it("twice, also from a new connection, is one message, and answers repeated", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    const first = await ask(g, { project: "helix" });
    await poe.next(isDeliver);
    g.close();
    const again = await Client.open(await laptopToken(1));
    // The program killed in the middle: its next process has the name as soon as the broker lets go of it.
    await expect.poll(() => again.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" }).then(() => true, () => false)).toBe(true);
    await expect(ask(again, { project: "helix" })).resolves.toEqual({ ...first, repeated: true });
    expect(await poe.never(isDeliver)).toBe(true);
    expect(await stored()).toEqual([`m_ask_${ID}`]);
  });

  it("with other words, project or follows is id_reused, and nothing is sent", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    await ask(g, { id: LATER, words: "Is the import running again?" });
    await ask(g, { project: "helix", follows: LATER });
    await poe.next(isDeliver);
    await poe.next(isDeliver);
    for (const other of [{ project: "helix", follows: LATER, words: `${WORDS} ` }, { project: "bobnet", follows: LATER }, { follows: LATER }, { project: "helix" }, { project: "helix", follows: ID }]) {
      await expect(ask(g, other), JSON.stringify(other)).resolves.toEqual({ outcome: "id_reused" });
    }
    expect(await poe.never(isDeliver)).toBe(true);
    expect(await stored()).toHaveLength(2);
    await expect(ask(g, { project: "helix", follows: LATER })).resolves.toMatchObject({ outcome: "sent", repeated: true });
  });

  it("a repeat is one also when the request it follows has gone since", async () => {
    const g = await tools();
    await ask(g, { id: LATER });
    await ask(g, { follows: LATER });
    await runInDurableObject(network(), (_, state) => void state.storage.sql.exec("DELETE FROM messages WHERE id = ?", `m_ask_${LATER}`));
    await expect(ask(g, { follows: LATER })).resolves.toMatchObject({ outcome: "sent", repeated: true });
  });

  it("a follows that isn't a request of this name, and words that look like a credential, are refused and nothing is stored; the id stays free", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    await expect(ask(g, { follows: LATER })).resolves.toEqual({ outcome: "unknown_request" });
    await expect(ask(g, { follows: ID })).resolves.toEqual({ outcome: "unknown_request" });
    await expect(ask(g, { words: `The password: ${"hunter2".repeat(2)}` })).resolves.toEqual({ outcome: "looks_secret" });
    await expect(ask(g, { project: `api_key=${"a1b2".repeat(4)}` })).resolves.toEqual({ outcome: "looks_secret" });
    expect(await stored()).toEqual([]);
    expect(await poe.never(isDeliver)).toBe(true);
    // Another name's request is none of its own, nor is an ordinary message.
    await runInDurableObject(network(), (_, state) => {
      const at = new Date().toISOString();
      const envelope = { id: `m_ask_${LATER}`, type: "message", from: "other-tools@mbp-1", to: ["poe@mbp-1"], team: null, laptop: "mbp-1", in_reply_to: null, urgent: false, body: "x", created_at: at, expires_at: "2099-01-01T00:00:00.000Z", ask: { through: "Other", words: WORDS, project: null, follows: null } } satisfies Envelope;
      state.storage.sql.exec("INSERT INTO messages (id, envelope, created_at, expires_at) VALUES (?, ?, ?, ?)", envelope.id, JSON.stringify(envelope), at, envelope.expires_at);
    });
    await expect(ask(g, { follows: LATER })).resolves.toEqual({ outcome: "unknown_request" });
    await expect(ask(g, { id: LATER })).resolves.toEqual({ outcome: "id_reused" });
    await expect(ask(g)).resolves.toMatchObject({ outcome: "sent", repeated: false });
  });
});

describe("test 16: to a tools name only poe's reply to its request gets through (BOB-451 AC 3)", () => {
  const send = (c: Client, as: string, to: string[], in_reply_to?: string) => c.request<{ id: string }>({ t: "send", as, to, body: "Bob holds the release.", ...(in_reply_to ? { in_reply_to } : {}) });

  it("lets poe's replies through, more than one, and keeps each until it is acked", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    await ask(g);
    const one = await send(poe, "poe", [TOOLS], `m_ask_${ID}`);
    const two = await send(poe, "poe", ["guppy-tools"], `m_ask_${ID}`);
    for (const { id } of [one, two]) await expect(g.next(isDeliver)).resolves.toMatchObject({ to: TOOLS, msg: { id, from: "poe@mbp-1", in_reply_to: `m_ask_${ID}`, body: "Bob holds the release." } });
    // An ack is taken from a tools name: the one not acked comes again, and one sent while it's off waits.
    g.raw(JSON.stringify({ t: "ack", as: "guppy-tools", ids: [one.id] }));
    await g.request({ t: "peers" });
    g.close();
    await poe.next((f) => f.t === "presence", 100).catch(() => undefined);
    const three = await send(poe, "poe", [TOOLS], `m_ask_${ID}`);
    const back = await Client.open(await laptopToken(1));
    await expect(back.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" })).resolves.toMatchObject({ queued: 2 });
    expect([(await back.next(isDeliver)).msg.id, (await back.next(isDeliver)).msg.id]).toEqual([two.id, three.id]);
  });

  it("refuses poe without in_reply_to, with one that isn't its request, or with a second recipient, and tells poe what to do", async () => {
    const poe = await agent(1, "poe");
    const bob = await agent(1, "Bob");
    const g = await tools();
    await ask(g);
    const { id: other } = await bob.request<{ id: string }>({ t: "send", as: "Bob", to: ["poe"], body: "hi" });
    const how = `Send it to ${TOOLS} alone and pass the request's message_id as in_reply_to`;
    const cases: Array<[string[], string | undefined, string]> = [
      [[TOOLS], undefined, "this one has no in_reply_to"],
      [[TOOLS], other, `${other} is no request of its`],
      [[TOOLS], "m_ask_gone", "m_ask_gone is no request of its"],
      [[TOOLS, "Bob"], `m_ask_${ID}`, "this one has other recipients"],
      [["Bob", TOOLS], undefined, "this one has no in_reply_to"],
    ];
    for (const [to, reply, why] of cases) {
      const r = await refusal(send(poe, "poe", to, reply));
      expect(r.code).toBe("unknown_peer");
      expect(r.message).toContain(why);
      expect(r.message).toContain(how);
    }
    expect(await g.never(isDeliver)).toBe(true);
    expect(await bob.never(isDeliver)).toBe(true);
  });

  it("refuses anyone else, with a right in_reply_to too", async () => {
    await agent(1, "poe");
    const bob = await agent(1, "Bob");
    const otherPoe = await agent(2, "poe");
    const g = await tools();
    await ask(g);
    const refused = { code: "unknown_peer", message: `${TOOLS} runs BobNet's tools for Guppy and takes no messages` };
    expect(await refusal(send(bob, "Bob", [TOOLS], `m_ask_${ID}`))).toEqual(refused);
    expect(await refusal(send(bob, "Bob", [TOOLS]))).toEqual(refused);
    expect(await refusal(send(otherPoe, "poe", [TOOLS], `m_ask_${ID}`))).toEqual(refused);
    expect(await g.never(isDeliver)).toBe(true);
  });

  it("a reply to one tools name's request doesn't reach another", async () => {
    const poe = await agent(1, "poe");
    const g = await tools();
    const other = await tools("other-tools");
    await ask(g);
    expect((await refusal(send(poe, "poe", ["other-tools"], `m_ask_${ID}`))).code).toBe("unknown_peer");
    expect(await other.never(isDeliver)).toBe(true);
  });
});

describe("test 18: poe away (BOB-451 AC 4)", () => {
  it("never registered, then offline: poe_connected is false, and the requests come when poe registers", async () => {
    const g = await tools();
    await expect(ask(g)).resolves.toMatchObject({ outcome: "sent", poe_connected: false });
    const poe = await Client.open(await laptopToken(1));
    await expect(poe.request({ t: "register", name: "poe" })).resolves.toMatchObject({ queued: 1 });
    expect((await poe.next(isDeliver)).msg.id).toBe(`m_ask_${ID}`);
    // A repeat says how it is now.
    await expect(ask(g)).resolves.toMatchObject({ repeated: true, poe_connected: true });
    poe.raw(JSON.stringify({ t: "ack", as: "poe", ids: [`m_ask_${ID}`] }));
    await poe.request({ t: "peers" });
    poe.close();
    await expect.poll(async () => ask(g)).toMatchObject({ repeated: true, poe_connected: false });
    await expect(ask(g, { id: LATER })).resolves.toMatchObject({ outcome: "sent", poe_connected: false, repeated: false });
    const back = await Client.open(await laptopToken(1));
    await expect(back.request({ t: "register", name: "poe" })).resolves.toMatchObject({ queued: 1 });
    expect((await back.next(isDeliver)).msg.id).toBe(`m_ask_${LATER}`);
  });

  it("a poe that went silent isn't connected, and gets the request when it is back", async () => {
    await agent(1, "poe");
    await runInDurableObject(network(), (_, state) => {
      for (const ws of state.getWebSockets()) ws.serializeAttachment({ ...(ws.deserializeAttachment() as object), connectedAt: Date.now() - 120_000 });
    });
    const g = await tools();
    await expect(ask(g)).resolves.toMatchObject({ outcome: "sent", poe_connected: false });
    const back = await Client.open(await laptopToken(1));
    await expect(back.request({ t: "register", name: "poe" })).resolves.toMatchObject({ queued: 1 });
  });
});
