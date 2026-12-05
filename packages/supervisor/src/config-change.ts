import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_FILE_MAX, type ConfigRestart, type ConfigRuling, type ConfigStep, findSecret } from "@bobnet/protocol";
import { type Document, isMap, isScalar, isSeq, parseDocument, type YAMLMap } from "yaml";
import type { z } from "zod";
import { preflightConfigs } from "./check.ts";
import { SupervisorFile } from "./config.ts";

// A change to this laptop's supervisor.yaml (ADR 0021; BOB-158 design-A §2-§5), up to its reply: the
// patch or whole file applied to the current text, every check run on the result, and the new text
// staged beside the file with a marker at `waiting`. Nothing here writes supervisor.yaml itself: the
// switch, the restart, the trial start and the rollback are config-restart.ts's. Everything lives in the config
// folder, which the builtin guard denies every worker (policy.ts, builtin:supervisor).

/** Who may change a key (design-A §5), lowest first: the highest class among a change's keys wins. */
export const KEY_CLASSES = ["poe", "casper", "hand"] as const;
export type KeyClass = (typeof KEY_CLASSES)[number];

/**
 * Every key of supervisor.yaml by its schema path (`*` for a map key), with its class (design-A §5).
 * An entry covers everything under it. `hand`: the laptop's identity and trust roots, never by this op.
 * `casper`: who may act here, how a worker is contained, a command run outside the sandbox, or a
 * credential; only with his ruling. `poe`: tuning. A test walks SupervisorFile and fails on a leaf
 * this table doesn't reach, so a new key can't land as poe's by default.
 */
export const KEY_CLASS: Readonly<Record<string, KeyClass>> = {
  // The laptop's identity on BobNet and its trust roots: a mistake here the op could not undo.
  name: "hand",
  orchestrator: "hand",
  team: "hand",
  state_dir: "hand",
  upgrade: "hand",
  "remote.*.upgrade": "hand",
  "remote.*.config": "hand",
  // Who may act here, and the sandbox's own widening.
  "remote.*.spawn": "casper",
  "remote.*.cleanup": "casper",
  "remote.*.land": "casper",
  sandbox_write: "casper",
  // Tuning.
  concurrency: "poe",
  stall_minutes: "poe",
  tool_stall_minutes: "poe",
  request_timeout_minutes: "poe",
  mcp_port: "hand",
  run_slots: "poe",
  land_hosts: "poe",
  land_room_load: "poe",
  usage_hold_at: "poe",
  consult_timeout_minutes: "poe",
  consult_model: "poe",
  consult_effort: "poe",
  remote_control: "poe",
  cleanup: "poe",
  board_backup: "poe",
  // A project: where it is, how its workers are contained, what runs outside the sandbox, its credentials.
  "projects.*.path": "casper",
  "projects.*.sandbox": "casper",
  "projects.*.sandbox_localhost": "casper",
  "projects.*.permission_mode": "casper",
  "projects.*.orchestrator": "casper",
  "projects.*.env": "casper",
  "projects.*.runs": "casper",
  // Narrowed to poe, a value at a time, by envClass (ADR 0021, amendment BOB-336); the table alone says casper.
  "projects.*.runs.*.env": "casper",
  "projects.*.land.command": "casper",
  "projects.*.land.env_command": "casper",
  "projects.*.land.requires_env": "casper",
  "projects.*.land.prepare": "casper",
  // What the cleanup removes, `runner` folders outside the repository among it: not in §5's table, so Casper's.
  "projects.*.cleanup": "casper",
  "projects.*.priority": "poe",
  "projects.*.model": "poe",
  "projects.*.effort": "poe",
  "projects.*.models": "poe",
  "projects.*.max_effort": "poe",
  "projects.*.team": "poe",
  "projects.*.orchestrator_dir": "poe",
  "projects.*.memory_dir": "poe",
  "projects.*.remote_control": "poe",
  "projects.*.land.timeout_minutes": "poe",
  "projects.*.land.held_exit": "poe",
  "projects.*.land.flaky_exit": "poe",
  "projects.*.land.target": "poe",
  "projects.*.land.linux": "poe",
  "projects.*.rebase": "poe",
  "projects.*.hold_file": "poe",
  "projects.*.backlog": "poe",
  "projects.*.board": "poe",
  "projects.*.consult": "poe",
  // A role: the same, and what it may use.
  "projects.*.roles.*.dir": "casper",
  "projects.*.roles.*.sandbox": "casper",
  "projects.*.roles.*.sandbox_localhost": "casper",
  "projects.*.roles.*.permission_mode": "casper",
  "projects.*.roles.*.write_roots": "casper",
  "projects.*.roles.*.tools": "casper",
  "projects.*.roles.*.allowed_tools": "casper",
  "projects.*.roles.*.disallowed_tools": "casper",
  "projects.*.roles.*.mcp": "casper",
  "projects.*.roles.*.env": "casper",
  "projects.*.roles.*.lead": "casper",
  "projects.*.roles.*.name": "casper",
  "projects.*.roles.*.purpose": "poe",
  "projects.*.roles.*.model": "poe",
  "projects.*.roles.*.effort": "poe",
  "projects.*.roles.*.models": "poe",
  "projects.*.roles.*.max_effort": "poe",
  "projects.*.roles.*.memory_dir": "poe",
  "projects.*.roles.*.remote_control": "poe",
};

