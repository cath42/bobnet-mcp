import { randomUUID } from "node:crypto";
import {
  BOARD_READS,
  type BoardCtx,
  type BoardOpInput,
  type BoardResults,
  type ClientFrame,
  type ClientInfo,
  type ErrorCode,
  PING,
  PONG,
  PROTOCOL_VERSION,
  type Results,
  type ServerFrame,
} from "@bobnet/protocol";
import ownPackage from "../package.json" with { type: "json" };
import type { Credentials, Identity } from "./config.ts";
import type { Logger } from "./log.ts";

const PING_EVERY_MS = 30_000;
const PONG_WITHIN_MS = 10_000;
/** An attempt to connect without a welcome by then is given up, and the next one follows (ADR 0023 §1). */
const WELCOME_WITHIN_MS = 15_000;
const REQUEST_TIMEOUT_MS = 15_000;
const BACKOFF_MIN_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;
const REREGISTER_EVERY_MS = 5_000;
/** How long a board operation waits for the broker before it fails (ADR 0001 §12). */
export const BOARD_WAIT_MS = 60_000;
/** Failures after which a board operation is sent again, a write with its key (§12). */
const RESENT: readonly BrokerError["code"][] = ["disconnected", "timeout", "unavailable"];
/** The pause before resending when the broker is up but the board isn't. */
const RESEND_AFTER_MS = 2_000;
/** WebSocket.OPEN, as a constant: a test's WebSocketImpl may not carry the static. */
const OPEN = 1;

export type RequestFrame = ClientFrame extends infer F ? (F extends { rid: string } ? Omit<F, "rid"> : never) : never;
export type PushFrame = Extract<ServerFrame, { t: "deliver" | "presence" | "action" }>;

export class BrokerError extends Error {
  readonly code: ErrorCode | "disconnected" | "timeout";

