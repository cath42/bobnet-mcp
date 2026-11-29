import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

// Usage limits (BOB-188, design A): what a session's stream says when the account's limit is hit,
// and the laptop's episode for one limit, as pure transitions the supervisor writes through to its
// store. A limit is read from the SDK's rateLimitType and resetsAt, never from the message text:
// the CLI words every limit as a "monthly spend limit" where overage is off (design §1).

/** five_hour resumes at its reset; weekly, spend (monthly) and unknown go to Casper's Waits. */
export type LimitKind = "five_hour" | "weekly" | "spend" | "unknown";

export interface LimitHit {
  kind: LimitKind;
  /** rateLimitType as sent; null when it wasn't. */
  limitType: string | null;
  /** ISO, from resetsAt (epoch seconds); null when it wasn't sent. */
  resetsAt: string | null;
  /** A subagent's call (parent_tool_use_id set): it holds the laptop, but doesn't end the run. */
  subagent: boolean;
  /** Read from a rate_limit_event, or from an assistant message that carried its rate_limit_info. */
  known: boolean;
}

const WEEKLY = new Set(["seven_day", "seven_day_opus", "seven_day_sonnet", "seven_day_overage_included"]);

/** The kind table (§1): the type alone decides, and a hit with no reset time can't be resumed. */
export function limitKind(limitType: string | null | undefined, resetsAt: string | null | undefined): LimitKind {
  if (!limitType || !resetsAt) return "unknown";
  if (limitType === "five_hour") return "five_hour";
  if (WEEKLY.has(limitType)) return "weekly";
  if (limitType === "overage") return "spend";
  return "unknown";
}

/** How a kind reads in a line to people. */
export const KIND_NAME: Record<LimitKind, string> = { five_hour: "5-hour", weekly: "weekly", spend: "monthly spend", unknown: "unknown" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function fromInfo(info: unknown, subagent: boolean): LimitHit {
  const i = isRecord(info) ? info : {};
  const limitType = typeof i["rateLimitType"] === "string" ? i["rateLimitType"] : null;
  const at = typeof i["resetsAt"] === "number" && Number.isFinite(i["resetsAt"]) ? new Date(i["resetsAt"] * 1000) : null;
  const resetsAt = at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
  return { kind: limitKind(limitType, resetsAt), limitType, resetsAt, subagent, known: isRecord(info) };
}

/**
 * A limit hit, or null: a rate_limit_event whose status is rejected, or an assistant message with
 * error rate_limit, read from its api_error_params.rate_limit_info when present. An allowed or
 * allowed_warning event carries utilisation only, and a system/api_retry is the CLI's own retry of
 * a passing 429: neither is a hit. The untyped fields are read defensively.
 */
export function limitHit(msg: SDKMessage): LimitHit | null {
  const m = msg as unknown as Record<string, unknown>;
  if (m["type"] === "rate_limit_event") {
    const info = m["rate_limit_info"];
    return isRecord(info) && info["status"] === "rejected" ? fromInfo(info, false) : null;
  }
  if (m["type"] === "assistant" && m["error"] === "rate_limit") {
    const params = m["api_error_params"];
    const info = isRecord(params) ? params["rate_limit_info"] : undefined;
    const hit = fromInfo(info, typeof m["parent_tool_use_id"] === "string" && m["parent_tool_use_id"] !== "");
    return isRecord(info) ? hit : { ...hit, known: false };
  }
  return null;
}

/** A real model answer on the main thread: no error, and not the CLI's synthetic zero-token message. */
export function isModelOk(msg: SDKMessage): boolean {
  const m = msg as unknown as Record<string, unknown>;
  if (m["type"] !== "assistant" || (m["error"] !== undefined && m["error"] !== null)) return false;
  if (typeof m["parent_tool_use_id"] === "string" && m["parent_tool_use_id"] !== "") return false;
  const inner = isRecord(m["message"]) ? m["message"] : {};
  return inner["model"] !== "<synthetic>";
}

// ---------- The episode (§2, §6) ----------

/** holding: waiting for its wake; woken: resumed, until a model answer gets through; waits: on Casper's Waits; closed: over. */
export type EpisodeState = "holding" | "woken" | "waits" | "closed";

export interface Episode {
  kind: LimitKind;
  limit_type: string | null;
  resets_at: string | null;
  /** resets_at plus a minute, while it can be resumed. */
  wake_at: string | null;
  /** Resumes made in this episode, at most MAX_ATTEMPTS. */
  attempt: number;
  state: EpisodeState;
  hit_at: string;
  closed_at: string | null;
  /** The resets_at of its first hit: the exhausted ask's key (§7). */
  first_resets_at: string | null;
  /** Why it went to Waits: the limit can't be resumed, or it was hit again after the last resume. */
  waits_why: "not_resumable" | "exhausted" | null;
}

export const MAX_ATTEMPTS = 2;
/** The wake is a minute past the reset. */
export const WAKE_AFTER_MS = 60_000;

/** What a hit did to the episode. */
export type HitChange = "opened" | "joined" | "again" | "waits" | "none";

const later = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : a > b ? a : b);
const wakeOf = (resetsAt: string | null) => (resetsAt ? new Date(Date.parse(resetsAt) + WAKE_AFTER_MS).toISOString() : null);
const isOpen = (e: Episode | null): e is Episode => e !== null && e.state !== "closed";

