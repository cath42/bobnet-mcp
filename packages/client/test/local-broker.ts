import { spawn } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { createInterface } from "node:readline";

// The real broker in a process of its own, and between it and its clients an edge or more: each stands in for Cloudflare
// Access, which turns a service token into a JWT, and for a network, which a test can cut or silence for those on it.

export interface LocalBroker {
  edge(): Promise<Edge>;
  stop(): Promise<void>;
}

export interface Edge {
  /** Its clients' ids are "owner", "mbp-1" and "mbp-2". */
  url: string;
  /** From now on nothing passes, and nothing closes either: an attempt opens and gets no answer. What was open stays dead for good. */
  silence(): void;
  /** What is sent still arrives; what the broker answers doesn't. */
  holdAnswers(): void;
  /** The network is back, for new connections. */
  heal(): void;
  /** Every connection drops, and new ones are refused until `heal`. */
  cut(): void;
}

export async function localBroker(): Promise<LocalBroker> {
  const child = spawn(process.execPath, [new URL("../../broker/tools/local-broker.mjs", import.meta.url).pathname], { stdio: ["pipe", "pipe", "inherit"] });
  const line = await new Promise<string>((resolve, reject) => {
    createInterface({ input: child.stdout }).once("line", resolve);
    child.once("exit", (code) => reject(new Error(`the local broker ended with ${code}`)));
  });
  const { port, jwts } = JSON.parse(line) as { port: number; jwts: Record<string, string> };

  const edges: Array<{ close(): void }> = [];
  return {
    edge: () => edgeTo(port, jwts, edges),
    async stop() {
      for (const e of edges) e.close();
      const gone = once(child, "exit");
      child.stdin.end();
      await gone;
    },
  };
}

async function edgeTo(port: number, jwts: Record<string, string>, edges: Array<{ close(): void }>): Promise<Edge> {
  let network: "up" | "silent" | "one-way" | "down" = "up";
  const open = new Set<{ client: Socket; dead: boolean; oneWay: boolean }>();
  const server = createServer((client) => {
    if (network === "down") return void client.destroy();
    const link = { client, dead: network === "silent", oneWay: network === "one-way" };
    open.add(link);
    const broker = connect(port, "127.0.0.1");
    let head = Buffer.alloc(0);
    let headDone = false;
    client.on("data", (data) => {
      if (link.dead) return;
      if (headDone) return void broker.write(data);
      head = Buffer.concat([head, data]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      headDone = true;
      const text = head.subarray(0, end).toString("latin1");
      const who = /^cf-access-client-id: *(\S+)/im.exec(text)?.[1] ?? "";
      const host = /^host: *(\S+)/im.exec(text)?.[1] ?? "";
      const kept = text.split("\r\n").filter((l) => !/^origin:/i.test(l)).join("\r\n");
      broker.write(`${kept}\r\ncf-access-jwt-assertion: ${jwts[who] ?? ""}\r\n${who === "owner" ? `origin: http://${host}\r\n` : ""}\r\n`, "latin1");
      broker.write(head.subarray(end + 4));
    });
    broker.on("data", (data) => void (link.dead || link.oneWay || client.write(data)));
    client.on("error", () => {}).on("close", () => {
      open.delete(link);
      // A dead network tells the broker nothing either.
      if (!link.dead) broker.destroy();
    });
    broker.on("error", () => {}).on("close", () => void (link.dead || link.oneWay || client.destroy()));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const drop = () => {
    for (const l of open) l.client.destroy();
  };
  edges.push({
    close() {
      drop();
      server.close();
    },
  });
  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/v1/ws`,
    silence() {
      network = "silent";
      for (const l of open) l.dead = true;
    },
    holdAnswers() {
      network = "one-way";
      for (const l of open) l.oneWay = true;
    },
    heal() {
      network = "up";
    },
    cut() {
      network = "down";
      drop();
    },
  };
}