  constructor(code: BrokerError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

interface Pending {
  t: string;
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface ConnectionOptions {
  url: string;
  credentials: Credentials;
  log: Logger;
  onPush: (frame: PushFrame) => void;
  /** Called after every (re)connect once registrations are restored. */
  onReady?: (laptop: string) => void;
  /** Called with the broker's reply to every registration, a reconnect's too. */
  onRegistered?: (name: string, reply: Results["register"]) => void;
  /** The package hosting this connection, sent on register. Defaults to this one, @bobnet/client. */
  client?: Omit<ClientInfo, "protocol">;
  /** For tests: a WebSocket constructor that accepts headers. */
  WebSocketImpl?: new (url: string, init: { headers: Record<string, string> }) => WebSocket;
}

/**
 * One WebSocket to the broker, kept alive across drops. Requests made while
 * disconnected wait for the next connection (up to the request timeout), and
 * every peer registered over it is registered again on each reconnect, so the
 * broker flushes anything queued while it was away. A session hosts one peer;
 * the supervisor hosts one per worker.
 */
export class BrokerConnection {
  private ws: WebSocket | null = null;
  private ready = false;
  /** When the broker was last lost, or this connection started without it; null while connected. */
  private downSince: Date | null = new Date();
  private laptop: string | null = null;
  private seq = 0;
  private readonly pending = new Map<string, Pending>();
  private readonly waitingForReady: Array<() => void> = [];
  private readonly registrations = new Map<string, Identity>();
  /** Sent with every registration, so the broker knows a reconnect from this process. */
  private readonly instance = randomUUID();
  private readonly client: ClientInfo;
  /** Registrations a reconnect couldn't restore yet, and why; retried until they are. */
  private readonly unrestored = new Map<string, BrokerError["code"]>();
  private retryTimer: NodeJS.Timeout | null = null;
  private backoff = BACKOFF_MIN_MS;
  private pingTimer: NodeJS.Timeout | null = null;
  private pongTimer: NodeJS.Timeout | null = null;
  private welcomeTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private readonly opts: ConnectionOptions;

  constructor(opts: ConnectionOptions) {
    this.opts = opts;
    this.client = { ...(opts.client ?? { package: ownPackage.name, version: ownPackage.version }), protocol: PROTOCOL_VERSION };
  }

  start(): void {
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.clearTimers();
    this.ws?.close(1000, "client stopping");
    this.failPending("disconnected", "Client stopped");
  }

  get currentLaptop(): string | null {
    return this.laptop;
  }

  /** Remembers the identity so reconnects restore it, then registers. */
  async register(identity: Identity): Promise<Results["register"]> {
    await this.whenReady();
    const result = await this.sendRegister(identity);
    this.registrations.set(identity.name.toLowerCase(), identity);
    this.unrestored.delete(identity.name.toLowerCase());
    return result;
  }

  /** Forgets the identity first, so a drop mid-request can't re-register it. */
  async deregister(name: string): Promise<{ address: string }> {
    this.registrations.delete(name.toLowerCase());
    this.unrestored.delete(name.toLowerCase());
    return this.request<{ address: string }>({ t: "deregister", as: name });
  }

  async request<R>(frame: RequestFrame): Promise<R> {
    await this.whenReady();
    return this.sendRequest<R>(frame);
  }

  /**
   * One board operation as a peer this connection hosts. It waits up to `waitMs` for the broker,
   * then fails saying since when the board has been unavailable, for the agent to retry. A write
   * gets a key, so a drop, a timeout or an unavailable board is resent within the wait (ADR 0001
   * §12): the board answers a repeat with the first reply, so the agent sees the result or
   * "unavailable", never "may have committed". `writeKey`: a write's key when its caller has one that
   * outlives this process, so that a new one can repeat it (ADR 0023 §3).
   */
  async boardOp<K extends keyof BoardResults>(as: string, op: BoardOpInput & { op: K }, ctx?: BoardCtx, waitMs = BOARD_WAIT_MS, writeKey?: string): Promise<BoardResults[K]> {
    const key = BOARD_READS.includes(op.op) ? undefined : (writeKey ?? randomUUID());
    return this.requestResent<BoardResults[K]>({ t: "board_op", as, ...(ctx ? { ctx } : {}), ...(key ? { key } : {}), op } as RequestFrame, waitMs);
  }

  /** A request that may be sent again without being done twice: it is, after a drop or an unavailable board, until `waitMs` is over. */
  async requestResent<R>(frame: RequestFrame, waitMs: number): Promise<R> {
    const until = Date.now() + waitMs;
    let since: Date | null = null;
    const unavailable = () => new BrokerError("unavailable", `the board is unavailable since ${(this.downSince ?? since ?? new Date()).toISOString()}; wait and retry`);
    for (;;) {
      try {
        await this.whenReady(Math.max(0, until - Date.now()));
      } catch {
        throw unavailable();
      }
      try {
        return await this.sendRequest<R>(frame);
      } catch (err) {
        if (!(err instanceof BrokerError) || !RESENT.includes(err.code)) throw err;
        since ??= new Date();
        // Still connected: the broker or the board said no for now, so pause before the resend.
        const left = until - Date.now();
        if (this.ready && left > RESEND_AFTER_MS) await new Promise((r) => setTimeout(r, RESEND_AFTER_MS).unref());
        else if (this.ready || left <= 0) throw unavailable();
      }
    }
  }

  get connected(): boolean {
    return this.ready;
  }

  /** Why the broker doesn't have this name again since the last reconnect; null when it has. */
  heldBack(name: string): BrokerError["code"] | null {
    return this.unrestored.get(name.toLowerCase()) ?? null;
  }

  /** Fire-and-forget frames (acks). Dropped if disconnected; the broker redelivers. */
  sendRaw(frame: ClientFrame): void {
    if (this.ready && this.ws?.readyState === OPEN) this.ws.send(JSON.stringify(frame));
  }

  // ---------- Internals ----------

  private async sendRegister(identity: Identity): Promise<Results["register"]> {
    const reply = await this.sendRequest<Results["register"]>({ t: "register", ...identity, instance: this.instance, client: this.client });
    this.opts.onRegistered?.(identity.name, reply);
    return reply;
  }

  private sendRequest<R>(frame: RequestFrame): Promise<R> {
    const rid = String(++this.seq);
    return new Promise<R>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(rid);
        reject(new BrokerError("timeout", `No reply to ${frame.t} within ${REQUEST_TIMEOUT_MS} ms`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(rid, { t: frame.t, resolve: resolve as (r: unknown) => void, reject, timer });
      // No open socket (dropped, or the next one still connecting): a drop, never a throw. A send on a
      // connecting socket throws a DOMException whose code is a number, which callers read as a string.
      const ws = this.ws;
      try {
        if (!ws || ws.readyState !== OPEN) throw new Error("no open socket");
        ws.send(JSON.stringify({ ...frame, rid }));
      } catch {
        clearTimeout(timer);
        this.pending.delete(rid);
        reject(new BrokerError("disconnected", "Connection to the BobNet broker dropped"));
      }
    });
  }

  private whenReady(timeoutMs = REQUEST_TIMEOUT_MS): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = this.waitingForReady.indexOf(done);
        if (i !== -1) this.waitingForReady.splice(i, 1);
        reject(new BrokerError("disconnected", "Not connected to the BobNet broker; retrying in the background"));
      }, timeoutMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      this.waitingForReady.push(done);
    });
  }

  private connect(): void {
    if (this.stopped) return;
    const Impl = this.opts.WebSocketImpl ?? (WebSocket as unknown as NonNullable<ConnectionOptions["WebSocketImpl"]>);
    const ws = new Impl(this.opts.url, {
      headers: {
        "CF-Access-Client-Id": this.opts.credentials.clientId,
        "CF-Access-Client-Secret": this.opts.credentials.clientSecret,
      },
    });
    this.ws = ws;
    this.welcomeTimer = setTimeout(() => this.giveUp(ws, "no welcome"), WELCOME_WITHIN_MS);
    this.welcomeTimer.unref();
    ws.addEventListener("message", (e) => this.onMessage(ws, String(e.data)));
    ws.addEventListener("close", (e) => this.onClose(ws, e.code, e.reason));
    // Not of a socket that this side has closed or given up: closing one that isn't open yet is reported as an error.
    ws.addEventListener("error", () => void (ws === this.ws && !this.stopped && this.opts.log.warn("socket error", { url: this.opts.url })));
  }

  private onMessage(ws: WebSocket, data: string): void {
    if (ws !== this.ws) return;
    if (data === PONG) {
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = null;
      return;
    }
    let frame: ServerFrame;
    try {
      frame = JSON.parse(data) as ServerFrame;
    } catch {
      this.opts.log.warn("unparseable frame from broker");
      return;
    }
    switch (frame.t) {
      case "welcome":
        if (frame.identity.kind === "laptop") this.laptop = frame.identity.laptop;
        void this.onWelcome(ws);
        return;
      case "ok":
      case "error": {
        const p = frame.rid === null ? undefined : this.pending.get(frame.rid);
        if (!p) {
          if (frame.t === "error") this.opts.log.warn("broker error", { code: frame.code, message: frame.message });
          return;
        }
        this.pending.delete(frame.rid!);
        clearTimeout(p.timer);
        if (frame.t === "ok") p.resolve(frame.result);
        else if (frame.code === "unsupported") p.reject(new BrokerError(frame.code, `the broker doesn't know ${p.t}; it is older than this client`));
        else p.reject(new BrokerError(frame.code, frame.message));
        return;
      }
      case "deliver":
      case "presence":
      case "action":
        this.opts.onPush(frame);
        return;
    }
  }

  /**
   * The registrations restored over `ws`, all at once: one by one, a slow broker held the connection
   * unready for 15 s each. Ready only while `ws` is still the socket: one that dropped meanwhile leaves
   * it unready, for the next welcome (BOB-352: ready on a dead socket, the next send threw).
   */
  private async onWelcome(ws: WebSocket): Promise<void> {
    this.startPings();
    await Promise.all(
      [...this.registrations].map(async ([key, identity]) => {
        try {
          await this.sendRegister(identity);
          this.unrestored.delete(key);
        } catch (err) {
          this.unrestored.set(key, (err as BrokerError).code);
          if (ws === this.ws) this.opts.log.error("re-register failed; retrying", { name: identity.name, err: (err as Error).message });
        }
      }),
    );
    if (ws !== this.ws) return;
    // Reset only once ready: a broker that welcomes and drops must not get the whole burst every second.
    this.backoff = BACKOFF_MIN_MS;
    if (this.unrestored.size > 0) this.scheduleRetry();
    this.ready = true;
    this.downSince = null;
    for (const w of this.waitingForReady.splice(0)) w();
    this.opts.log.info("connected", { laptop: this.laptop });
    this.opts.onReady?.(this.laptop ?? "");
  }

  /**
   * Counts a silent socket as lost now (BOB-416). A dead network never brings the close event that `close()`
   * asks for, so waiting for one would hold the client for good; when it does come, it is an old socket's.
   */
  private giveUp(ws: WebSocket, why: string): void {
    if (ws !== this.ws) return;
    // First, so that the reason is ours: closing a socket that isn't open yet reports its own close at once.
    this.onClose(ws, 4000, why);
    try {
      ws.close(4000, why);
    } catch {
      // Already closing.
    }
  }

  private onClose(ws: WebSocket, code: number, reason: string): void {
    if (ws !== this.ws) return;
    this.ready = false;
    this.downSince ??= new Date();
    this.ws = null;
    this.clearTimers();
    this.failPending("disconnected", "Connection to the BobNet broker dropped");
    if (this.stopped) return;
    const delay = Math.min(this.backoff, BACKOFF_MAX_MS) * (0.5 + Math.random() / 2);
    this.backoff = Math.min(this.backoff * 2, BACKOFF_MAX_MS);
    this.opts.log.warn("disconnected; reconnecting", { code, reason, in_ms: Math.round(delay) });
    setTimeout(() => this.connect(), delay).unref();
  }

  /** Keeps retrying registrations a reconnect couldn't restore: an agent must never silently drop off. */
  private scheduleRetry(): void {
    if (this.retryTimer || this.stopped) return;
    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null;
      if (!this.ready) return; // the next welcome retries them
      for (const key of [...this.unrestored.keys()]) {
        const identity = this.registrations.get(key);
        if (!identity) {
          this.unrestored.delete(key);
          continue;
        }
        try {
          await this.sendRegister(identity);
          this.unrestored.delete(key);
          this.opts.log.info("re-registered", { name: identity.name });
        } catch (err) {
          // Still held; try again.
          this.unrestored.set(key, (err as BrokerError).code);
        }
      }
      if (this.unrestored.size > 0) this.scheduleRetry();
    }, REREGISTER_EVERY_MS);
    this.retryTimer.unref();
  }

  private startPings(): void {
    this.clearTimers();
    this.pingTimer = setInterval(() => {
      const ws = this.ws;
      if (ws?.readyState !== OPEN || this.pongTimer) return;
      ws.send(PING);
      this.pongTimer = setTimeout(() => this.giveUp(ws, "keepalive timeout"), PONG_WITHIN_MS);
    }, PING_EVERY_MS);
    this.pingTimer.unref();
  }

  private clearTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    if (this.welcomeTimer) clearTimeout(this.welcomeTimer);
    this.pingTimer = this.pongTimer = this.welcomeTimer = null;
  }

  private failPending(code: "disconnected", message: string): void {
    for (const [rid, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new BrokerError(code, message));
      this.pending.delete(rid);
    }
  }
}