type Key = string | number;

/** A zod schema's definition, read as the walk needs it (zod 4's `_zod.def`). */
type Def = { type: string; shape?: Record<string, z.ZodType>; valueType?: z.ZodType; innerType?: z.ZodType; in?: z.ZodType };
const def = (s: z.ZodType) => (s as unknown as { _zod: { def: Def } })._zod.def;
const WRAPPERS = new Set(["optional", "nullable", "default", "prefault", "readonly", "catch", "nonoptional"]);

/** A schema with its wrappers taken off: an object, a record, or a leaf. */
function bare(s: z.ZodType): Def {
  let d = def(s);
  while (WRAPPERS.has(d.type) || d.type === "pipe") d = def(d.type === "pipe" ? d.in! : d.innerType!);
  return d;
}

/** Every leaf of supervisor.yaml's schema, by its schema path: what the class table must reach. */
export function schemaLeaves(schema: z.ZodType = SupervisorFile): string[] {
  const out: string[] = [];
  const walk = (s: z.ZodType, at: string[]) => {
    const d = bare(s);
    if (d.type === "object") for (const [k, v] of Object.entries(d.shape!)) walk(v, [...at, k]);
    else if (d.type === "record") walk(d.valueType!, [...at, "*"]);
    else out.push(at.join("."));
  };
  walk(schema, []);
  return out;
}

/**
 * A path in the file as its schema path: a map key as `*`, and what is inside a leaf (a list, a union)
 * cut at the leaf. Null for a key the schema doesn't have, which this release would drop unread.
 */
export function schemaPath(path: Key[], schema: z.ZodType = SupervisorFile): string | null {
  const at: string[] = [];
  let s = schema;
  for (const k of path) {
    const d = bare(s);
    if (d.type === "object") {
      if (typeof k !== "string" || !Object.hasOwn(d.shape!, k)) return null;
      at.push(k);
      s = d.shape![k]!;
    } else if (d.type === "record") {
      at.push("*");
      s = d.valueType!;
    } else break;
  }
  return at.join(".");
}

const rank = (c: KeyClass) => KEY_CLASSES.indexOf(c);
const highest = (cs: KeyClass[]): KeyClass | null => (cs.length ? cs.reduce((a, b) => (rank(b) > rank(a) ? b : a)) : null);

/**
 * A schema path's class: the nearest table entry at or above it; for a path above every entry (a whole
 * remote entry, say), the highest class under it. Null when the table reaches it nowhere.
 */
export function keyClass(schemaPathOf: string): KeyClass | null {
  const segs = schemaPathOf ? schemaPathOf.split(".") : [];
  for (let n = segs.length; n > 0; n--) {
    const c = KEY_CLASS[segs.slice(0, n).join(".")];
    if (c) return c;
  }
  const prefix = segs.length ? `${schemaPathOf}.` : "";
  return highest(Object.entries(KEY_CLASS).filter(([k]) => k.startsWith(prefix)).map(([, c]) => c));
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Each path whose value differs between two parsed files, as the file says it (before zod's defaults):
 * maps compared key by key, anything else (a list, a scalar) whole. An empty map added or removed is
 * a change at its own path.
 */
export function changedPaths(a: unknown, b: unknown, at: Key[] = []): Key[][] {
  if (isObject(a) || isObject(b)) {
    const x = isObject(a) ? a : {};
    const y = isObject(b) ? b : {};
    const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])];
    const inner = keys.flatMap((k) => changedPaths(x[k], y[k], [...at, k]));
    if (inner.length === 0 && isObject(a) !== isObject(b) && at.length) return [at];
    return inner;
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [at];
}

