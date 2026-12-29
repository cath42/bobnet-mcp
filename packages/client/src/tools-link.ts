import type { BoardOpInput, ClientInfo } from "@bobnet/protocol";
import type { ClientConfig } from "./config.ts";
import { BrokerConnection, BrokerError, type ConnectionOptions } from "./connection.ts";
import type { Logger } from "./log.ts";
import type { BoardOpFn } from "./voice-reads.ts";
import { ANSWER_WITHIN_MS, AwayError } from "./voice-tools.ts";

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
  readonly op = (async (op: BoardOpInput, key?: string): Promise<unknown> => {
    const until = Date.now() + ANSWER_WITHIN_MS;
    while (this.state === "joining" && Date.now() < until) await this.nextState(until - Date.now());
    if (this.state !== "joined") throw new AwayError(this.state === "joining" ? "offline" : this.state);
    const connection = this.connection!;
    try {
      return await connection.boardOp(this.name, op, undefined, Math.max(0, until - Date.now()), key);
    } catch (err) {
      // After a reconnect the name wasn't given back: another program took it, or the broker was too slow.
      if (err instanceof BrokerError && err.code === "not_hosted") throw new AwayError(connection.heldBack(this.name) === "name_in_use" ? "name_taken" : "offline");
      throw err;
    }
  }) as BoardOpFn;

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
      // poe's replies come here (BOB-452). Until then they aren't acked, so the broker keeps them.
      onPush: () => {},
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
