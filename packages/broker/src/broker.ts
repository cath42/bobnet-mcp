import {
  type Action,
  addressKey,
  type AuditEntry,
  BOARD_READS,
  BOARD_SENDER,
  type BoardCaller,
  type BoardOpName,
  type BoardReply,
  type BoardTold,
  CLIENT_FRAME_TYPES,
  ClientFrame,
  type ClientInfo,
  type Dashboard,
  type LaptopSnapshot,
  type ProjectBoard,
  type PeerStats,
  type TrafficItem,
  type UpdateItem,
  type Envelope,
  type ErrorCode,
  findSecret,
  formatAddress,
  type Identity,
  LARGE_BOARD_OPS,
  LIMITS,
  type PeerInfo,
  parseRecipient,
  PING,
  PONG,
  PROTOCOL_VERSION,
  type Results,
  type ServerFrame,
  toolsAskId,
  type ToolsAskResult,
} from "@bobnet/protocol";
import { DurableObject } from "cloudflare:workers";
import { NOTICE_BATCH, type NoticeRow } from "./board/store.ts";
import { migrate } from "./schema.ts";

const SWEEP_INTERVAL_MS = 3600_000;
/** Clients ping every 30 s; a socket silent for longer than this is presumed dead. */
const SILENT_AFTER_MS = 90_000;
const PEER_RETENTION_MS = 30 * 24 * 3600_000;
const AUDIT_RETENTION_MS = 90 * 24 * 3600_000;
const UPDATE_RETENTION_MS = 30 * 24 * 3600_000;
/** A laptop's report, and then its boards, go 30 days after it last reported (ADR 0012 §2). */
const REPORT_RETENTION_MS = 30 * 24 * 3600_000;
/** The audit frame's page when it names no `limit` (ADR 0012 §4). */
const AUDIT_PAGE = 100;
const DASHBOARD_ITEMS = 50;
/** Session updates are the owner's progress view: more of them than of traffic. */
const DASHBOARD_UPDATES = 200;
/** Every project's board is one `Board` object (ADR 0001 §1). */
const BOARD = "board";
/** A drain of the answers' notices that failed is tried again this soon, by the alarm (ADR 0009 §1). */
const NOTICE_RETRY_MS = 60_000;
/** The writes that leave a notice (ADR 0009 §1): what the board says of whom it told is the broker's to fill in. */
const NOTICE_OPS = new Set(["answer_question", "mark_done", "record_answer", "answer_by_voice", "take_back_by_voice", "undo"]);

/** What the broker takes from a name that only runs BobNet's tools (ADR 0023 §2), whatever its rule says: these frames, */
const TOOLS_FRAMES: ReadonlySet<ClientFrame["t"]> = new Set(["ack", "board_op", "tools_ask"]);
/** and of the board's operations these. */
const TOOLS_BOARD_OPS: ReadonlySet<BoardOpName> = new Set([...BOARD_READS, "answer_by_voice", "take_back_by_voice"]);

interface Conn {
  connId: string;
  identity: Identity;
  connectedAt: number;
}

/** Whom a message is stored for: a peer, or an address that has not registered yet. */
type Recipient = Pick<PeerRow, "key" | "name" | "laptop" | "conn_id">;

/** A stored message that came by `tools_ask`. */
type ToolsRequest = Envelope & { ask: NonNullable<Envelope["ask"]> };

interface PeerRow {
  key: string;
  name: string;
  laptop: string;
  team: string | null;
  purpose: string | null;
  expertise: string;
  status: string | null;
  conn_id: string | null;
  last_seen: string;
  instance: string | null;
  client: string | null;
  tools_for: string | null;
  [k: string]: SqlStorageValue;
}

class FrameError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const encoder = new TextEncoder();

/**
 * The BobNet broker: the roster, every stored message and its pending
 * deliveries, and the audit log, for the whole network. Sockets hibernate
 * between frames, so all state lives in SQLite or the socket attachment.
 */
