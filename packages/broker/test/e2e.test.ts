import { BrokerConnection, type ConnectionOptions, type PushFrame } from "@bobnet/client/connection";
import { Inbox } from "@bobnet/client/inbox";
import type { Logger } from "@bobnet/client/log";
import type { PeerInfo, ServerFrame, ToolsAskResult } from "@bobnet/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { Client, laptopToken, ORIGIN, ownerToken, upgrade } from "./helpers.ts";

// The real client against the real broker: BOB-2's board_op tests build on this harness.

const quiet: Logger = { debug() {}, info() {}, warn() {}, error() {} };
type Deliver = Extract<ServerFrame, { t: "deliver" }>;

/**
 * Stands in for Cloudflare Access at the edge: takes the client's service-token
 * headers and opens the Worker's socket with that laptop's Access JWT.
 */
function accessEdge(jwts: Record<string, string>): NonNullable<ConnectionOptions["WebSocketImpl"]> {
  class EdgeSocket {
    private ws: WebSocket | null = null;
    private readonly listeners: Array<[string, EventListener]> = [];

    constructor(_url: string, init: { headers: Record<string, string> }) {
      const jwt = jwts[init.headers["CF-Access-Client-Id"] ?? ""] ?? null;
      void upgrade(jwt).then((res) => {
        if (!res.webSocket) throw new Error(`upgrade failed: ${res.status}`);
        for (const [type, listener] of this.listeners) res.webSocket.addEventListener(type, listener);
        res.webSocket.accept();
        this.ws = res.webSocket;
      });
    }

    addEventListener(type: string, listener: EventListener): void {
      this.listeners.push([type, listener]);
      this.ws?.addEventListener(type, listener);
    }

    /** CONNECTING until the Worker's socket is accepted: the client sends only on an open socket (BOB-352). */
    get readyState(): number {
      return this.ws?.readyState ?? 0;
    }

    send(data: string): void {
      this.ws!.send(data);
    }

    close(code?: number, reason?: string): void {
      this.ws?.close(code, reason);
    }
  }
  return EdgeSocket as unknown as NonNullable<ConnectionOptions["WebSocketImpl"]>;
}

const stops: Array<() => void> = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

async function connect(laptop: 1 | 2, pushes: PushFrame[] = []): Promise<BrokerConnection> {
  const c = new BrokerConnection({
    url: "wss://bobnet.test/v1/ws",
    credentials: { clientId: `id-${laptop}.access`, clientSecret: "s3cret" },
    log: quiet,
    onPush: (f) => pushes.push(f),
    WebSocketImpl: accessEdge({ [`id-${laptop}.access`]: await laptopToken(laptop) }),
  });
  c.start();
  stops.push(() => c.stop());
  return c;
}