// ---------- An env value without a secret is poe's (ADR 0021, amendment BOB-336) ----------

/** The leaves classify narrows: an env value, judged by envClass. Nothing else narrows. */
export const ENV_PATHS: readonly string[] = ["projects.*.env.*", "projects.*.roles.*.env.*", "projects.*.runs.*.env.*"];
/** The env maps themselves: one added or removed empty is poe's. */
const ENV_MAPS = new Set(ENV_PATHS.map((p) => p.slice(0, -2)));

/**
 * A part of an env name that makes it Casper's, in any case, anywhere in it: a substring, so KEYBOARD is
 * his too (over-matching costs one question, under-matching a credential). Adding one is anyone's; removing one is Casper's.
 */
export const SECRET_NAME_PARTS = ["KEY", "TOKEN", "SECRET", "PASS", "PWD", "CRED", "AUTH", "PRIVATE", "COOKIE", "SESSION", "DSN", "CERT", "SALT", "SIGN", "BEARER", "JWT"] as const;
/**
 * An env name that can execute, as a run's command can (amendment §7): exactly one of NAMES, or starting
 * with a PREFIX, or ending with a SUFFIX, in any case. Adding one is anyone's; removing one is Casper's.
 */
export const EXEC_NAMES = {
  names: ["PATH", "ENV", "BASH_ENV", "NODE_OPTIONS", "NODE_PATH", "PYTHONPATH", "PYTHONSTARTUP", "PERL5OPT", "RUBYOPT", "JAVA_TOOL_OPTIONS", "SHELL", "EDITOR", "VISUAL", "PROMPT_COMMAND"],
  prefixes: ["LD_", "DYLD_", "GIT_", "NPM_CONFIG_"],
  suffixes: ["_PROXY", "_COMMAND"],
} as const;
const ENV_VALUE_MAX = 256;
// A part, then the rest of its word, then = or : (`?password=x`, `token: x`).
const ASSIGNMENT = new RegExp(`(${SECRET_NAME_PARTS.join("|")})\\w*[=:]`, "i");
const AUTH_SCHEME = /^(Basic|Bearer) /i;
const USERINFO = /:\/\/[^/\s@]*@/;
const TOKEN_RUN = /[A-Za-z0-9+/=_-]{20,}/g;

/** An env value's class, and for casper the first check that failed: it names the check, never the value. */
export type EnvVerdict = { class: "poe" } | { class: "casper"; reason: string };

/**
 * One value's check (amendment §1, §7): a string, one line, at most 256 characters, no secret's shape, no
 * secret part assigned, no auth scheme, no URL userinfo, no token-like run.
 */
function envValueReason(name: string, v: unknown): string | null {
  if (typeof v !== "string") return "value:not-a-string";
  if (/[\r\n]/.test(v)) return "value:multiline";
  if (v.length > ENV_VALUE_MAX) return "value:long";
  if (ASSIGNMENT.test(v)) return "value:assignment";
  if (AUTH_SCHEME.test(v)) return "value:auth-scheme";
  const found = findSecret(v) ?? findSecret(`${name}=${v}`);
  if (found) return `value:${found}`;
  if (USERINFO.test(v)) return "value:userinfo";
  for (const m of v.matchAll(TOKEN_RUN)) if (/[A-Za-z]/.test(m[0]) && /[0-9]/.test(m[0])) return "value:token-run";
  return null;
}

/**
 * An env key's class (amendment §1, §2, §7), fail-closed: poe only when its name (no secret part, no exec name) and every value given (the old,
 * the new, or the one there is) pass; else casper, with the first reason that failed.
 */