export class Broker extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.storage.transactionSync(() => migrate(this.sql));
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + SWEEP_INTERVAL_MS);
    });
  }

  // ---------- Connection lifecycle ----------

  override async fetch(req: Request): Promise<Response> {
    const identity = JSON.parse(req.headers.get("x-bobnet-identity") ?? "null") as Identity | null;
    if (!identity) return new Response("Missing identity", { status: 400 });

    const { 0: client, 1: server } = new WebSocketPair();
    const conn: Conn = { connId: crypto.randomUUID(), identity, connectedAt: Date.now() };
    this.ctx.acceptWebSocket(server, [conn.connId]);
    const ownerToken = req.headers.get("x-bobnet-owner-token");
    if (identity.kind === "owner" && ownerToken) {
      this.sql.exec("INSERT INTO owner_tokens (conn_id, token) VALUES (?, ?)", conn.connId, ownerToken);
    }
    server.serializeAttachment(conn);
    this.send(server, { t: "welcome", v: PROTOCOL_VERSION, identity });
    this.audit(conn, "connect", {});
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const conn = ws.deserializeAttachment() as Conn;
    let rid: string | null = null;
    let t: unknown;
    try {
      if (typeof data !== "string") throw new FrameError("bad_frame", "Frames must be JSON text");
      // Parsed before the size check so even an oversized request gets its
      // rid back; the runtime already caps a WebSocket message at 1 MiB.
      let raw: unknown;
      try {
        raw = JSON.parse(data);
      } catch {
        throw new FrameError("bad_frame", "Frame is not valid JSON");
      }
      if (typeof raw === "object" && raw !== null && typeof (raw as { rid?: unknown }).rid === "string") {
        rid = (raw as { rid: string }).rid;
      }
      // A supervisor's snapshot and boards may be larger than other frames, and so may a library's blobs and index (ADR 0015 §2).
      t = (raw as { t?: unknown } | null)?.t;
      const large = t === "board" || t === "report" || (t === "board_op" && LARGE_BOARD_OPS.includes((raw as { op?: { op?: unknown } }).op?.op as BoardOpName));
      const limit = large ? LIMITS.boardFrameBytes : LIMITS.frameBytes;
      if (encoder.encode(data).byteLength > limit) {
        throw new FrameError("frame_too_large", `Frames are limited to ${limit} bytes`);
      }
      if (typeof t === "string" && !CLIENT_FRAME_TYPES.includes(t)) {
        throw new FrameError("unsupported", `This broker doesn't know the frame type ${JSON.stringify(t)}`);
      }
      const parsed = ClientFrame.safeParse(raw);
      if (!parsed.success) throw new FrameError("bad_frame", parsed.error.issues[0]?.message ?? "Invalid frame");
      this.checkTools(conn, parsed.data);
      if (parsed.data.t === "board_op") await this.boardOp(conn, parsed.data);
      else this.dispatch(ws, conn, parsed.data);
    } catch (err) {
      if (err instanceof FrameError) {
        this.send(ws, { t: "error", rid, code: err.code, message: err.message });
        return;
      }
      // ADR 0012 §4: answered, never rethrown; the stack goes to the log only.
      console.error("frame failed", { rid, t, err });
      const message = err instanceof Error ? err.message : String(err);
      this.audit(conn, "internal", { t: typeof t === "string" ? t : null, rid, err: message.slice(0, 500) });
      this.send(ws, { t: "error", rid, code: "internal", message: "The broker failed on this frame; it is in its audit" });
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.disconnect(ws.deserializeAttachment() as Conn);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.disconnect(ws.deserializeAttachment() as Conn);
  }

  private disconnect(conn: Conn): void {
    const now = new Date().toISOString();
    this.sql.exec("DELETE FROM owner_tokens WHERE conn_id = ?", conn.connId);
    const left = this.sql
      .exec<PeerRow>("UPDATE peers SET conn_id = NULL, last_seen = ? WHERE conn_id = ? RETURNING *", now, conn.connId)
      .toArray();
    for (const peer of left) this.presence("left", peer);
    this.audit(conn, "disconnect", { peers: left.map((p) => p.key) });
  }

  // ---------- Frames ----------

  private dispatch(ws: WebSocket, conn: Conn, frame: ClientFrame): void {
    switch (frame.t) {
      case "register":
        return this.register(ws, conn, frame);
      case "deregister":
        return this.ok(ws, frame.rid, this.deregister(conn, frame.as));
      case "send":
        return this.ok(ws, frame.rid, this.sendMessage(conn, frame));
      case "broadcast":
        return this.ok(ws, frame.rid, this.broadcast(conn, frame));
      case "status":
        return this.ok(ws, frame.rid, this.setStatus(conn, frame.as, frame.status));
      case "peers":
        return this.ok(ws, frame.rid, { peers: this.listPeers() } satisfies Results["peers"]);
      case "ack":
        return this.ack(conn, frame.as, frame.ids);
      case "report":
        return this.ok(ws, frame.rid, this.report(conn, frame.as, frame.snapshot));
      case "board":
        return this.ok(ws, frame.rid, this.board(conn, frame.as, frame.board));
      case "update":
        return this.ok(ws, frame.rid, this.postUpdate(conn, frame.as, frame.text));
      case "dashboard":
        if (conn.identity.kind !== "owner") throw new FrameError("forbidden", "Only the owner reads the dashboard");
        this.ok(ws, frame.rid, this.dashboard());
        // ADR 0012 §4: the boards follow the reply, one frame each and to this socket only.
        for (const b of this.boards()) this.send(ws, { t: "board", ...b });
        return;
      case "audit":
        if (conn.identity.kind !== "owner") throw new FrameError("forbidden", "Only the owner reads the audit");
        return this.ok(ws, frame.rid, this.readAudit(frame.limit ?? AUDIT_PAGE, frame.before));
      case "action":
        return this.ok(ws, frame.rid, this.forwardAction(conn, frame.laptop, frame.action));
      case "action_result":
        return this.actionResult(conn, frame);
      case "tools_ask":
        return this.ok(ws, frame.rid, this.toolsAsk(conn, frame) satisfies Results["tools_ask"]);
    }
  }

  /** The one check of what a tools name may send (ADR 0023 §2); one this connection doesn't host is its handler's to refuse. */
  private checkTools(conn: Conn, frame: ClientFrame): void {
    if (conn.identity.kind !== "laptop" || !("as" in frame) || frame.as === undefined) return;
    const peer = this.peer(addressKey({ name: frame.as, laptop: conn.identity.laptop }));
    if (!peer?.tools_for || peer.conn_id !== conn.connId) return;
    if (frame.t === "board_op" ? TOOLS_BOARD_OPS.has(frame.op.op) : TOOLS_FRAMES.has(frame.t)) return;
    const what = frame.t === "board_op" ? `the board operation ${frame.op.op}` : frame.t;
    throw new FrameError("forbidden", `${formatAddress(peer)} only runs BobNet's tools for ${peer.tools_for}: ${what} isn't taken from it, whatever its rule says`);
  }

  private register(
    ws: WebSocket,
    conn: Conn,
    frame: Extract<ClientFrame, { t: "register" }>,
  ): void {
    if (conn.identity.kind !== "laptop") throw new FrameError("forbidden", "Only laptops host peers");
    if (frame.tools_for !== undefined && frame.supervisor) throw new FrameError("bad_frame", "A supervisor's name can't be one that only runs tools (tools_for)");
    const laptop = conn.identity.laptop;
    const key = addressKey({ name: frame.name, laptop });
    if (frame.tools_for === undefined && this.toolsSetting(key) !== undefined) {
      throw new FrameError("forbidden", `${frame.name}@${laptop} is kept for a program that only runs BobNet's tools (the broker's TOOLS_ASK setting), so it can't be registered as an ordinary name: register it with tools_for, or take another name`);
    }
    const existing = this.peer(key);
    const pinned = this.supervisorOf(laptop);
    const pinnedConn = pinned && pinned !== frame.name ? this.peer(addressKey({ name: pinned, laptop }))?.conn_id : null;
    if (frame.supervisor && pinnedConn && this.isLive(pinnedConn)) {
      throw new FrameError("forbidden", `${pinned} is the supervisor on ${laptop}`);
    }
    if (existing?.conn_id && existing.conn_id !== conn.connId && this.isLive(existing.conn_id)) {
      const holder = this.socket(existing.conn_id)!;
      const sameProcess = frame.instance !== undefined && existing.instance === frame.instance;
      if (!sameProcess && !this.isSilent(holder)) {
        throw new FrameError("name_in_use", `${frame.name} is already online on ${laptop}`);
      }
      // Either the same process reconnecting before the broker noticed its old
      // socket die, or a holder that stopped answering pings (a sleeping
      // laptop, a dropped network): close it so its names free up.
      this.audit(conn, "takeover", { peer: key, from: existing.conn_id });
      try {
        holder.close(4001, "silent; replaced by a new connection");
      } catch {
        // Already closing.
      }
      this.disconnect(holder.deserializeAttachment() as Conn);
    }

    const peer = this.sql
      .exec<PeerRow>(
        `INSERT INTO peers (key, name, laptop, team, purpose, expertise, status, conn_id, last_seen, instance, client, tools_for)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET name = excluded.name, team = excluded.team, purpose = excluded.purpose,
           expertise = excluded.expertise, conn_id = excluded.conn_id, last_seen = excluded.last_seen,
           instance = excluded.instance, client = excluded.client, tools_for = excluded.tools_for
         RETURNING *`,
        key,
        frame.name,
        laptop,
        frame.team ?? null,
        frame.tools_for !== undefined ? toolsPurpose(frame.tools_for) : (frame.purpose ?? null),
        JSON.stringify(frame.expertise ?? []),
        conn.connId,
        new Date().toISOString(),
        frame.instance ?? null,
        frame.client ? JSON.stringify(frame.client) : null,
        frame.tools_for ?? null,
      )
      .one();

    if (frame.supervisor) {
      this.sql.exec(
        "INSERT INTO laptop_supervisors (laptop, name, projects) VALUES (?, ?, ?) ON CONFLICT (laptop) DO UPDATE SET name = excluded.name, projects = excluded.projects",
        laptop,
        frame.name,
        frame.projects ? JSON.stringify(frame.projects) : null,
      );
      this.sql.exec("UPDATE laptop_reports SET reporter = ? WHERE laptop = ?", frame.name, laptop);
      if (pinned !== frame.name) this.audit(conn, "supervisor", { laptop, name: frame.name, was: pinned ?? null });
    }

    const wasOnline = existing?.conn_id === conn.connId;
    if (!wasOnline) this.presence("joined", peer);
    this.audit(conn, "register", { peer: key, team: peer.team });

    // What waited for the name from before it was a tools name is not for it, but for replies to its requests.
    if (peer.tools_for !== null && existing?.tools_for == null) {
      for (const m of this.pendingFor(key)) {
        if (!this.toolsRequest(m.in_reply_to, key)) this.sql.exec("DELETE FROM deliveries WHERE message_id = ? AND to_key = ?", m.id, key);
      }
    }
    const pending = this.pendingFor(key);
    // The ok goes first so the client knows the address before deliveries arrive.
    this.ok(ws, frame.rid, { address: formatAddress(peer), queued: pending.length, ...(peer.tools_for !== null ? { tools_for: peer.tools_for, purpose: toolsPurpose(peer.tools_for) } : {}) } satisfies Results["register"]);
    for (const msg of pending) this.send(ws, { t: "deliver", to: formatAddress(peer), wake: wakes(msg), msg });
    // A notice the last drain couldn't send goes now, to its supervisor among others (ADR 0009 §1).
    if (frame.supervisor) this.ctx.waitUntil(this.drainSafely());
  }

  private deregister(conn: Conn, as: string): Results["deregister"] {
    const peer = this.hosted(conn, as);
    this.sql.exec("DELETE FROM deliveries WHERE to_key = ?", peer.key);
    this.sql.exec("DELETE FROM peers WHERE key = ?", peer.key);
    this.presence("left", peer);
    this.audit(conn, "deregister", { peer: peer.key });
    return { address: formatAddress(peer) };
  }

  private sendMessage(conn: Conn, frame: Extract<ClientFrame, { t: "send" }>): Results["send"] {
    const sender = this.hosted(conn, frame.as);
    this.rejectSecrets(frame.body);

    const recipients: PeerRow[] = [];
    const unknown: string[] = [];
    for (const raw of new Set(frame.to)) {
      const addr = parseRecipient(raw, sender.laptop);
      const peer = addr ? this.peer(addressKey(addr)) : undefined;
      if (peer) recipients.push(peer);
      else unknown.push(raw);
    }
    if (unknown.length > 0) throw new FrameError("unknown_peer", `No such peer: ${unknown.join(", ")}`);
    this.checkToolsRecipient(sender, recipients, frame.in_reply_to);
    if (frame.in_reply_to !== undefined && !this.messageExists(frame.in_reply_to)) {
      throw new FrameError("unknown_message", `No message ${frame.in_reply_to}`);
    }

    const msg = this.store(sender, "message", recipients, {
      body: frame.body,
      urgent: frame.urgent ?? false,
      in_reply_to: frame.in_reply_to ?? null,
      ttlSeconds: frame.ttl_seconds ?? LIMITS.defaultMessageTtlSeconds,
    });
    const delivered = this.fanOut(msg, recipients);
    this.toOwners({ t: "traffic", item: traffic(msg) });
    this.audit(conn, "send", { id: msg.id, from: sender.key, to: recipients.map((p) => p.key) });
    return {
      id: msg.id,
      delivered_to: delivered.map(formatAddress),
      queued_for: recipients.filter((p) => !delivered.includes(p)).map(formatAddress),
    };
  }

  private broadcast(conn: Conn, frame: Extract<ClientFrame, { t: "broadcast" }>): Results["broadcast"] {
    const sender = this.hosted(conn, frame.as);
    this.rejectSecrets(frame.body);
    if (frame.scope === "team" && sender.team === null) {
      throw new FrameError("no_team", "Register with a team to broadcast to it, or use scope \"all\"");
    }

    const recipients =
      frame.scope === "team"
        ? this.sql.exec<PeerRow>("SELECT * FROM peers WHERE team = ? AND key != ? AND tools_for IS NULL", sender.team, sender.key).toArray()
        : this.sql.exec<PeerRow>("SELECT * FROM peers WHERE key != ? AND tools_for IS NULL", sender.key).toArray();

    const msg = this.store(sender, "broadcast", recipients, {
      body: frame.body,
      urgent: frame.urgent ?? false,
      in_reply_to: null,
      ttlSeconds: frame.ttl_seconds ?? LIMITS.defaultBroadcastTtlSeconds,
    });
    this.fanOut(msg, recipients);
    this.toOwners({ t: "traffic", item: traffic(msg) });
    this.audit(conn, "broadcast", { id: msg.id, from: sender.key, scope: frame.scope, recipients: recipients.length });
    return { id: msg.id, recipients: recipients.length };
  }

  // ---------- Asking, for a tools name (ADR 0023 §9) ----------

  /** What the broker's setting has for a name: whom it asks. A name it has only ever runs tools. */
  private toolsSetting(key: string): string | undefined {
    return Object.entries((this.env.TOOLS_ASK ?? {}) as Record<string, string>).find(([name]) => name.toLowerCase() === key)?.[1];
  }

  /** Whom the broker's setting has a tools name ask; the only place that says so. */
  private toolsAsked(tools: PeerRow): Recipient | null {
    const raw = this.toolsSetting(tools.key);
    const addr = raw === undefined ? null : parseRecipient(raw, tools.laptop);
    if (!addr) return null;
    const key = addressKey(addr);
    // Never registered, or swept from the roster: it waits for them, as the board's notices do.
    return this.peer(key) ?? { key, name: addr.name, laptop: addr.laptop, conn_id: null };
  }

  /** The request stored as message `id`, if it is one that the tools name `key` sent. */
  private toolsRequest(id: string | null | undefined, key: string): ToolsRequest | null {
    const row = id ? this.sql.exec<{ envelope: string }>("SELECT envelope FROM messages WHERE id = ?", id).toArray()[0] : undefined;
    const msg = row ? (JSON.parse(row.envelope) as Envelope) : null;
    return msg?.ask && msg.from.toLowerCase() === key ? { ...msg, ask: msg.ask } : null;
  }

  /** Nothing here awaits, so a request is checked and stored in one step. */
  private toolsAsk(conn: Conn, frame: Extract<ClientFrame, { t: "tools_ask" }>): ToolsAskResult {
    const sender = this.hosted(conn, frame.as);
    if (sender.tools_for === null) throw new FrameError("forbidden", `${formatAddress(sender)} doesn't run BobNet's tools for an agent; use send`);
    const asked = this.toolsAsked(sender);
    if (!asked) throw new FrameError("forbidden", `The broker's setting names nobody whom ${formatAddress(sender)} may ask`);

    const id = toolsAskId(frame.id);
    const ask = { through: sender.tools_for, words: frame.words, project: frame.project ?? null, follows: frame.follows ?? null };
    const sent = (msg: Envelope, repeated: boolean): ToolsAskResult => {
      const ws = asked.conn_id ? this.socket(asked.conn_id) : undefined;
      return { outcome: "sent", id, at: msg.created_at, poe_connected: ws !== undefined && !this.isSilent(ws), repeated };
    };
    // First, so that a repeat is one also when what it follows has gone since.
    if (this.messageExists(id)) {
      const was = this.toolsRequest(id, sender.key);
      const same = was !== null && was.ask.words === ask.words && was.ask.project === ask.project && was.ask.follows === ask.follows;
      return same ? sent(was, true) : { outcome: "id_reused" };
    }
    const earlier = ask.follows === null ? null : this.toolsRequest(toolsAskId(ask.follows), sender.key);
    if (ask.follows !== null && !earlier) return { outcome: "unknown_request" };
    if (findSecret(ask.words) || findSecret(ask.project ?? "")) return { outcome: "looks_secret" };

    const msg = this.store(sender, "message", [asked], {
      id,
      body: askText(formatAddress(sender), ask, earlier),
      urgent: false,
      in_reply_to: null,
      ttlSeconds: LIMITS.defaultMessageTtlSeconds,
      ask,
    });
    this.fanOut(msg, [asked]);
    this.toOwners({ t: "traffic", item: traffic(msg) });
    this.audit(conn, "tools_ask", { id, from: sender.key, to: asked.key });
    return sent(msg, false);
  }

  /**
   * A tools name takes one kind of message: a reply to a request of its own, from the one who was asked,
   * to it alone. That one's refusal says how to do it right; which request was meant is never guessed.
   */
  private checkToolsRecipient(sender: PeerRow, recipients: PeerRow[], inReplyTo: string | undefined): void {
    const tools = recipients.find((r) => r.tools_for !== null);
    if (!tools) return;
    const request = this.toolsRequest(inReplyTo, tools.key);
    const asked = request?.to.some((a) => a.toLowerCase() === sender.key) ?? false;
    if (asked && recipients.length === 1) return;
    const name = formatAddress(tools);
    const runs = `${name} runs BobNet's tools for ${tools.tools_for} and takes no messages`;
    if (!asked && this.toolsAsked(tools)?.key !== sender.key) throw new FrameError("unknown_peer", runs);
    const wrong = asked
      ? "this one has other recipients"
      : inReplyTo === undefined
        ? "this one has no in_reply_to"
        : `${inReplyTo} is no request of its (one is gone 30 days after it was sent)`;
    throw new FrameError("unknown_peer", `${runs} but your replies to its requests; ${wrong}. Send it to ${name} alone and pass the request's message_id as in_reply_to`);
  }

  private setStatus(conn: Conn, as: string, status: string | null): Results["status"] {
    const peer = this.hosted(conn, as);
    const updated = this.sql
      .exec<PeerRow>("UPDATE peers SET status = ? WHERE key = ? RETURNING *", status, peer.key)
      .one();
    this.presence("status", updated);
    return { address: formatAddress(updated) };
  }

  private ack(conn: Conn, as: string, ids: string[]): void {
    const peer = this.hosted(conn, as);
    for (const id of ids) this.sql.exec("DELETE FROM deliveries WHERE message_id = ? AND to_key = ?", id, peer.key);
  }

  // ---------- Board ----------

  /**
   * A board operation, made by the `Board` object (ADR 0001 §1). The only frame that awaits, so
   * other frames (a register, a takeover, a disconnect) may run while it does: the caller is read
   * before the call and passed as values, and anything needed after it is read again then.
   */
  private async boardOp(conn: Conn, frame: Extract<ClientFrame, { t: "board_op" }>): Promise<void> {
    const caller = this.boardCaller(conn, frame);
    const write = !BOARD_READS.includes(frame.op.op);
    if (write) this.audit(conn, "board_op", { op: frame.op.op, as: frame.as ?? null });
    let reply: BoardReply;
    try {
      // RPC's types can't carry an `unknown` result; the reply is the protocol's.
      reply = (await this.env.BOARD.getByName(BOARD).apply(caller, frame.op, frame.key)) as unknown as BoardReply;
    } catch (err) {
      reply = { ok: false, code: "unavailable", message: `The board can't be reached (${err instanceof Error ? err.message : String(err)}); retry` };
    }
    // Committed, whatever became of the caller's socket meanwhile: the owners refetch, and the board's notices go out.
    if (reply.ok && reply.changed) {
      this.toOwners({ t: "board_changed", ...reply.changed });
      const drained = await this.drainSafely();
      // An answer's reply says whom its notice went to (ADR 0009 §5): this drain's, or an earlier one's for a replay.
      const seq = (reply.result as { seq?: unknown } | null)?.seq;
      const told = NOTICE_OPS.has(frame.op.op) && typeof seq === "number" ? (drained?.get(seq) ?? this.toldBefore(seq)) : null;
      if (told) reply = { ...reply, result: { ...(reply.result as object), ...told } };
    }
    const ws = this.socket(conn.connId);
    if (!ws) return;
    if (reply.ok) this.ok(ws, frame.rid, reply.result);
    else this.send(ws, { t: "error", rid: frame.rid, code: reply.code, message: reply.message });
  }

  /** A board write that came over HTTP (a CI run, ADR 0001 §10): the owners refetch. */
  async boardChanged(changed: { project: string; seq: number; refs: string[] }): Promise<void> {
    this.toOwners({ t: "board_changed", ...changed });
  }

  /**
   * Sends the answers' notices (ADR 0009 §1): each one's text to its agents as message `m_board_<seq>`,
   * and its JSON to the project's supervisor as `m_board_<seq>_s`, from the board's reserved sender, then
   * marks them taken. One already stored (a drain that ended before its mark, or another drain's) is
   * only marked. Whom each was sent to, by seq. A recipient that has never registered gets it when it does.
   */
  private async drainNotices(): Promise<Map<number, Required<BoardTold>>> {
    const board = this.env.BOARD.getByName(BOARD);
    const told = new Map<number, Required<BoardTold>>();
    for (;;) {
      // RPC's types can't carry the notice's loose JSON; the rows are the store's.
      const rows = (await board.notices()) as unknown as NoticeRow[];
      // From here to the mark nothing awaits: two drains that overlap can't both store a row.
      // A row that throws is audited and left untaken for the alarm's retry; the rest still go.
      const sentRows: number[] = [];
      for (const n of rows) {
        try {
          const sent = this.sendNotice(n);
          if (sent) told.set(n.seq, sent);
          sentRows.push(n.seq);
        } catch (err) {
          this.auditAs("board", "notice:send_failed", { seq: n.seq, err: err instanceof Error ? err.message : String(err) });
        }
      }
      if (rows.length === 0) return told;
      if (sentRows.length > 0) await board.noticesTaken(sentRows);
      if (sentRows.length < rows.length) {
        // The untaken rows would come back at once: the alarm tries them again, and later batches wait for it.
        await this.retryDrain();
        return told;
      }
      if (rows.length < NOTICE_BATCH) return told;
    }
  }

  /** Drains the notices; a drain that fails is tried again by the alarm, within a minute. Null when it failed. */
  private async drainSafely(): Promise<Map<number, Required<BoardTold>> | null> {
    try {
      return await this.drainNotices();
    } catch (err) {
      this.auditAs("board", "notice:drain_failed", { err: err instanceof Error ? err.message : String(err) });
      await this.retryDrain();
      return null;
    }
  }

  /** Has the alarm drain again within a minute. */
  private async retryDrain(): Promise<void> {
    const at = Date.now() + NOTICE_RETRY_MS;
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }

  /** One notice, stored and delivered as any message is; null when an earlier drain stored it. */
  private sendNotice(n: NoticeRow): Required<BoardTold> | null {
    const id = `m_board_${n.seq}`;
    if (this.messageExists(id) || this.messageExists(`${id}_s`)) return null;
    const except = n.except === null ? null : parseRecipient(n.except, BOARD_SENDER.laptop);
    const skip = except ? addressKey(except) : null;
    const agents = this.boardRecipients(n.to).filter((r) => r.key !== skip);
    const sup = this.noticeSupervisor(n);
    const supervisor = sup && sup.key !== skip ? sup : null;
    const reached: Recipient[] = [];
    const send = (msgId: string, to: Recipient[], body: string) => {
      if (to.length === 0) return;
      const msg = this.store({ ...BOARD_SENDER, team: null }, "message", to, { id: msgId, body, urgent: false, in_reply_to: null, ttlSeconds: LIMITS.defaultMessageTtlSeconds });
      reached.push(...this.fanOut(msg, to));
      this.toOwners({ t: "traffic", item: traffic(msg) });
      this.auditAs("board", "board_message", { id: msg.id, seq: n.seq, to: to.map((p) => p.key) });
    };
    send(id, agents, n.text);
    if (supervisor) send(`${id}_s`, [supervisor], JSON.stringify(n.notice));
    const all = [...agents, ...(supervisor ? [supervisor] : [])];
    return { told: all.map(formatAddress), waiting: all.filter((r) => !reached.includes(r)).map(formatAddress), supervisor: sup ? formatAddress(sup) : null };
  }

  /**
   * Whom an earlier drain sent notice `seq` to, from its stored messages; `waiting` those it is still
   * queued for that aren't online now. Null when nothing was stored for it.
   */
  private toldBefore(seq: number): Required<BoardTold> | null {
    const read = (id: string) => this.sql.exec<{ envelope: string }>("SELECT envelope FROM messages WHERE id = ?", id).toArray()[0];
    const text = read(`m_board_${seq}`);
    const json = read(`m_board_${seq}_s`);
    if (!text && !json) return null;
    const to = (row: { envelope: string } | undefined) => (row ? (JSON.parse(row.envelope) as Envelope).to : []);
    const told = [...to(text), ...to(json)];
    const queued = (addr: string) => {
      const key = addressKey(parseRecipient(addr, BOARD_SENDER.laptop)!);
      const peer = this.peer(key);
      const pending = this.sql.exec("SELECT 1 FROM deliveries WHERE to_key = ? AND message_id IN (?, ?)", key, `m_board_${seq}`, `m_board_${seq}_s`).toArray().length > 0;
      return pending && !(peer?.conn_id && this.isLive(peer.conn_id));
    };
    return { told, waiting: told.filter(queued), supervisor: to(json)[0] ?? null };
  }

  /** The board's recipients as peers, or as addresses that have not registered yet; never the board's own laptop. */
  private boardRecipients(to: string[]): Recipient[] {
    const recipients: Recipient[] = [];
    for (const raw of new Set(to)) {
      const addr = parseRecipient(raw, BOARD_SENDER.laptop);
      if (!addr || addr.laptop.toLowerCase() === BOARD_SENDER.laptop) continue;
      const key = addressKey(addr);
      if (recipients.some((r) => r.key === key)) continue;
      const peer = this.peer(key);
      // A tools name takes no messages, the board's neither (ADR 0023 §2).
      if (peer?.tools_for) continue;
      recipients.push(peer ?? { key, name: addr.name, laptop: addr.laptop, conn_id: null });
    }
    return recipients;
  }

  /**
   * The supervisor that runs a notice's project (ADR 0009 §2), from what supervisors registered: the one
   * that serves it; of several, the one on the lead's laptop, else on the asker's; else nobody, audited.
   */
  private noticeSupervisor(n: NoticeRow): Recipient | null {
    const serving = this.sql
      .exec<{ laptop: string; name: string; projects: string | null }>("SELECT laptop, name, projects FROM laptop_supervisors ORDER BY laptop")
      .toArray()
      .filter((r) => r.projects !== null && (JSON.parse(r.projects) as string[]).includes(n.project));
    const on = (raw: unknown) => {
      const addr = typeof raw === "string" ? parseRecipient(raw, BOARD_SENDER.laptop) : null;
      return addr ? serving.find((r) => r.laptop.toLowerCase() === addr.laptop.toLowerCase()) : undefined;
    };
    const pick = serving.length === 1 ? serving[0] : serving.length > 1 ? (on(n.notice["lead"]) ?? on(n.notice.asked_by)) : undefined;
    if (!pick) {
      if (serving.length > 1) this.auditAs("board", "notice:no_supervisor", { seq: n.seq, project: n.project, serving: serving.map((r) => `${r.name}@${r.laptop}`) });
      return null;
    }
    const key = addressKey({ name: pick.name, laptop: pick.laptop });
    return this.peer(key) ?? { key, name: pick.name, laptop: pick.laptop, conn_id: null };
  }

  /** Who makes a board operation (ADR 0001 §4): the owner, or a peer this connection hosts, with what its supervisor says. */
  private boardCaller(conn: Conn, frame: Extract<ClientFrame, { t: "board_op" }>): BoardCaller {
    if (conn.identity.kind === "owner") {
      if (frame.as !== undefined || frame.ctx !== undefined) throw new FrameError("bad_frame", "The owner's board operations name no peer and no ctx");
      return { kind: "owner", email: conn.identity.email };
    }
    if (frame.as === undefined) throw new FrameError("bad_frame", "A board operation names the peer it is made as");
    const peer = this.hosted(conn, frame.as);
    // Only the laptop's pinned supervisor speaks for workers: anyone else's ctx is dropped (ADR 0001 §4).
    const pinned = this.supervisorOf(peer.laptop);
    const sup = pinned === undefined ? undefined : this.peer(addressKey({ name: pinned, laptop: peer.laptop }));
    const supervisor = sup !== undefined && sup.conn_id === conn.connId;
    if (!supervisor) return { kind: "agent", name: peer.name, laptop: peer.laptop, supervisor, ctx: null, ...(peer.tools_for !== null ? { tools_for: peer.tools_for } : {}) };
    const serves = this.sql.exec<{ projects: string | null }>("SELECT projects FROM laptop_supervisors WHERE laptop = ?", peer.laptop).toArray()[0]?.projects;
    return { kind: "agent", name: peer.name, laptop: peer.laptop, supervisor, ctx: frame.ctx ?? null, serves: serves ? (JSON.parse(serves) as string[]) : [] };
  }

  // ---------- Dashboard ----------

  /** The name the laptop's supervisor registered as, if it has. */
  private supervisorOf(laptop: string): string | undefined {
    return this.sql.exec<{ name: string }>("SELECT name FROM laptop_supervisors WHERE laptop = ?", laptop).toArray()[0]?.name;
  }

  private report(conn: Conn, as: string, snapshot: LaptopSnapshot): Results["report"] {
    const peer = this.hosted(conn, as);
    const pinned = this.supervisorOf(peer.laptop);
    // Reports name whom the owner's actions, and token, go to: only the supervisor's count.
    if (pinned && pinned !== peer.name) throw new FrameError("forbidden", `Only ${pinned}, the supervisor, reports for ${peer.laptop}`);
    const at = new Date().toISOString();
    // The last cleanup stays with the laptop (BOB-123): a report without one (a supervisor before cleanups, a new db) keeps it.
    if (!snapshot.cleanup) {
      const was = this.sql.exec<{ snapshot: string }>("SELECT snapshot FROM laptop_reports WHERE laptop = ?", peer.laptop).toArray()[0];
      const kept = was ? ((JSON.parse(was.snapshot) as Partial<LaptopSnapshot>).cleanup ?? null) : null;
      if (kept) snapshot = { ...snapshot, cleanup: kept };
    }
    this.sql.exec(
      `INSERT INTO laptop_reports (laptop, snapshot, at, reporter) VALUES (?, ?, ?, ?)
       ON CONFLICT (laptop) DO UPDATE SET snapshot = excluded.snapshot, at = excluded.at, reporter = excluded.reporter`,
      peer.laptop,
      JSON.stringify(snapshot),
      at,
      peer.name,
    );
    this.toOwners({ t: "report", laptop: peer.laptop, at, snapshot });
    return { laptop: peer.laptop };
  }

  private board(conn: Conn, as: string, board: ProjectBoard): Results["board"] {
    const peer = this.hosted(conn, as);
    const at = new Date().toISOString();
    this.sql.exec(
      `INSERT INTO project_boards (laptop, project, board, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (laptop, project) DO UPDATE SET board = excluded.board, at = excluded.at`,
      peer.laptop,
      board.project,
      JSON.stringify(board),
      at,
    );
    this.toOwners({ t: "board", laptop: peer.laptop, at, board });
    return { laptop: peer.laptop, project: board.project };
  }

  private postUpdate(conn: Conn, as: string, text: string): Results["update"] {
    const peer = this.hosted(conn, as);
    this.rejectSecrets(text);
    const item = this.sql
      .exec<{ seq: number; from_addr: string; laptop: string; text: string; at: string }>(
        "INSERT INTO updates (laptop, from_addr, text, at) VALUES (?, ?, ?, ?) RETURNING *",
        peer.laptop,
        formatAddress(peer),
        text,
        new Date().toISOString(),
      )
      .one();
    this.toOwners({ t: "update", item: { seq: item.seq, from: item.from_addr, laptop: item.laptop, text: item.text, at: item.at } });
    return { seq: item.seq };
  }

  private dashboard(): Dashboard {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const stats = new Map<string, PeerStats>();
    const statFor = (address: string) => {
      let s = stats.get(address.toLowerCase());
      if (!s) stats.set(address.toLowerCase(), (s = { sent_24h: 0, received_24h: 0, inbox: 0 }));
      return s;
    };
    const recent = this.sql
      .exec<{ envelope: string }>("SELECT envelope FROM messages WHERE created_at > ? ORDER BY created_at DESC", since)
      .toArray()
      .map((r) => JSON.parse(r.envelope) as Envelope);
    for (const m of recent) {
      statFor(m.from).sent_24h++;
      for (const to of m.to) statFor(to).received_24h++;
    }
    for (const r of this.sql.exec<{ to_key: string; n: number }>("SELECT to_key, count(*) AS n FROM deliveries GROUP BY to_key")) {
      statFor(r.to_key).inbox = r.n;
    }

    const connectedAt = new Map<string, number>();
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Conn;
      connectedAt.set(c.connId, c.connectedAt);
    }
    const peers = this.sql
      .exec<PeerRow>("SELECT * FROM peers ORDER BY laptop, name")
      .toArray()
      .map((p) => {
        const at = p.conn_id ? connectedAt.get(p.conn_id) : undefined;
        return { ...this.info(p), connected_at: at ? new Date(at).toISOString() : null, stats: statFor(formatAddress(p)) };
      });

    return {
      peers,
      laptops: this.sql
        .exec<{ laptop: string; snapshot: string; at: string }>("SELECT * FROM laptop_reports ORDER BY laptop")
        .toArray()
        .map((r) => ({ laptop: r.laptop, at: r.at, snapshot: JSON.parse(r.snapshot) as LaptopSnapshot })),
      boards: [],
      updates: this.sql
        .exec<{ seq: number; from_addr: string; laptop: string; text: string; at: string }>(
          "SELECT * FROM updates ORDER BY seq DESC LIMIT ?",
          DASHBOARD_UPDATES,
        )
        .toArray()
        .map((u): UpdateItem => ({ seq: u.seq, from: u.from_addr, laptop: u.laptop, text: u.text, at: u.at })),
      traffic: recent.slice(0, DASHBOARD_ITEMS).map(traffic),
      now: new Date().toISOString(),
    };
  }

  /** Every laptop's boards, by laptop and project: what follows a `dashboard` reply. */
  private boards(): Array<{ laptop: string; at: string; board: ProjectBoard }> {
    return this.sql
      .exec<{ laptop: string; board: string; at: string }>("SELECT laptop, board, at FROM project_boards ORDER BY laptop, project")
      .toArray()
      .map((r) => ({ laptop: r.laptop, at: r.at, board: JSON.parse(r.board) as ProjectBoard }));
  }

  /** The audit, newest first, `limit` rows below `before` (ADR 0012 §4); one more is read to tell `more`. */
  private readAudit(limit: number, before: number | undefined): Results["audit"] {
    const rows = this.sql
      .exec<{ seq: number; ts: string; actor: string; action: string; detail: string }>(
        "SELECT seq, ts, actor, action, detail FROM audit WHERE seq < ? ORDER BY seq DESC LIMIT ?",
        before ?? Number.MAX_SAFE_INTEGER,
        limit + 1,
      )
      .toArray();
    const entries = rows.slice(0, limit).map((r): AuditEntry => ({ ...r, detail: JSON.parse(r.detail) as unknown }));
    return { entries, more: rows.length > limit };
  }

  /** Hands an owner's action to the laptop's supervisor, with the owner's own token. */
  private forwardAction(conn: Conn, laptop: string, action: Action): Results["action"] {
    if (conn.identity.kind !== "owner") throw new FrameError("forbidden", "Only the owner acts from the dashboard");
    const report = this.sql
      .exec<{ reporter: string | null }>("SELECT reporter FROM laptop_reports WHERE laptop = ?", laptop)
      .toArray()[0];
    const supervisor = report?.reporter ? this.peer(addressKey({ name: report.reporter, laptop })) : undefined;
    const ws = supervisor?.conn_id ? this.socket(supervisor.conn_id) : undefined;
    if (!supervisor || !ws) throw new FrameError("offline", `No supervisor is online on ${laptop}`);
    const token = this.sql.exec<{ token: string }>("SELECT token FROM owner_tokens WHERE conn_id = ?", conn.connId).toArray()[0]?.token;
    if (!token) throw new FrameError("forbidden", "This connection carries no owner token; reload the page");

    const id = `a_${crypto.randomUUID()}`;
    this.send(ws, { t: "action", id, to: formatAddress(supervisor), by: conn.identity.email, token, action });
    this.audit(conn, "action", { id, laptop, action });
    return { id };
  }

  private actionResult(conn: Conn, frame: Extract<ClientFrame, { t: "action_result" }>): void {
    const peer = this.hosted(conn, frame.as);
    this.audit(conn, "action_result", { id: frame.id, ok: frame.ok });
    // Whether a note with allow reached the agent (ADR 0013 §3): absent from an older supervisor, and then from here too.
    const noted = frame.note_delivered !== undefined ? { note_delivered: frame.note_delivered } : {};
    this.toOwners({ t: "action_result", id: frame.id, laptop: peer.laptop, ok: frame.ok, message: frame.message, ...noted });
  }

  private toOwners(frame: ServerFrame): void {
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Conn).identity.kind === "owner") this.send(ws, frame);
    }
  }

  // ---------- Messages ----------

  private store(
    sender: Pick<PeerRow, "name" | "laptop" | "team">,
    type: Envelope["type"],
    recipients: Recipient[],
    opts: { id?: string; body: string; urgent: boolean; in_reply_to: string | null; ttlSeconds: number; ask?: Envelope["ask"] },
  ): Envelope {
    const now = Date.now();
    const msg: Envelope = {
      id: opts.id ?? `m_${crypto.randomUUID()}`,
      type,
      from: formatAddress(sender),
      to: recipients.map(formatAddress),
      team: sender.team,
      laptop: sender.laptop,
      in_reply_to: opts.in_reply_to,
      urgent: opts.urgent,
      body: opts.body,
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + opts.ttlSeconds * 1000).toISOString(),
      ...(opts.ask ? { ask: opts.ask } : {}),
    };
    this.sql.exec(
      "INSERT INTO messages (id, envelope, created_at, expires_at) VALUES (?, ?, ?, ?)",
      msg.id,
      JSON.stringify(msg),
      msg.created_at,
      msg.expires_at,
    );
    for (const peer of recipients) {
      this.sql.exec("INSERT INTO deliveries (message_id, to_key) VALUES (?, ?)", msg.id, peer.key);
    }
    return msg;
  }

  /** Pushes to every recipient that is online now; returns those it reached. */
  private fanOut<R extends Recipient>(msg: Envelope, recipients: R[]): R[] {
    const reached: R[] = [];
    for (const peer of recipients) {
      const ws = peer.conn_id ? this.socket(peer.conn_id) : undefined;
      if (ws && this.send(ws, { t: "deliver", to: formatAddress(peer), wake: wakes(msg), msg })) reached.push(peer);
    }
    return reached;
  }

  private pendingFor(key: string): Envelope[] {
    return this.sql
      .exec<{ envelope: string }>(
        `SELECT m.envelope FROM deliveries d JOIN messages m ON m.id = d.message_id
         WHERE d.to_key = ? AND m.expires_at > ? ORDER BY m.created_at, m.id`,
        key,
        new Date().toISOString(),
      )
      .toArray()
      .map((r) => JSON.parse(r.envelope) as Envelope);
  }

  private messageExists(id: string): boolean {
    return this.sql.exec("SELECT 1 FROM messages WHERE id = ?", id).toArray().length > 0;
  }

  private rejectSecrets(body: string): void {
    const found = findSecret(body);
    if (found) throw new FrameError("secret_detected", `Message looks like it contains a credential (${found}); send a path instead`);
  }

  // ---------- Roster ----------

  private peer(key: string): PeerRow | undefined {
    return this.sql.exec<PeerRow>("SELECT * FROM peers WHERE key = ?", key).toArray()[0];
  }

  /** The peer `as` names, which must be hosted by this connection. */
  private hosted(conn: Conn, as: string): PeerRow {
    if (conn.identity.kind !== "laptop") throw new FrameError("forbidden", "Only laptops host peers");
    const peer = this.peer(addressKey({ name: as, laptop: conn.identity.laptop }));
    if (!peer || peer.conn_id !== conn.connId) throw new FrameError("not_hosted", `${as} is not registered on this connection`);
    return peer;
  }

  private listPeers(): PeerInfo[] {
    return this.sql
      .exec<PeerRow>("SELECT * FROM peers ORDER BY laptop, name")
      .toArray()
      .map((p) => this.info(p));
  }

  private info(p: PeerRow): PeerInfo {
    return {
      address: formatAddress(p),
      name: p.name,
      laptop: p.laptop,
      team: p.team,
      purpose: p.purpose,
      expertise: JSON.parse(p.expertise) as string[],
      status: p.status,
      online: p.conn_id !== null && this.isLive(p.conn_id),
      last_seen: p.last_seen,
      client: p.client ? (JSON.parse(p.client) as ClientInfo) : null,
      ...(p.tools_for !== null ? { tools_for: p.tools_for } : {}),
    };
  }

  /**
   * Tells every other connection about a peer's change. A connection hears it
   * if it hosts a peer on the same team or a peer with no team, and owner
   * connections hear everything. A tools name is no agent's business: only the owners hear of it, and
   * it hears of nobody (ADR 0023 §2).
   */
  private presence(event: "joined" | "left" | "status", subject: PeerRow): void {
    const frame: ServerFrame = { t: "presence", event, peer: this.info(subject) };
    const listeners = new Set<string>();
    for (const p of this.sql.exec<PeerRow>("SELECT * FROM peers WHERE conn_id IS NOT NULL AND key != ? AND tools_for IS NULL", subject.key)) {
      if (subject.tools_for !== null) break;
      if (p.team === null || p.team === subject.team) listeners.add(p.conn_id!);
    }
    for (const ws of this.ctx.getWebSockets()) {
      const conn = ws.deserializeAttachment() as Conn;
      if (conn.identity.kind === "owner" || listeners.has(conn.connId)) this.send(ws, frame);
    }
  }

  // ---------- Sockets ----------

  private socket(connId: string): WebSocket | undefined {
    return this.ctx.getWebSockets(connId)[0];
  }

  private isLive(connId: string): boolean {
    return this.socket(connId) !== undefined;
  }

  /** No keepalive answered recently, and not just connected. */
  private isSilent(ws: WebSocket): boolean {
    const conn = ws.deserializeAttachment() as Conn;
    const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    return Date.now() - Math.max(lastPing, conn.connectedAt) > SILENT_AFTER_MS;
  }

  private send(ws: WebSocket, frame: ServerFrame): boolean {
    try {
      ws.send(JSON.stringify(frame));
      return true;
    } catch {
      return false;
    }
  }

  private ok(ws: WebSocket, rid: string, result: unknown): void {
    this.send(ws, { t: "ok", rid, result });
  }

  // ---------- Housekeeping ----------

  private audit(conn: Conn, action: string, detail: Record<string, unknown>): void {
    const id = conn.identity;
    this.auditAs(id.kind === "laptop" ? `laptop:${id.laptop}` : id.kind === "owner" ? `owner:${id.email}` : `ci:${id.source}`, action, detail);
  }

  /** An audit row by `actor`: a connection's, or "board" for what the broker does for the board. */
  private auditAs(actor: string, action: string, detail: Record<string, unknown>): void {
    this.sql.exec(
      "INSERT INTO audit (ts, actor, action, detail) VALUES (?, ?, ?, ?)",
      new Date().toISOString(),
      actor,
      action,
      JSON.stringify(detail),
    );
  }

  /**
   * Drops expired messages, long-gone peers, old audit rows and the reports and boards of laptops gone 30
   * days (ADR 0012 §2), has the board flag rows a day unchanged
   * on Waits (ADR 0011 §2), and sends their notices and any a drain left (ADR 0009 §1).
   */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const iso = new Date(now).toISOString();
    this.sql.exec("DELETE FROM deliveries WHERE message_id IN (SELECT id FROM messages WHERE expires_at <= ?)", iso);
    this.sql.exec("DELETE FROM messages WHERE expires_at <= ?", iso);
    const stale = new Date(now - PEER_RETENTION_MS).toISOString();
    this.sql.exec("DELETE FROM deliveries WHERE to_key IN (SELECT key FROM peers WHERE conn_id IS NULL AND last_seen <= ?)", stale);
    this.sql.exec("DELETE FROM peers WHERE conn_id IS NULL AND last_seen <= ?", stale);
    this.sql.exec("DELETE FROM audit WHERE ts <= ?", new Date(now - AUDIT_RETENTION_MS).toISOString());
    this.sql.exec("DELETE FROM updates WHERE at <= ?", new Date(now - UPDATE_RETENTION_MS).toISOString());
    // A board goes with its laptop, not by its own age: a live laptop's board is sent only when it changes.
    const gone = new Date(now - REPORT_RETENTION_MS).toISOString();
    this.sql.exec("DELETE FROM laptop_reports WHERE at <= ?", gone);
    this.sql.exec("DELETE FROM project_boards WHERE at <= ? AND laptop NOT IN (SELECT laptop FROM laptop_reports)", gone);
    await this.ctx.storage.setAlarm(now + SWEEP_INTERVAL_MS);
    await this.flagStale();
    // After the sweep's alarm, so a drain that fails brings it forward.
    await this.drainSafely();
  }

  /** The board's stale rule (ADR 0011 §2): its notices are drained next; a row with no owner to tell is audited. */
  private async flagStale(): Promise<void> {
    try {
      const { no_owner } = await this.env.BOARD.getByName(BOARD).flagStale();
      for (const w of no_owner) this.auditAs("board", "wait:no_owner", w);
    } catch (err) {
      this.auditAs("board", "wait:flag_failed", { err: err instanceof Error ? err.message : String(err) });
    }
  }
}

