#!/usr/bin/env node
// BobNet's tools for a voice agent, as an MCP server that the agent starts (ADR 0023): `tools.ts --for Guppy`.
// It joins BobNet as guppy-tools; stdout has nothing but MCP, and stderr never a question, an answer or a credential.
// Its path in a release, through `current`, is part of the contract (architecture/bob365/tool-contract.md): don't move it.
import { realpathSync } from "node:fs";
import { parseArgs } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import ownPackage from "../package.json" with { type: "json" };
import { loadConfigLater } from "./config.ts";
import { createLogger } from "./log.ts";
import { ToolsLink, toolsName } from "./tools-link.ts";
import { serveVoiceTools } from "./voice-tools.ts";

/** How often it looks whether `current` leads to another release. */
const RELEASE_EVERY_MS = 60_000;
/** After that, how often whether the last call has ended. */
const IDLE_EVERY_MS = 250;

const log = createLogger();

const agent = (() => {
  try {
    return parseArgs({ options: { for: { type: "string" } } }).values.for;
  } catch {
    return undefined;
  }
})();
// With "-tools" it must still be a name: 32 characters.
if (!agent || !/^[A-Za-z][A-Za-z0-9_-]{0,25}$/.test(agent)) {
  log.error("usage: tools.ts --for <agent>, a name of at most 26 letters, digits, - or _");
  process.exit(2);
}

const ending = new AbortController();
const link = new ToolsLink({ agent, settings: () => loadConfigLater(process.env, ending.signal), client: { package: ownPackage.name, version: ownPackage.version }, log });

const end = (why: string): never => {
  log.info("ending", { why });
  ending.abort();
  link.stop();
  process.exit(0);
};

let calls = 0;
const server = new McpServer({ name: "bobnet", version: ownPackage.version });
serveVoiceTools(server, { agent, name: toolsName(agent), op: link.op, ask: link.ask, replies: link.replies, log }, async (call) => {
  calls++;
  try {
    return await call();
  } finally {
    // The answer is written after this returns, so the call has ended a turn later.
    setImmediate(() => calls--);
  }
});

// The settings are read, and the Keychain asked, only once somebody is there to use it.
server.server.oninitialized = () => void link.start();
server.server.onclose = () => end("the transport closed");

// Whoever started it has gone, or is done with it: whatever is running ends too.
process.stdin.on("end", () => end("stdin closed"));
process.stdin.on("close", () => end("stdin closed"));
process.stdout.on("error", () => end("stdout closed"));
process.on("SIGTERM", () => end("SIGTERM"));
process.on("SIGINT", () => end("SIGINT"));

// An upgrade moves `current` to another release: this program ends when no call is running, and whoever started it starts the new one.
// argv has the path as it was given, with the link in it.
const started = process.argv[1]!;
const release = realpathSync(started);
const watch = setInterval(() => {
  let now: string;
  try {
    now = realpathSync(started);
  } catch {
    return; // The link is being moved.
  }
  if (now === release) return;
  clearInterval(watch);
  setInterval(() => {
    if (calls === 0 && process.stdout.writableLength === 0) end("another release");
  }, IDLE_EVERY_MS);
}, RELEASE_EVERY_MS);

await server.connect(new StdioServerTransport());