export function envClass(name: string, ...values: unknown[]): EnvVerdict {
  const upper = name.toUpperCase();
  const part = SECRET_NAME_PARTS.find((p) => upper.includes(p));
  if (part) return { class: "casper", reason: `name:${part}` };
  const exec = EXEC_NAMES.names.some((n) => upper === n) || EXEC_NAMES.prefixes.some((p) => upper.startsWith(p)) || EXEC_NAMES.suffixes.some((x) => upper.endsWith(x));
  if (exec) return { class: "casper", reason: "name:exec" };
  for (const v of values) {
    const reason = envValueReason(name, v);
    if (reason) return { class: "casper", reason };
  }
  return { class: "poe" };
}

/** A changed env key as the audit records it (amendment §5): never its value. */
export interface EnvEntry {
  path: string;
  class: "poe" | "casper";
  reason?: string;
}

/** What a change touches, by class: each changed path as dotted text; `unknown` the keys no schema has; `env` each changed env key. */
export interface Classified {
  class: KeyClass;
  keys: Record<KeyClass, string[]>;
  unknown: string[];
  env: EnvEntry[];
}

const valueAt = (file: unknown, path: Key[]): unknown => path.reduce<unknown>((v, k) => (isObject(v) ? v[k as string] : undefined), file);
const emptyOrAbsent = (v: unknown) => v === undefined || (isObject(v) && Object.keys(v).length === 0);

/**
 * The class of each path changed between two parsed files (before zod's defaults), and the highest (poe
 * when only comments changed). A leaf at an ENV_PATHS path is narrowed to envClass of its name and the
 * values on either side; an env map added or removed empty is poe; everything else is the table's.
 */
export function classify(a: unknown, b: unknown): Classified {
  const keys: Record<KeyClass, string[]> = { poe: [], casper: [], hand: [] };
  const unknown: string[] = [];
  const env: EnvEntry[] = [];
  for (const p of changedPaths(a, b)) {
    const text = p.join(".");
    const s = schemaPath(p);
    let c = s === null ? null : keyClass(s);
    // Only the env key itself narrows: a path below it (a map value) keeps the table's class.
    if (s !== null && ENV_PATHS.includes(s) && p.length === s.split(".").length) {
      const values = [valueAt(a, p), valueAt(b, p)].filter((v) => v !== undefined);
      const v = envClass(String(p.at(-1)), ...values);
      env.push({ path: text, ...v });
      c = v.class;
    } else if (s !== null && ENV_MAPS.has(s) && emptyOrAbsent(valueAt(a, p)) && emptyOrAbsent(valueAt(b, p))) c = "poe";
    if (c === null) unknown.push(text);
    else keys[c].push(text);
  }
  return { class: highest(KEY_CLASSES.filter((c) => keys[c].length > 0)) ?? "poe", keys, unknown, env };
}

// ---------- Credentials stay home (design-A §2.3) ----------

/** What config_show puts in place of an env value, and what a whole file may send to keep the current one. */
export const REDACTED = "<redacted>";

/** Each `env:` map in a document, with its path: a key named env whose value is a map. */
function envMaps(doc: Document): Array<{ path: Key[]; map: YAMLMap }> {
  const out: Array<{ path: Key[]; map: YAMLMap }> = [];
  const walk = (node: unknown, at: Key[]) => {
    if (isMap(node)) {
      for (const pair of node.items) {
        const k = isScalar(pair.key) ? pair.key.value : pair.key;
        if (typeof k !== "string" && typeof k !== "number") continue;
        if (k === "env" && isMap(pair.value)) out.push({ path: [...at, k], map: pair.value });
        else walk(pair.value, [...at, k]);
      }
    } else if (isSeq(node)) node.items.forEach((n, i) => walk(n, [...at, i]));
  };
  walk(doc.contents, []);
  return out;
}

/**
 * The text with every env value envClass makes Casper's replaced by REDACTED, and a poe one shown as it is
 * (amendment §4): poe sees what he may change, and nothing he may not. Comments and order as they were.
 */
export function redact(text: string): string {
  const doc = parseDocument(text);
  if (doc.errors.length) return `# ${REDACTED}: the file doesn't parse as YAML, so none of it is shown\n`;
  for (const { map } of envMaps(doc)) {
    for (const pair of map.items) {
      const key = isScalar(pair.key) ? pair.key.value : pair.key;
      // An anchored value is redacted too: an alias under a secret name would show it under a plain one.
      const plain = isScalar(pair.value) && !pair.value.anchor && (typeof key === "string" || typeof key === "number") && envClass(String(key), pair.value.value).class === "poe";
      if (!plain) pair.value = doc.createNode(REDACTED);
    }
  }
  return doc.toString();
}

