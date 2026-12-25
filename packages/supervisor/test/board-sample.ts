import { BoardExportV1, type ExportEvent, type ExportProject } from "@bobnet/protocol";

// A made-up board with every table filled, for the backup's files and the way back (BOB-384).

const at = "2026-12-01T10:00:00.000Z";
/** Text a careless cut or count would break: outside ASCII, line breaks of each kind, a NUL, half a surrogate pair. */
export const AWKWARD = 'Smørrebrød 🧀 "quoted" \\ back\nnew line\r\nand\u2028another\u2029\u0000\ud83d end';

export const event = (seq: number, text: string | null = null): ExportEvent => ({
  seq, at, actor: { kind: "agent", who: "Peach@mbp-1", role: "PO", worker: null, session: null }, op: "update", table: "items", record: "DEMO-2", ref: "DEMO-2",
  reason: null, undo_of: null, changes: [{ field: "description", old: null, new: text }],
});

export const project = (key: string, prefix: string, over: Partial<ExportProject> = {}): ExportProject => ({
  key, name: key, prefix, draft_prefix: null, lead: null, po: null, repos: [key], next: { item: 3, release: 2, question: 2, action: 1 }, created_at: at,
  releases: [], items: [], sessions: [], questions: [], runs: [], pushes: [], ci_runs: [], fixes: [], release_tags: [], grants: [], events: [], ...over,
});

const grant = { agent: "Peach", laptop: "mbp-1", role: "PO", read: true, items: "all" as const, fields: ["status" as const], sessions: false, questions: true, admin: false };
const session = { feature: "DEMO-1", kind: "build" as const, label: "A" };
const item: ExportProject["items"][number] = {
  ref: "DEMO-1", aliases: [], kind: "feature", type: "increment", status: "In Progress", title: AWKWARD, description: AWKWARD, notes: null, plan: null, parent: null, release: "R1", ord: 1000,
  open_since: at, archived_at: null, archive_reason: null, captured_by: null, captured_session: null, casper_words: null, capture_id: null, parent_hint: null, bug_where: null, blocks_use: false, found_in: null,
  labels: ["æ"], deps: [], criteria: [{ section: "ac", n: 1, text: "Holds", evidence: null, state: "open", checked_by: null, checked_at: null, casper_gate: false }], session_plan: null, created_at: at, updated_at: at,
};

/** Every table of the document and of a project has rows, and a second project has none. */
export const fullBoard = (): BoardExportV1 => ({
  format: "bobnet-board", version: 1, exported_at: at, source: "BobNet's board", last_event_seq: 3, grants: [grant], events: [{ ...event(1), op: "grant", table: "grants", record: "Peach@mbp-1", ref: "Peach@mbp-1" }],
  projects: [
    project("demo", "DEMO", {
      releases: [{ ref: "R1", title: "First", goal: AWKWARD, status: "open", ord: 1000, spec_url: null, closed_at: null, closed_by: null }],
      items: [item, { ...item, ref: "DEMO-2", kind: "task", type: "task", status: "Draft", title: "A task", parent: "DEMO-1", release: null, open_since: null }],
      sessions: [{ ...session, started_at: at, ended_at: null, imported: false, need: null, minors_fixed: null, summary: null, handoff_path: null, handoff_text: AWKWARD, commit_sha: null, closed_by: null, tasks: [], waits_on: [] }],
      questions: [{ ref: "Q-1", kind: "question", text: "Which?", context: null, asked_by: "Peach@mbp-1", session: null, needed_before: null, state: "open", answer_key: null, answer_words: null, answered_by: null, answered_at: null, answered_via: null, created_at: at, options: [], holds: [] }],
      runs: [{ id: "w_1", session, agent: "Luigi", role: "luigi", laptop: "mbp-1", model: null, effort: null, started_at: at, ended_at: null, resumed: false, input: 1, output: 2, cache_read: 3, cache_write: 4, calls: 1, ctx: [10, 20], remote_url: null, tasks: ["DEMO-2"] }],
      pushes: [{ repo: "demo", branch: "main", sha: "abc1234", worker: "w_1", run: "w_1", at }],
      ci_runs: [{ source: "gh", external_id: "1", name: "tests", url: null, repo: "demo", branch: "main", sha: "abc1234", laptop: null, status: "passed", started_at: at, ended_at: at, worker: null, session: null, tasks: [] }],
      fixes: [{ item: "DEMO-2", sha: "abc1234", subject: "fix", push: "demo@abc1234", release: null, at }],
      release_tags: [{ repo: "demo", tag: "v1", sha: "abc1234", push: null, at }],
      grants: [grant],
      events: [event(2, AWKWARD), event(3)],
    }),
    project("empty", "EMP"),
  ],
});
