import { PING, PONG, PROTOCOL_VERSION, type ServerFrame } from "@bobnet/protocol";
import { once } from "node:events";
import { type AddressInfo, createServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket as WsClient, WebSocketServer } from "ws";
import { BrokerConnection, type BrokerError, type PushFrame } from "../src/connection.ts";
import type { Logger } from "../src/log.ts";

const quiet: Logger = { debug() {}, info() {}, warn() {}, error() {} };

/** A minimal stand-in broker: answers register/peers, records frames, can drop sockets. */
function fakeBroker(opts: { refuseRegisters?: number } = {}) {
  let refusals = 0;
  /** While set, registrations get no answer: a broker too slow to restore them. */
  const state = { holdRegisters: false };
  const wss = new WebSocketServer({ port: 0 });
  const frames: Array<Record<string, unknown>> = [];
  const headers: Array<Record<string, string | string[] | undefined>> = [];
  const sockets = new Set<import("ws").WebSocket>();
  wss.on("connection", (ws, req) => {
    sockets.add(ws);
    headers.push(req.headers);
    const send = (f: ServerFrame) => ws.send(JSON.stringify(f));
    send({ t: "welcome", v: 1, identity: { kind: "laptop", laptop: "mbp-1" } });
    ws.on("message", (raw) => {
      const data = raw.toString();
      if (data === PING) return ws.send(PONG);
      const f = JSON.parse(data) as Record<string, unknown>;
      frames.push(f);
      if (f["t"] === "register" && state.holdRegisters) return;
      if (f["t"] === "register") {
        // The first registration always succeeds; refusals model a reconnect racing the old socket.
        const n = frames.filter((x) => x["t"] === "register").length;
        if (n > 1 && refusals < (opts.refuseRegisters ?? 0)) {
          refusals++;
          send({ t: "error", rid: f["rid"] as string, code: "name_in_use", message: "in use" });
        } else send({ t: "ok", rid: f["rid"] as string, result: { address: `${f["name"]}@mbp-1`, queued: 0 } });
      }
      if (f["t"] === "peers") send({ t: "ok", rid: f["rid"] as string, result: { peers: [] } });
      if (f["t"] === "send") send({ t: "error", rid: f["rid"] as string, code: "unknown_peer", message: "No such peer: X" });
      if (f["t"] === "board_op") send({ t: "error", rid: f["rid"] as string, code: "unsupported", message: "Unknown frame type: board_op" });
    });
    ws.on("close", () => sockets.delete(ws));
  });
  const url = `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
  return {
    url,
    frames,
    state,
    headers,
    pushAll: (f: ServerFrame) => sockets.forEach((s) => s.send(JSON.stringify(f))),
    dropAll: () => sockets.forEach((s) => s.terminate()),
    close: () => new Promise<void>((r) => wss.close(() => r())),
  };
}

const WsImpl = WsClient as unknown as NonNullable<ConstructorParameters<typeof BrokerConnection>[0]["WebSocketImpl"]>;
const until = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("condition not met");
    await new Promise((r) => setTimeout(r, 20));
  }
};

let cleanup: Array<() => unknown> = [];
afterEach(async () => {
  for (const c of cleanup.splice(0).reverse()) await c();
});

function connect(url: string, pushes: PushFrame[] = []) {
  const c = new BrokerConnection({
    url,
    credentials: { clientId: "id.access", clientSecret: "s3cret" },
    log: quiet,
    onPush: (f) => pushes.push(f),
    WebSocketImpl: WsImpl,
  });
  c.start();
  cleanup.push(() => c.stop());
  return c;
}

describe("BrokerConnection", () => {
  it("sends the Access service-token headers", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.request({ t: "peers" });
    expect(b.headers[0]).toMatchObject({ "cf-access-client-id": "id.access", "cf-access-client-secret": "s3cret" });
    expect(c.currentLaptop).toBe("mbp-1");
  });

  it("resolves ok results and rejects broker errors with their code", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await expect(c.register({ name: "Mario", team: "bobnet" })).resolves.toEqual({ address: "Mario@mbp-1", queued: 0 });
    await expect(c.request({ t: "send", as: "Mario", to: ["X"], body: "hi" })).rejects.toMatchObject({ code: "unknown_peer" });
  });

  it("says the broker is older than this client when it doesn't know a frame", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await expect(c.request({ t: "board_op" } as never)).rejects.toMatchObject({
      code: "unsupported",
      message: "the broker doesn't know board_op; it is older than this client",
    });
  });

  it("registers with this client's package, version and protocol", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Bill" });
    expect(b.frames.find((f) => f["t"] === "register")!["client"]).toEqual({ package: "@bobnet/client", version: expect.stringMatching(/^\d+\.\d+\.\d+/), protocol: PROTOCOL_VERSION });
  });

  it("hands deliveries and presence to onPush", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const pushes: PushFrame[] = [];
    const c = connect(b.url, pushes);
    await c.request({ t: "peers" });
    b.pushAll({ t: "presence", event: "left", peer: { address: "a@b", name: "a", laptop: "b", team: null, purpose: null, expertise: [], status: null, online: false, last_seen: "" } });
    await until(() => pushes.length === 1);
    expect(pushes[0]!.t).toBe("presence");
  });

  it("reconnects after a drop and registers again", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Mario", team: "bobnet" });
    b.dropAll();
    await until(() => b.frames.filter((f) => f["t"] === "register").length === 2, 5000);
    expect(b.frames.filter((f) => f["t"] === "register").at(-1)).toMatchObject({ name: "Mario", team: "bobnet" });
    await expect(c.request({ t: "peers" })).resolves.toEqual({ peers: [] });
  });

  it("does not re-register after deregistering", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Mario" });
    b.frames.length = 0;
    // The fake doesn't answer deregister; the client still forgets the identity once it's sent.
    void c.deregister("Mario").catch(() => {});
    await until(() => b.frames.some((f) => f["t"] === "deregister"));
    b.dropAll();
    await new Promise((r) => setTimeout(r, 1500));
    expect(b.frames.some((f) => f["t"] === "register")).toBe(false);
  });
});

describe("BrokerConnection restoring registrations", () => {
  it("sends the same instance id on every registration, across reconnects", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Bill" });
    b.dropAll();
    await until(() => b.frames.filter((f) => f["t"] === "register").length === 2, 5000);
    const [first, second] = b.frames.filter((f) => f["t"] === "register");
    expect(first!["instance"]).toEqual(expect.any(String));
    expect(second!["instance"]).toBe(first!["instance"]);
  });

  it("keeps retrying a registration the broker refused after a reconnect", async () => {
    const b = fakeBroker({ refuseRegisters: 2 });
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Bill" });
    b.dropAll();
    // Refused twice after the reconnect, then accepted on a background retry.
    await until(() => b.frames.filter((f) => f["t"] === "register").length === 4, 15_000);
  }, 20_000);
});

describe("BrokerConnection hosting several peers", () => {
  it("re-registers every hosted peer after a drop", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Bill", team: "land" });
    await c.register({ name: "Marvin", team: "land" });
    b.frames.length = 0;
    b.dropAll();
    await until(() => b.frames.filter((f) => f["t"] === "register").length === 2, 5000);
    expect(b.frames.map((f) => f["name"]).sort()).toEqual(["Bill", "Marvin"]);
  });
});

describe("BrokerConnection dropped while restoring registrations (BOB-352)", () => {
  it("stays unready until a socket's registrations are restored, and no request throws meanwhile", async () => {
    const b = fakeBroker();
    cleanup.push(b.close);
    const c = connect(b.url);
    await c.register({ name: "Bill", team: "land" });
    await c.register({ name: "Marvin", team: "land" });
    // The broker is too slow to answer the re-registers; the socket drops while they wait.
    b.state.holdRegisters = true;
    b.dropAll();
    await until(() => b.frames.filter((f) => f["t"] === "register").length >= 3, 5000);
    b.dropAll();
    // Before the next socket (backoff at least 500 ms): rc.68 said ready here, on no socket.
    await new Promise((r) => setTimeout(r, 150));
    expect(c.connected).toBe(false);
    b.state.holdRegisters = false;
    const peers = c.request({ t: "peers" });
    await expect(peers).resolves.toEqual({ peers: [] });
    expect(c.connected).toBe(true);
  }, 15_000);
});

/**
 * A network that a test can make go silent: what is sent into it, or an attempt made in it, gets no answer, no error
 * and no close event, also after `close()`. Sockets from then stay dead, as they do when the network comes back.
 */
function silentNetwork() {
  const net = { answers: true, welcomes: true, attempts: 0, frames: [] as Array<Record<string, unknown>> };
  class Socket {
    readyState = 0;
    private readonly alive = net.answers;
    private readonly listeners: Array<[string, (e: unknown) => void]> = [];
    constructor() {
      net.attempts++;
      queueMicrotask(() => {
        if (!this.alive) return;
        this.readyState = 1;
        if (net.welcomes) this.say({ t: "welcome", v: 1, identity: { kind: "laptop", laptop: "mbp-1" } });
      });
    }
    addEventListener(type: string, listener: (e: unknown) => void) {
      this.listeners.push([type, listener]);
    }
    private say(f: unknown) {
      const data = typeof f === "string" ? f : JSON.stringify(f);
      // Never within the send that it answers, as on a real socket.
      queueMicrotask(() => {
        for (const [type, listener] of this.listeners) if (type === "message") listener({ data });
      });
    }
    send(data: string) {
      if (!this.alive || !net.answers) return;
      if (data === PING) return this.say(PONG);
      const f = JSON.parse(data) as Record<string, unknown>;
      net.frames.push(f);
      this.say({ t: "ok", rid: f["rid"], result: f["t"] === "register" ? { address: `${f["name"]}@mbp-1`, queued: 0 } : { peers: [] } });
    }
    close() {
      this.readyState = 2;
    }
  }
  return { net, Impl: Socket as unknown as typeof WsImpl };
}

describe("BrokerConnection on a network gone silent (BOB-416, ADR 0023 §7 test 13)", () => {
  const joined = async () => {
    vi.useFakeTimers();
    cleanup.push(() => vi.useRealTimers());
    const { net, Impl } = silentNetwork();
    const c = new BrokerConnection({ url: "ws://x", credentials: { clientId: "id", clientSecret: "s" }, log: quiet, onPush() {}, WebSocketImpl: Impl });
    cleanup.push(() => c.stop());
    c.start();
    await c.register({ name: "guppy-tools" });
    return { net, c };
  };
  const registers = (net: { frames: Array<Record<string, unknown>> }) => net.frames.filter((f) => f["t"] === "register");

  it("counts a missing pong as the connection's end, without a close event", async () => {
    const { net, c } = await joined();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect([c.connected, net.attempts]).toEqual([true, 1]); // pongs keep it
    net.answers = false;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(c.connected).toBe(false);
    net.answers = true;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(c.connected).toBe(true);
    expect(registers(net)).toHaveLength(2);
    expect(registers(net)[1]!["instance"]).toBe(registers(net)[0]!["instance"]);
  });

  // Back at each second of a cycle: whatever ping, attempt or pause the return falls into.
  it.each([1, 31, 41, 50, 60, 75, 100, 130, 300, 317, 331, 900])("is back within 2 minutes when the network was silent for %i s", async (s) => {
    const { net, c } = await joined();
    net.answers = false;
    await vi.advanceTimersByTimeAsync(s * 1000);
    net.answers = true;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.connected).toBe(true);
    await expect(c.request({ t: "peers" })).resolves.toEqual({ peers: [] });
  });

  it("gives up an attempt that opens but is never welcomed, and a request made meanwhile fails", async () => {
    const { net, c } = await joined();
    net.answers = net.welcomes = false;
    const peers = c.request({ t: "peers" }).then(() => "answered", (e: BrokerError) => e.code);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await peers).toBe("timeout");
    net.answers = true; // sockets open again, but the broker says nothing
    const before = net.attempts;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(c.connected).toBe(false);
    expect(net.attempts).toBeGreaterThan(before + 3);
    net.welcomes = true;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.connected).toBe(true);
  });

  it("logs no error of an attempt that it ends itself by stopping", async () => {
    // A real socket to a server that accepts and says nothing: closing it before it is open is reported as an error.
    const server = createServer(() => {}).listen(0, "127.0.0.1");
    await once(server, "listening");
    cleanup.push(() => server.close());
    const said: string[] = [];
    const say = (msg: string) => void said.push(msg);
    const c = new BrokerConnection({ url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`, credentials: { clientId: "id", clientSecret: "s" }, log: { debug: say, info: say, warn: say, error: say }, onPush() {} });
    c.start();
    await new Promise((r) => setTimeout(r, 200));
    c.stop();
    await new Promise((r) => setTimeout(r, 200));
    expect(said).toEqual([]);
  });

  it("tries no more once it was stopped", async () => {
    const { net, c } = await joined();
    net.answers = false;
    await vi.advanceTimersByTimeAsync(45_000);
    c.stop();
    const { attempts } = net;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(net.attempts).toBe(attempts);
  });
});