function opened(hit: Pick<LimitHit, "kind" | "limitType" | "resetsAt">, now: string): Episode {
  const resumable = hit.kind === "five_hour";
  return {
    kind: hit.kind,
    limit_type: hit.limitType,
    resets_at: hit.resetsAt,
    wake_at: resumable ? wakeOf(hit.resetsAt) : null,
    attempt: 0,
    state: resumable ? "holding" : "waits",
    hit_at: now,
    closed_at: null,
    first_resets_at: hit.resetsAt,
    waits_why: resumable ? null : "not_resumable",
  };
}

/** A limit that isn't resumed, as its Waits ask is keyed (§7): one ask per limit, on both laptops. */
export const limitKey = (kind: LimitKind, resetsAt: string | null): string => `usage-limit:${kind}:${resetsAt}`;

/**
 * A hit (§6). After none, or after the last one closed, it opens a new episode at attempt 0. While
 * holding it joins: the reset is the later of the two, the count unchanged. While woken it holds
 * again, or goes to Waits if both resumes were made. A hit that can't be resumed sends any episode
 * to Waits, so a weekly limit wins. In Waits, one that now holds the laptop longest, and wasn't
 * asked yet (`waits_key`), goes to Waits again for its own ask; a 5-hour hit only moves the reset later.
 */
export function onHit(e: (Episode & { waits_key?: string | null }) | null, hit: Pick<LimitHit, "kind" | "limitType" | "resetsAt">, now: string): { episode: Episode; change: HitChange } {
  if (!isOpen(e)) {
    const episode = opened(hit, now);
    return { episode, change: episode.state === "waits" ? "waits" : "opened" };
  }
  const resumable = hit.kind === "five_hour";
  if (e.state === "waits") {
    const resets_at = later(e.resets_at, hit.resetsAt);
    if (resumable) return { episode: resets_at === e.resets_at ? e : { ...e, resets_at }, change: "none" };
    // A limit is asked once (its key). One resetting before the hold already asked leaves it as it is:
    // the longer limit's row covers it, and kind and reset only ever move together.
    if (resets_at !== hit.resetsAt || limitKey(hit.kind, hit.resetsAt) === e.waits_key) return { episode: e, change: "none" };
    return { episode: { ...e, kind: hit.kind, limit_type: hit.limitType, resets_at, waits_why: "not_resumable" }, change: "waits" };
  }
  if (!resumable) {
    return { episode: { ...e, kind: hit.kind, limit_type: hit.limitType, resets_at: hit.resetsAt, wake_at: null, state: "waits", waits_why: "not_resumable" }, change: "waits" };
  }
  if (e.state === "holding") {
    const resets_at = later(e.resets_at, hit.resetsAt);
    return { episode: { ...e, resets_at, wake_at: wakeOf(resets_at) }, change: "joined" };
  }
  // Woken: the resume was refused again.
  if (e.attempt >= MAX_ATTEMPTS) {
    return { episode: { ...e, resets_at: later(e.resets_at, hit.resetsAt), wake_at: null, state: "waits", waits_why: "exhausted" }, change: "waits" };
  }
  return { episode: { ...e, resets_at: hit.resetsAt, wake_at: wakeOf(hit.resetsAt), state: "holding" }, change: "again" };
}

/**
 * The clock (§5): a holding episode past its wake is woken, one more attempt made; one in Waits
 * past its reset is closed, the hold lifted with nothing resumed. One in Waits with no reset time
 * stays until it is cleared.
 */
export function onTick(e: Episode | null, now: string): { episode: Episode | null; wake: boolean; lifted: boolean } {
  if (!isOpen(e)) return { episode: e, wake: false, lifted: false };
  if (e.state === "holding" && e.wake_at !== null && now >= e.wake_at) {
    return { episode: { ...e, state: "woken", attempt: e.attempt + 1 }, wake: true, lifted: false };
  }
  if (e.state === "waits" && e.resets_at !== null && now >= e.resets_at) {
    return { episode: { ...e, state: "closed", closed_at: now }, wake: false, lifted: true };
  }
  return { episode: e, wake: false, lifted: false };
}

/** A model answer got through after a wake: the account answers again, so this limit is over. */
export function onOk(e: Episode | null, now: string): { episode: Episode | null; closed: boolean } {
  if (!isOpen(e) || e.state !== "woken") return { episode: e, closed: false };
  return { episode: { ...e, state: "closed", closed_at: now }, closed: true };
}

/** Whether spawns wait (holding) or are refused (waits); woken and closed hold nothing. */
export const holds = (e: Episode | null): boolean => isOpen(e) && (e.state === "holding" || e.state === "waits");