/**
 * An env value that is exactly REDACTED takes the current file's value at the same path, so a shown
 * file comes back without a secret on the wire. One the current file has no value for is a problem.
 */
function restoreRedacted(doc: Document, current: Document): string[] {
  const problems: string[] = [];
  for (const { path, map } of envMaps(doc)) {
    for (const pair of map.items) {
      if (!isScalar(pair.value) || pair.value.value !== REDACTED) continue;
      const key = isScalar(pair.key) ? pair.key.value : pair.key;
      const was = current.getIn([...path, key as Key]);
      if (typeof was === "string") pair.value = doc.createNode(was);
      else problems.push(`${[...path, key].join(".")} is ${REDACTED}, and the current file has no value there to keep`);
    }
  }
  return problems;
}

// ---------- The change itself (design-A §2.3) ----------

/** A step's path through the document: maps made as needed; a list index at most its length (one past appends); never through a scalar. */
function stepProblem(doc: Document, step: ConfigStep): string | null {
  const path = step.path;
  const name = path.join(".");
  for (let i = 0; i < path.length; i++) {
    const node = i === 0 ? doc.contents : doc.getIn(path.slice(0, i), true);
    const k = path[i]!;
    const at = path.slice(0, i).join(".") || "the top";
    if (node === undefined || node === null) {
      if (typeof k === "number") return `${name}: no list at ${at} to index`;
      return "unset" in step ? `${name}: nothing there to unset` : null;
    }
    if (isSeq(node)) {
      if (typeof k !== "number") return `${name}: ${at} is a list, indexed by number, not "${k}"`;
      const last = i === path.length - 1;
      const max = last && "set" in step ? node.items.length : node.items.length - 1;
      if (k > max) return `${name}: index ${k} is past the end of ${at} (${node.items.length} long)`;
    } else if (isMap(node)) {
      if (typeof k !== "string") return `${name}: ${at} is a map, keyed by name, not ${k}`;
    } else return `${name}: ${at} is a value, not a map or a list`;
  }
  if ("unset" in step && !doc.hasIn(path)) return `${name}: nothing there to unset`;
  return null;
}

/** The text after the patch, as `parseDocument` edits it (so comments stay), or each step's problem. */
export function applyPatch(text: string, steps: ConfigStep[]): { text: string } | { problems: string[] } {
  const doc = parseDocument(text);
  if (doc.errors.length) return { problems: [`the current supervisor.yaml doesn't parse: ${doc.errors[0]!.message}`] };
  if (!isMap(doc.contents)) return { problems: ["the current supervisor.yaml isn't a map"] };
  const problems: string[] = [];
  for (const step of steps) {
    const p = stepProblem(doc, step);
    if (p) {
      problems.push(p);
      continue;
    }
    if ("unset" in step) doc.deleteIn(step.path);
    else {
      // A scalar over a scalar keeps its node, so the comment beside it stays.
      const was = doc.getIn(step.path, true);
      const scalar = step.set === null || typeof step.set !== "object";
      if (isScalar(was) && scalar) was.value = step.set;
      else doc.setIn(step.path, doc.createNode(step.set));
    }
  }
  return problems.length ? { problems } : { text: doc.toString() };
}

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** The most a diff in a reply, an event or the audit may be (design-A §4). */
export const DIFF_MAX = 4096;

/** A line diff of two texts, `- ` removed and `+ ` added, unchanged lines left out; cut at `max` bytes. */
export function lineDiff(a: string, b: string, max = DIFF_MAX): string {
  const x = a.split("\n");
  const y = b.split("\n");
  // The longest common subsequence, from the end, so the walk below goes forward.
  const lcs: number[][] = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) [i, j] = [i + 1, j + 1];
    else if (i < x.length && (j === y.length || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) out.push(`- ${x[i++]}`);
    else out.push(`+ ${y[j++]}`);
  }
  const text = out.join("\n");
  if (Buffer.byteLength(text) <= max) return text;
  const cut = "\n… (diff cut at 4 KB)";
  return Buffer.from(text).subarray(0, max - Buffer.byteLength(cut)).toString().replace(/�$/, "") + cut;
}

// ---------- Where it lives (design-A §3.1) ----------

