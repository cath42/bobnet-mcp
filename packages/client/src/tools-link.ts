import type { BoardOpInput, ClientInfo, ToolsAskResult } from "@bobnet/protocol";
import type { ClientConfig } from "./config.ts";
import { BrokerConnection, BrokerError, type ConnectionOptions } from "./connection.ts";
import type { Logger } from "./log.ts";
import { Replies, type WaitingReply } from "./replies.ts";
import type { BoardOpFn } from "./voice-reads.ts";
import { ANSWER_WITHIN_MS, type AskPoe, AwayError } from "./voice-tools.ts";

/** A name that is taken, or a registration that failed, is tried again this soon: the broker gives a silent holder 90 s. */
const JOIN_AGAIN_MS = 5_000;
/** A broker older than the tools is asked again this soon: rarely, since it tells every agent of the name's coming and going. */
const OLD_BROKER_AGAIN_MS = 10 * 60_000;

/** The name the tools run under for an agent, "Guppy" → "guppy-tools" (ADR 0023 §2). */
export const toolsName = (agent: string): string => `${agent.toLowerCase()}-tools`;

export interface ToolsLinkOptions {
  agent: string;
  /** This Mac's settings, read once at `start`. */
  settings: () => Promise<Pick<ClientConfig, "url" | "credentials">>;
  client: Omit<ClientInfo, "protocol">;
  log: Logger;
  WebSocketImpl?: ConnectionOptions["WebSocketImpl"];
}

/**
 * The tools program's connection to BobNet, as `<agent>-tools` (ADR 0023 §1, §2). It comes up by itself and comes
 * back by itself; until then `op` says why there is none, at the latest when a call must answer.
 */
export class ToolsLink {
  readonly name: string;
  private readonly opts: ToolsLinkOptions;
  private connection: BrokerConnection | null = null;
  /** `joining` until the broker took the name; then the connection itself keeps it. */
  private state: "joining" | "joined" | "name_taken" | "settings" | "not_supported" = "joining";
  private readonly poeReplies = new Replies();
  private readonly changed = new Set<() => void>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(opts: ToolsLinkOptions) {
    this.opts = opts;
    this.name = toolsName(opts.agent);
  }

  async start(): Promise<void> {
    let settings: Awaited<ReturnType<ToolsLinkOptions["settings"]>>;
    try {
      settings = await this.opts.settings();
    } catch (err) {
      if (this.stopped) return;
      this.opts.log.error("settings", { err: (err as Error).message });
      return this.become("settings");
    }
    if (!this.stopped) this.connect(settings);
  }

  /** Closes the connection, and never deregisters: that would drop the replies that wait for the name (ADR 0023 §1). */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.connection?.stop();
  }

  /** One board operation as the tools' name, within the time a call has. */
  readonly op = ((op: BoardOpInput, key?: string): Promise<unknown> => this.within((c, ms) => c.boardOp(this.name, op, undefined, ms, key))) as BoardOpFn;

  /** One request to poe, sent again after a drop: the broker knows it by its id (ADR 0023 §9). */
  readonly ask = (request: AskPoe): Promise<ToolsAskResult> => this.within((c, ms) => c.requestResent<ToolsAskResult>({ t: "tools_ask", as: this.name, ...request }, ms));

  /**
   * poe's replies that wait, without those he was told, which are acked here and nowhere else. It asks nobody and
   * waits for nothing. An ack isn't answered: one that is lost is sent again when the broker brings the reply again.
   */
  readonly replies = (told: readonly string[]): WaitingReply[] => {
    if (this.state !== "joined") throw this.away();
    const connection = this.connection!;
    if (!connection.connected || connection.heldBack(this.name) !== null) throw this.lost(connection);
    const ids = this.poeReplies.tell(told);
    if (ids.length > 0) {
      connection.sendRaw({ t: "ack", as: this.name, ids });
      this.opts.log.info("replies told", { count: ids.length });
    }
    return this.poeReplies.list(Date.now());
  };

  private async within<R>(run: (connection: BrokerConnection, ms: number) => Promise<R>): Promise<R> {
    const until = Date.now() + ANSWER_WITHIN_MS;
    while (this.state === "joining" && Date.now() < until) await this.nextState(until - Date.now());
    if (this.state !== "joined") throw this.away();
    const connection = this.connection!;
    try {
      return await run(connection, Math.max(0, until - Date.now()));
    } catch (err) {
      // After a reconnect the name wasn't given back: another program took it, or the broker was too slow.
      if (err instanceof BrokerError && err.code === "not_hosted") throw this.lost(connection);
      throw err;
    }
  }

  private away(): AwayError {
    return new AwayError(this.state === "joining" || this.state === "joined" ? "offline" : this.state);
  }

  /** It had joined, and the broker doesn't have the name now. */
  private lost(connection: BrokerConnection): AwayError {
    return new AwayError(connection.heldBack(this.name) === "name_in_use" ? "name_taken" : "offline");
  }

  private become(state: ToolsLink["state"]): void {
    if (state !== this.state) this.opts.log.info("link", { state });
    this.state = state;
    for (const f of [...this.changed]) f();
  }

  private nextState(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.changed.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.changed.add(done);
    });
  }

  private connect(settings: Pick<ClientConfig, "url" | "credentials">): void {
    if (this.stopped) return;
    let old = false;
    const connection: BrokerConnection = new BrokerConnection({
      ...settings,
      log: this.opts.log,
      client: this.opts.client,
      onPush: (frame) => {
        if (frame.t !== "deliver") return;
        const { id } = frame.msg;
        const what = this.poeReplies.receive(frame.msg);
        if (what === "new") this.opts.log.info("a reply came", { id });
        else if (what === "other") this.opts.log.warn("a message that is no reply to a request", { id });
        // At a reconnect it can come before the connection counts as ready, which drops an ack: a turn later it is.
        else if (what === "told") setImmediate(() => connection.sendRaw({ t: "ack", as: this.name, ids: [id] }));
      },
      onRegistered: (_, reply) => {
        if (reply.tools_for !== undefined || old) return;
        // A broker that doesn't know `tools_for` made it an ordinary agent, which it must not be: leave, and look again later.
        old = true;
        connection.stop();
        this.become("not_supported");
        this.later(() => {
          this.become("joining");
          this.connect(settings);
        }, OLD_BROKER_AGAIN_MS);
      },
      ...(this.opts.WebSocketImpl ? { WebSocketImpl: this.opts.WebSocketImpl } : {}),
    });
    this.connection = connection;
    try {
      connection.start();
    } catch (err) {
      // A URL that can't be one.
      this.opts.log.error("settings", { err: (err as Error).name });
      return this.become("settings");
    }
    const join = (): void => {
      connection.register({ name: this.name, tools_for: this.opts.agent }).then(
        () => {
          if (!old && !this.stopped) this.become("joined");
        },
        (err: unknown) => {
          if (old || this.stopped) return;
          const code = err instanceof BrokerError ? err.code : "failed";
          this.become(code === "name_in_use" ? "name_taken" : "joining");
          this.opts.log.warn("not joined; trying again", { code });
          this.later(join, JOIN_AGAIN_MS);
        },
      );
    };
    join();
  }

  private later(f: () => void, ms: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(f, ms);
    this.timer.unref();
  }
}