const until = async (cond: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("condition not met");
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe("client to broker", () => {
  it("registers, sends and receives across laptops, and acks what it got", async () => {
    const billPushes: PushFrame[] = [];
    const bob = await connect(1);
    const bill = await connect(2, billPushes);
    await expect(bob.register({ name: "Bob", team: "land" })).resolves.toEqual({ address: "Bob@mbp-1", queued: 0 });
    await expect(bill.register({ name: "Bill", team: "land" })).resolves.toEqual({ address: "Bill@mbp-2", queued: 0 });
    expect(bob.currentLaptop).toBe("mbp-1");

    const sent = await bob.request<{ id: string; delivered_to: string[] }>({ t: "send", as: "Bob", to: ["Bill@mbp-2"], body: "LAND-41.18 is yours" });
    expect(sent.delivered_to).toEqual(["Bill@mbp-2"]);
    await until(() => billPushes.some((f) => f.t === "deliver"));
    const got = billPushes.find((f): f is Deliver => f.t === "deliver")!;
    expect(got).toMatchObject({ to: "Bill@mbp-2", wake: true, msg: { id: sent.id, from: "Bob@mbp-1", body: "LAND-41.18 is yours" } });

    bill.sendRaw({ t: "ack", as: "Bill", ids: [sent.id] });
    bill.stop();
    const again = await connect(2);
    await expect(again.register({ name: "Bill", team: "land" })).resolves.toMatchObject({ queued: 0 });
  });

  it("tells the broker which client it is", async () => {
    const bob = await connect(1);
    await bob.register({ name: "Bob" });
    const { peers } = await bob.request<{ peers: PeerInfo[] }>({ t: "peers" });
    expect(peers[0]!.client).toMatchObject({ package: "@bobnet/client", protocol: 1 });
  });

  it("says the broker is older than this client for a frame it doesn't know", async () => {
    const bob = await connect(1);
    await bob.register({ name: "Bob" });
    await expect(bob.request({ t: "board_close", as: "Bob" } as never)).rejects.toMatchObject({
      code: "unsupported",
      message: "the broker doesn't know board_close; it is older than this client",
    });
  });

  it("test 18: poe's client as it is today gets a spoken request that waited, and its reply reaches the tools name (ADR 0023 §9; BOB-451 AC 4)", async () => {
    const guppy = await Client.open(await laptopToken(1));
    await guppy.request({ t: "register", name: "guppy-tools", tools_for: "Guppy" });
    await expect(guppy.request<ToolsAskResult>({ t: "tools_ask", as: "guppy-tools", id: "r-1", words: "Hold the release." })).resolves.toMatchObject({ outcome: "sent", poe_connected: false });

    const poePushes: PushFrame[] = [];
    const poe = await connect(1, poePushes);
    await expect(poe.register({ name: "poe", team: "ops" })).resolves.toMatchObject({ queued: 1 });
    await until(() => poePushes.some((f) => f.t === "deliver"));
    // What the client's MCP server does with it: the event the model reads, then send_message with its message_id.
    const inbox = new Inbox();
    inbox.setSelf("poe@mbp-1", "ops");
    const { event, ack } = inbox.receive(poePushes.find((f) => f.t === "deliver")!);
    expect(event!.meta).toMatchObject({ from: "guppy-tools@mbp-1", message_id: "m_ask_r-1" });
    expect(event!.content).toContain("> Hold the release.");
    poe.sendRaw({ t: "ack", as: "poe", ids: ack });
    const sent = await poe.request<{ id: string }>({ t: "send", as: "poe", to: [event!.meta["from"]!], body: "It is held.", in_reply_to: event!.meta["message_id"]! });
    await expect(guppy.next((f): f is Deliver => f.t === "deliver")).resolves.toMatchObject({ msg: { id: sent.id, in_reply_to: "m_ask_r-1", body: "It is held." } });
  });

  it("makes board operations as its peer, refused with the board's reason", async () => {
    const owner = await Client.open(await ownerToken(), { origin: ORIGIN });
    await owner.request({ t: "board_op", op: { op: "create_project", key: "bobnet", name: "BobNet", prefix: "BOB" } });
    await owner.request({ t: "board_op", op: { op: "grant", project: "bobnet", agent: "Peach", role: "PO", read: true, items: "all", fields: ["create"] } });

    const peach = await connect(1);
    await peach.register({ name: "Peach" });
    const created = await peach.request<{ ref: string }>({ t: "board_op", as: "Peach", op: { op: "create", project: "bobnet", kind: "backlog", type: "chore", title: "Tidy the board" } });
    expect(created.ref).toBe("BOB-1");
    await expect(owner.next((f) => f.t === "board_changed" && f.refs.includes("BOB-1"))).resolves.toMatchObject({ project: "bobnet", seq: 3 });
    await expect(peach.request({ t: "board_op", as: "Peach", op: { op: "update", project: "bobnet", ref: "BOB-1", set: { status: "Done" } } })).rejects.toMatchObject({
      code: "forbidden",
      message: "Peach may not change status on BOB-1 in bobnet; only the owner may",
    });
  });
});