export const CONFIG_FILE = "supervisor.yaml";
/** The new text, waiting for the switch. */
export const STAGED_FILE = "supervisor.yaml.staged";
/** The change's marker: read at boot before the config is (config-restart.ts), so in the config folder, not state_dir. */
export const MARKER_FILE = "supervisor.yaml.change.json";
export const BACKUPS_DIR = "backups";
/** The backups config_show lists, and the switch keeps. */
export const BACKUPS_LISTED = 20;

/** A change's marker. `from`, `to`: the sha256 of the file before and after. */
export interface ConfigMarker {
  req: string;
  requester: string;
  backup: string;
  from: string;
  to: string;
  restart: ConfigRestart;
  ruling?: ConfigRuling;
  class: KeyClass;
  /** `failed` and `rolled_back` are a boot's to report once healthy (config-restart.ts), then the marker goes. */
  stage: "waiting" | "restarting" | "trying" | "rolled_back" | "failed";
  at: string;
  pid?: number;
  step?: string;
  error?: string;
  /** `rolled_back` only: false when the backup couldn't be put back (the file there is still the new one). */
  restored?: boolean;
}

/** `<dir>/backups/supervisor.yaml.<UTC yyyymmddThhmmss>.<req8>`: the change's last 8 letters and digits name it. */
export function backupPath(dir: string, at: Date, req: string): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").slice(0, 15);
  return join(dir, BACKUPS_DIR, `${CONFIG_FILE}.${stamp}.${req.replace(/[^A-Za-z0-9]/g, "").slice(-8)}`);
}

export function writeMarker(dir: string, marker: ConfigMarker): void {
  writeAtomic(join(dir, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
}

export function readMarker(dir: string): ConfigMarker | null {
  try {
    return JSON.parse(readFileSync(join(dir, MARKER_FILE), "utf8")) as ConfigMarker;
  } catch {
    return null;
  }
}

/** A file written whole or not at all, 0600: a temp name beside it, then a rename. */
export function writeAtomic(path: string, text: string): void {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, path);
}

/** What config_show answers (design-A §2.1): the file with env values redacted, its sha256, the newest backups. */
export function configShow(dir: string): { text: string; sha256: string; backups: string[] } {
  const text = readFileSync(join(dir, CONFIG_FILE), "utf8");
  const backups = existsSync(join(dir, BACKUPS_DIR))
    ? readdirSync(join(dir, BACKUPS_DIR))
        .filter((f) => f.startsWith(`${CONFIG_FILE}.`))
        .sort()
        .reverse()
        .slice(0, BACKUPS_LISTED)
    : [];
  return { text: redact(text), sha256: sha256(text), backups };
}

/** A change as asked: by patch or whole file, against `base` if given. */
export interface ChangeAsk {
  req: string;
  requester: string;
  base?: string | undefined;
  patch?: ConfigStep[] | undefined;
  file?: string | undefined;
  restart?: ConfigRestart | undefined;
  ruling?: ConfigRuling | undefined;
}

/** A change that passed every check: the new text and what the reply says of it. */
export interface CheckedChange {
  text: string;
  from: string;
  to: string;
  backup: string;
  class: KeyClass;
  keys: Record<KeyClass, string[]>;
  /** Each changed env key, its class and casper's reason: no value (amendment §5). */
  env: EnvEntry[];
  diff: string;
  restart: ConfigRestart;
}

/** A change refused, with every reason found (design-A §2.4). */
export class ConfigRefused extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`supervisor.yaml not changed: ${problems.join("; ")}`);
    this.problems = problems;
  }
}

/**
 * Checks a change against the file now, in §2.4's order, and refuses with every problem found: a
 * change or an upgrade under way, `base`, the patch or file, each key's class, then start's own preflight on the new
 * text. Writes nothing. `env` and `ignores` are the preflight's (tests give their own).
 */