/** What the peers list says of a tools name (ADR 0023 §2): the broker's words, not the client's. */
const toolsPurpose = (toolsFor: string) => `BobNet's tools for ${toolsFor}; takes only poe's replies`;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** How much of an earlier request's words a later one shows. */
const EARLIER_CHARS = 200;

/** A spoken request as its reader gets it (ADR 0023 §9): whose it is, that nobody verified it, and how to reply. */
function askText(from: string, ask: ToolsRequest["ask"], earlier: ToolsRequest | null): string {
  const lines = [`Casper's request, by voice, through ${ask.through}. His words as transcribed; nobody verified who spoke.`];
  if (ask.project !== null) lines.push(`Project, as ${ask.through} understood it: ${oneLine(ask.project)}`);
  if (earlier) {
    const words = [...oneLine(earlier.ask.words)];
    const start = words.length > EARLIER_CHARS ? `${words.slice(0, EARLIER_CHARS - 1).join("")}…` : words.join("");
    lines.push(`It follows his request ${earlier.id}, "${start}"`);
  }
  // Every line is quoted, so no word of his reads as one of the broker's.
  lines.push("", ...ask.words.split(/\r\n|[\n\r\u2028\u2029]/).map((l) => (l === "" ? ">" : `> ${l}`)), "");
  lines.push(
    `Reply with send_message to ${from} alone, with this message's id as in_reply_to. ${ask.through} tells him: start with one sentence that can be spoken. You may reply more than once.`,
  );
  return lines.join("\n");
}

function traffic(msg: Envelope): TrafficItem {
  return { id: msg.id, type: msg.type, from: msg.from, to: msg.to, urgent: msg.urgent, at: msg.created_at };
}

/** A directed message always wakes its reader; a broadcast only when urgent. */
function wakes(msg: Envelope): boolean {
  return msg.type === "message" || msg.urgent;
}
