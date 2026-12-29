import type { AnsweredRecord, BoardOpInput, BoardResults, ItemSummary, OverviewRow, ProjectRecord, QuestionRecord, ReleaseRecord, SessionRef, StatusRow, WaitRecord } from "@bobnet/protocol";
import { RESULT_MAX_BYTES, resultBytes, type VoiceResult } from "./voice-schemas.ts";

// The board's records as the voice tools say them (ADR 0023 §3, architecture/bob365/tool-contract.md): shaped,
// ordered and cut to the contract's sizes. Nothing here talks to the broker.

export type BoardOpFn = <K extends keyof BoardResults>(op: BoardOpInput & { op: K }, key?: string) => Promise<BoardResults[K]>;
type Ok<T extends "waiting" | "question" | "progress" | "running" | "recent"> = Extract<VoiceResult<T>, { status: "ok" }>;
export type QuestionItem = Ok<"question">["item"];

/** A name in one of the program's own sentences. */
const NAME_MAX = 60;

/** At most `max` characters, the last of them "…" when something went. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  // Never half of a character that takes two.
  const end = /[\uD800-\uDBFF]$/.test(text.slice(0, max - 1)) ? max - 2 : max - 1;
  return `${text.slice(0, end).trimEnd()}…`;
}

export const shortName = (p: { name: string }): string => cut(p.name, NAME_MAX);

/** The board takes times with an offset; the contract gives them in UTC. */
const utc = (at: string): string => new Date(at).toISOString();