export function checkChange(dir: string, ask: ChangeAsk, opts: { now?: Date; env?: NodeJS.ProcessEnv; ignores?: (repo: string, path: string) => boolean; upgrade?: string | null } = {}): CheckedChange {
  const problems: string[] = [];
  // One restart at a time (ADR 0021 §5): an upgrade under way refuses a change, saying which.
  if (opts.upgrade) problems.push(`${opts.upgrade}; ask again once it has ended`);
  const marker = readMarker(dir);
  // One restart at a time (§3.1): a change still waiting is superseded by this one; anything later isn't.
  if (marker && marker.stage !== "waiting") problems.push(`change ${marker.req} is under way (${marker.stage}); ask again once it has ended`);
  const current = readFileSync(join(dir, CONFIG_FILE), "utf8");
  const from = sha256(current);
  if (ask.base !== undefined && ask.base !== from) problems.push(`base ${ask.base.slice(0, 12)}… isn't the file now (${from.slice(0, 12)}…): it changed since it was read; show it again`);
  const currentDoc = parseDocument(current);
  let next: string | null = null;
  if (ask.patch) {
    const r = applyPatch(current, ask.patch);
    if ("problems" in r) problems.push(...r.problems);
    else next = r.text;
  } else next = ask.file ?? null;
  if (next !== null) {
    const doc = parseDocument(next);
    if (doc.errors.length) {
      problems.push(`the new file doesn't parse as YAML: ${doc.errors[0]!.message.split("\n")[0]}`);
      next = null;
    } else {
      const missing = restoreRedacted(doc, currentDoc);
      problems.push(...missing);
      next = missing.length ? null : doc.toString();
    }
  }
  if (next !== null && Buffer.byteLength(next) > CONFIG_FILE_MAX) problems.push(`the new file is ${Buffer.byteLength(next)} bytes, over ${CONFIG_FILE_MAX}`);
  let classified: Classified | null = null;
  if (next !== null) {
    const paths = changedPaths(currentDoc.toJS(), parseDocument(next).toJS());
    // A whole file may change only comments; a patch that sets what is there already changes nothing.
    if (next === current || (ask.patch && paths.length === 0)) problems.push("it changes nothing");
    classified = classify(currentDoc.toJS(), parseDocument(next).toJS());
    const { keys, unknown, env } = classified;
    if (unknown.length) problems.push(`not a key of supervisor.yaml in this release: ${unknown.join(", ")}`);
    if (keys.hand.length) problems.push(`set by hand on the laptop, never by this op (ADR 0021 §4): ${keys.hand.join(", ")}`);
    // An env key names the check it failed, so poe knows what to ask Casper (amendment §5).
    const why = new Map(env.flatMap((e) => (e.reason ? [[e.path, e.reason] as const] : [])));
    const named = keys.casper.map((k) => (why.has(k) ? `${k} (${why.get(k)})` : k));
    if (keys.casper.length && !ask.ruling) problems.push(`Casper's keys, refused without his ruling (ruling: { ref } or { words, where, when }): ${named.join(", ")}`);
    problems.push(...preflightConfigs(dir, next, opts.env, opts.ignores).map((p) => `the preflight: ${p}`));
  }
  if (problems.length || next === null || !classified) throw new ConfigRefused(problems);
  return {
    text: next,
    from,
    to: sha256(next),
    backup: backupPath(dir, opts.now ?? new Date(), ask.req),
    class: classified.class,
    keys: classified.keys,
    env: classified.env,
    diff: lineDiff(redact(current), redact(next)),
    restart: ask.restart ?? "when_idle",
  };
}

/**
 * The checked change staged (§2.4's last step): the new text at supervisor.yaml.staged and the marker
 * at `waiting`, both 0600. The marker it replaces, if any, was one still waiting: returned, superseded.
 */
export function stageChange(dir: string, ask: ChangeAsk, c: CheckedChange, at = new Date()): { superseded: ConfigMarker | null } {
  const was = readMarker(dir);
  mkdirSync(join(dir, BACKUPS_DIR), { recursive: true, mode: 0o700 });
  writeAtomic(join(dir, STAGED_FILE), c.text);
  const marker: ConfigMarker = {
    req: ask.req,
    requester: ask.requester,
    backup: c.backup,
    from: c.from,
    to: c.to,
    restart: c.restart,
    ...(ask.ruling ? { ruling: ask.ruling } : {}),
    class: c.class,
    stage: "waiting",
    at: at.toISOString(),
  };
  writeMarker(dir, marker);
  return { superseded: was && was.stage === "waiting" && was.req !== ask.req ? was : null };
}

/** The staged file and marker removed: a change's end. */
export function clearChange(dir: string): void {
  rmSync(join(dir, STAGED_FILE), { force: true });
  rmSync(join(dir, MARKER_FILE), { force: true });
}
