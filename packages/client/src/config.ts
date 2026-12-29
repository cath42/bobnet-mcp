import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

// Laptop settings live in ~/.config/bobnet/config.json:
//   { "url": "wss://…/v1/ws",
//     "keychain": { "clientId": "bobnet-mbp-1-client-id", "clientSecret": "bobnet-mbp-1-client-secret" } }
// The Access service-token credentials come from BOBNET_ACCESS_CLIENT_ID and
// BOBNET_ACCESS_CLIENT_SECRET when set, otherwise from the named macOS
// Keychain items (account "bobnet"). They are never logged.

export interface Credentials {
  clientId: string;
  clientSecret: string;
}

export interface Identity {
  name: string;
  team?: string;
  purpose?: string;
  expertise?: string[];
  /** This name is its laptop's supervisor (the supervisor's own name only). */
  supervisor?: true;
  /** The supervisor's projects on the board service, the only ones it reports CI runs for (ADR 0001 §10). */
  projects?: string[];
  /** This name only runs BobNet's tools for the agent named here, as it is shown (ADR 0023 §2). */
  tools_for?: string;
}

export interface ClientConfig {
  url: string;
  credentials: Credentials;
  /** Registered automatically at startup when BOBNET_NAME is set. */
  identity: Identity | null;
}

interface FileConfig {
  url?: string;
  keychain?: { clientId?: string; clientSecret?: string };
}

const KEYCHAIN_ACCOUNT = "bobnet";

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return env["BOBNET_CONFIG"] ?? join(homedir(), ".config", "bobnet", "config.json");
}

function readFileConfig(path: string): FileConfig {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as FileConfig;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new Error(`Cannot read ${path}: ${(err as Error).message}`);
  }
}

const keychainArgs = (service: string) => ["find-generic-password", "-a", KEYCHAIN_ACCOUNT, "-s", service, "-w"];
const notFound = (service: string) => new Error(`Keychain item ${KEYCHAIN_ACCOUNT}/${service} not found`);

function keychain(service: string): string {
  try {
    return execFileSync("security", keychainArgs(service), {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    throw notFound(service);
  }
}

/** The same item, without holding up the process while macOS asks Casper for it. */
async function keychainLater(service: string, signal?: AbortSignal): Promise<string> {
  try {
    return (await promisify(execFile)("security", keychainArgs(service), { encoding: "utf8", ...(signal ? { signal } : {}) })).stdout.trim();
  } catch {
    throw notFound(service);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ClientConfig {
  const { url, identity, credentials, items } = readSettings(env);
  return { url, credentials: credentials ?? { clientId: keychain(items.clientId), clientSecret: keychain(items.clientSecret) }, identity };
}

/** As `loadConfig`, for a program that must go on answering while the Keychain waits for Casper (ADR 0023 §1). */
export async function loadConfigLater(env: NodeJS.ProcessEnv = process.env, signal?: AbortSignal): Promise<ClientConfig> {
  const { url, identity, credentials, items } = readSettings(env);
  return { url, credentials: credentials ?? { clientId: await keychainLater(items.clientId, signal), clientSecret: await keychainLater(items.clientSecret, signal) }, identity };
}

/** Everything but the Keychain: the credentials from the environment, or the names of their items. */
function readSettings(env: NodeJS.ProcessEnv): Pick<ClientConfig, "url" | "identity"> & ({ credentials: Credentials; items?: never } | { credentials: null; items: Credentials }) {
  const file = readFileConfig(configPath(env));
  const url = env["BOBNET_URL"] ?? file.url;
  if (!url) throw new Error(`No broker URL: set BOBNET_URL or "url" in ${configPath(env)}`);

  const fromEnv = env["BOBNET_ACCESS_CLIENT_ID"] && env["BOBNET_ACCESS_CLIENT_SECRET"];
  const items = file.keychain;
  if (!fromEnv && !(items?.clientId && items.clientSecret)) {
    throw new Error(`No Access credentials: set BOBNET_ACCESS_CLIENT_ID/SECRET or "keychain" in ${configPath(env)}`);
  }

  const name = env["BOBNET_NAME"];
  const identity: Identity | null = name
    ? {
        name,
        ...(env["BOBNET_TEAM"] ? { team: env["BOBNET_TEAM"] } : {}),
        ...(env["BOBNET_PURPOSE"] ? { purpose: env["BOBNET_PURPOSE"] } : {}),
        ...(env["BOBNET_EXPERTISE"]
          ? { expertise: env["BOBNET_EXPERTISE"].split(",").map((s) => s.trim()).filter(Boolean) }
          : {}),
      }
    : null;

  if (fromEnv) return { url, identity, credentials: { clientId: env["BOBNET_ACCESS_CLIENT_ID"]!, clientSecret: env["BOBNET_ACCESS_CLIENT_SECRET"]! } };
  return { url, identity, credentials: null, items: { clientId: items!.clientId!, clientSecret: items!.clientSecret! } };
}