export function ageOf(at: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

/** The first of the tries that fits a result's 8 KB, or the last one. Each is made only when the one before was too large. */
function fitted<T>(tries: Iterable<T>): T {
  let last!: T;
  for (last of tries) if (resultBytes(last) <= RESULT_MAX_BYTES) break;
  return last;
}

/** Lengths that titles and names are cut to, one after the other, until a result fits; the contract names no limit for them. */
const TITLES = [Infinity, 120, 60, 30];

const stepOf = (s: { kind: string; label: string }): string => `${s.kind} ${s.label}`;
const sessionName = (s: SessionRef): string => `session ${s.feature} ${stepOf(s)}`;
const holdsOf = (items: string[], sessions: SessionRef[], releases: string[]): string[] => [...new Set([...items, ...sessions.map(sessionName), ...releases.map((r) => `release ${r}`)])];

// ---------- waiting ----------

/** What he answers or does; the other waits are reviews, and bugs that block him. */
export const asks = (waits: WaitRecord[]): WaitRecord[] => waits.filter((w) => w.kind === "question" || w.kind === "action");

/** As the dashboard's Needs you (app.js): what holds work, urgent ones first among them, then urgent, then the oldest. */
export function pressing(waits: WaitRecord[]): WaitRecord[] {
  const tier = (w: WaitRecord) => (w.blocking ? 0 : w.urgent ? 1 : 2);
  return [...waits].sort((a, b) => tier(a) - tier(b) || Number(b.urgent ?? false) - Number(a.urgent ?? false) || Date.parse(a.since) - Date.parse(b.since));
}

/** `shown`: the most pressing ones with their question, which has the options. `all`: every wait read. */
export function waitingResult(all: WaitRecord[], total: number, shown: Array<{ wait: WaitRecord; question: QuestionRecord }>, names: Map<string, string>, now: number): Ok<"waiting"> {
  // A bug whose fix has landed waits on its PO, not on him (ADR 0011).
  const elsewhere = all.filter((w) => w.kind === "review_gate" || (w.kind === "bug" && w.blocking)).length;
  const item = ({ wait, question: q }: (typeof shown)[number], textMax: number, optionMax: number, few: number): Ok<"waiting">["items"][number] => {
    const holds = holdsOf(wait.holds.items, [...wait.holds.sessions, ...wait.waiting_sessions], wait.holds.releases ?? []);
    const whole = q.text.length <= textMax && q.options.length <= few && q.options.every((o) => o.text.length <= optionMax);
    return {
      project: wait.project,
      project_name: cut(names.get(wait.project)!, textMax),
      ref: q.ref,
      kind: q.kind,
      version: String(q.version),
      text: cut(q.text, textMax),
      options: q.options.slice(0, few).map((o) => ({ key: o.key, text: cut(o.text, optionMax), recommended: o.recommended })),
      asked_by: q.asked_by,
      asked_at: utc(q.created_at),
      age: ageOf(q.created_at, now),
      holds: holds.slice(0, few),
      holds_work: wait.blocking,
      urgent: wait.urgent ?? false,
      ...(whole ? {} : { text_cut: true as const }),
    };
  };
  const result = (n: number, ...max: [number, number, number]): Ok<"waiting"> => ({ status: "ok", total, items: shown.slice(0, n).map((s) => item(s, ...max)), more: total - Math.min(n, shown.length), elsewhere });
  return fitted((function* () {
    for (let n = shown.length; n > 1; n--) yield result(n, 300, 120, Infinity);
    for (const [text, option, few] of [[300, 120, Infinity], [300, 60, 20], [120, 40, 8], [40, 20, 4]] as const) yield result(1, text, option, few);
  })());
}

// ---------- question ----------

/** One question whole. `waits`: its project's, with what was answered since over a day ago: they say what waits for it and until when an answer can be undone. */
export function questionItem(q: QuestionRecord, p: ProjectRecord, waits: BoardResults["waits"], now: number): QuestionItem {
  const wait = waits.waits.find((w) => w.project === p.key && w.ref === q.ref);
  const holds = holdsOf(q.holds, [...q.holds_sessions, ...(wait?.waiting_sessions ?? [])], q.holds_releases ?? []);
  // One of a single character says nothing, and couldn't be cut to make room.
  const context = q.context && q.context.trim().length > 1 ? q.context : null;
  const item = (max: number): QuestionItem => ({
    project: p.key,
    project_name: p.name,
    ref: q.ref,
    kind: q.kind,
    version: String(q.version),
    state: q.state,
    text: q.text,
    context: context === null ? null : cut(context, max),
    ...(context !== null && context.length > max ? { context_cut: true as const } : {}),
    options: q.options.map((o) => ({ key: o.key, text: o.text, recommended: o.recommended })),
    asked_by: q.asked_by,
    asked_at: utc(q.created_at),
    age: ageOf(q.created_at, now),
    holds,
    holds_work: holds.length > 0,
    urgent: q.urgent ?? false,
    answer: answerOf(q, waits.answered.find((a) => a.project === p.key && a.ref === q.ref), now),
  });
  // Room for what a result has around it: its status, and a refusal's sentence.
  const fits = (i: QuestionItem) => resultBytes(i) <= RESULT_MAX_BYTES - 200;
  let [none, most] = [1, Math.min(3000, context?.length ?? 1)];
  if (context === null || fits(item(most))) return item(most);
  // The longest context that fits; "…" alone when the text and the options leave it no room.
  while (most - none > 1) {
    const mid = (none + most) >> 1;
    if (fits(item(mid))) none = mid;
    else most = mid;
  }
  return item(none);
}

function answerOf(q: QuestionRecord, listed: AnsweredRecord | undefined, now: number): QuestionItem["answer"] {
  const a = q.answer;
  if (!a) return null;
  // The list has the last 50 answers: one by voice that is no longer in it can still be undone for its day.
  const day = new Date(Date.parse(a.at) + 24 * 3600_000).toISOString();
  const until = listed ? (listed.undo?.until ?? null) : a.via === "voice" && Date.parse(day) > now ? day : null;
  return {
    option: a.key,
    option_text: q.options.find((o) => o.key === a.key)?.text ?? null,
    words: a.words || null,
    at: utc(a.at),
    via: a.via,
    through: a.through ?? null,
    undo_until: until === null ? null : utc(until),
  };
}

// ---------- progress ----------

type ProgressRow = Ok<"progress">["projects"][number];
/** What is read besides when one project is asked for. */
export interface ProjectDetail {
  /** The release asked for, or the current one; its features, all of them. */
  named: string | null;
  features: ItemSummary[];
  releases: ReleaseRecord[];
}

const tasksOf = (f: ItemSummary) => ({ tasks_done: f.tasks?.done ?? 0, tasks_total: f.tasks?.total ?? 0 });

export function progressResult(rows: OverviewRow[], waits: WaitRecord[], detail?: ProjectDetail): Ok<"progress"> {
  const release = (r: ReleaseRecord, title: number) => ({ ref: r.ref, title: cut(r.title, title), features_done: r.features.done, features_total: r.features.total });
  const row = (r: OverviewRow, title: number, features: number, releases: number): ProgressRow => {
    const step = (ref: string) => r.tracks?.find((t) => t.feature === ref)?.sessions.find((s) => s.state === "current");
    return {
      project: r.project.key,
      name: cut(r.project.name, title),
      release: r.release && release(r.release, title),
      open: r.open.slice(0, 3).map((f) => {
        const now = step(f.ref);
        return { ref: f.ref, title: cut(f.title, title), ...tasksOf(f), step: now ? stepOf(now) : null };
      }),
      next: r.next_ready && { ref: r.next_ready.ref, title: cut(r.next_ready.title, title) },
      waiting: asks(waits).filter((w) => w.project === r.project.key).length,
      ...(detail ? parts(detail, title, features, releases) : {}),
    };
  };
  const parts = (d: ProjectDetail, title: number, most: number, mostReleases: number) => {
    const features = [...d.features.filter((f) => f.status !== "Done"), ...d.features.filter((f) => f.status === "Done")].slice(0, most);
    // Closed ones last, the newest first; the one asked for is always there.
    const all = [...d.releases.filter((r) => r.status !== "closed"), ...d.releases.filter((r) => r.status === "closed").reverse()];
    const shown = all.slice(0, mostReleases);
    const named = all.find((r) => r.ref === d.named);
    if (named && !shown.includes(named)) shown[shown.length - 1] = named;
    return {
      features: features.map((f) => ({ ref: f.ref, title: cut(f.title, title), state: f.status, ...tasksOf(f) })),
      features_more: d.features.length - features.length,
      releases: shown.map((r) => ({ ...release(r, title), state: r.status })),
      releases_more: all.length - shown.length,
    };
  };
  const result = (n: number, title: number, features = 12, releases = 6): Ok<"progress"> => ({ status: "ok", projects: rows.slice(0, n).map((r) => row(r, title, features, releases)), more: rows.length - n });
  return fitted((function* () {
    for (const title of TITLES) yield result(rows.length, title);
    if (detail) yield result(rows.length, 30, 4, 2);
    for (let n = rows.length - 1; n > 0; n--) yield result(n, 30);
  })());
}

// ---------- running ----------

export function runningResult(rows: OverviewRow[], now: number): Ok<"running"> {
  const all = rows.flatMap((r) => (r.running ?? []).map((run) => ({ r, run }))).sort((a, b) => Date.parse(a.run.started_at) - Date.parse(b.run.started_at));
  const result = (n: number, title: number): Ok<"running"> => ({
    status: "ok",
    total: all.length,
    items: all.slice(0, n).map(({ r, run }) => {
      const on = run.session?.feature ?? null;
      // A session's feature is open while it runs, so its title is among the project's open ones.
      const named = on === null ? undefined : (r.open.find((f) => f.ref === on) ?? r.tracks?.find((t) => t.feature === on));
      return {
        project: r.project.key,
        agent: run.agent,
        role: run.role,
        laptop: run.laptop,
        on,
        on_title: named ? cut(named.title, title) : null,
        step: run.session ? stepOf(run.session) : null,
        since: utc(run.started_at),
        age: ageOf(run.started_at, now),
      };
    }),
    more: all.length - Math.min(n, all.length),
  });
  return fitted(TITLES.map((title) => result(10, title)));
}

// ---------- recent ----------

type RecentRow = Ok<"recent">["projects"][number];
const WENT_WRONG = { failed: "a run failed", stopped: "a run was stopped", lost: "a run was lost" } as const;

export function recentResult(read: BoardResults["status"]): Ok<"recent"> {
  const loud = (r: StatusRow) => {
    // Bugs moved to Done are in the board's list too; the contract's is of features.
    const features = r.done.features.filter((f) => f.type === "increment");
    // What went wrong. A session or feature that only stands still is not in it: `progress` and `waiting` say those.
    const stuck = [
      ...r.stuck.runs.map((s) => ({ what: WENT_WRONG[s.outcome], name: null, who: s.agent as string | null, on: s.session?.feature ?? null, at: s.ended_at })),
      ...r.stuck.ci.map((c) => ({ what: "the CI run failed", name: c.name as string | null, who: null, on: c.session?.feature ?? null, at: c.ended_at })),
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return { r, features, stuck, quiet: features.length + stuck.length + r.done.sessions.length + r.done.releases.length + r.done.counts.lands === 0 };
  };
  const rows = read.projects.map(loud);
  const row = ({ r, features, stuck }: ReturnType<typeof loud>, title: number, most: number): RecentRow => {
    // What the board itself left out of a list past its 100.
    const beyond = ["done.features", "done.sessions", "done.releases", "stuck.runs", "stuck.ci"].reduce((n, k) => n + (r.more[k] ?? 0), 0);
    const over = [features, r.done.sessions, r.done.releases, stuck].reduce((n, l) => n + Math.max(0, l.length - most), beyond);
    return {
      project: r.project,
      name: cut(r.name, title),
      features_done: features.slice(0, most).map((f) => ({ ref: f.ref, title: cut(f.title, title), at: utc(f.at) })),
      sessions_closed: r.done.sessions.slice(0, most).map((s) => ({ on: s.session.feature, step: stepOf(s.session), summary: cut(s.summary, Math.min(160, title)) || "No summary", at: utc(s.ended_at) })),
      releases_closed: r.done.releases.slice(0, most).map((x) => ({ ref: x.ref, title: cut(x.title, title), at: utc(x.closed_at) })),
      lands: r.done.counts.lands,
      stuck: stuck.slice(0, most).map((s) => ({ what: s.name === null ? s.what : `the CI run "${cut(s.name, title)}" failed`, who: s.who, on: s.on, at: utc(s.at) })),
      more: over,
    };
  };
  const result = (title: number, most: number): Ok<"recent"> => ({
    status: "ok",
    since: utc(read.since),
    projects: rows.filter((x) => !x.quiet).map((x) => row(x, title, most)),
    quiet: rows.filter((x) => x.quiet).map((x) => x.r.project),
  });
  return fitted((function* () {
    for (const most of [3, 2, 1]) for (const title of TITLES) yield result(title, most);
    yield result(30, 0);
    yield result(10, 0);
  })());
}
