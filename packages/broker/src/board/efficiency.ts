import { weightOf, type Efficiency, type EfficiencyCounts } from "@bobnet/protocol";
import { apportion } from "./usage.ts";

// Efficiency (ADR 0022 §5): what each set-up's work cost, what the reviews of it found, and what fixing
// that took. The store reads the rows; everything a review covers, a finding counts against and a fix
// is, is decided here, from closes, runs and pushes alone.

/** A design, build or review session of a feature with a review in the window; times as instants. */
export interface EffSession {
  pk: number;
  feature: number;
  kind: string;
  started: number;
  /** Null while it is open. */
  ended: number | null;
}

/** A run that ended with its tokens known, in one of those sessions. `tasks`: the items its spawn declared. */
export interface EffRun {
  pk: number;
  session: number;
  role: string;
  model: string | null;
  effort: string | null;
  started: number;
  tokens: number;
  landed: boolean;
  tasks: number[];
}

/** A task a review's close listed, once per role it was listed as. */
export interface EffFinding {
  review: number;
  item: number;
  role: "blocker" | "major" | "sent_back";
}

type Setup = { project: string; role: string; model: string | null; effort: string | null };
type Tally = Omit<EfficiencyCounts, "fix_sessions"> & { fixed_in: Set<number> };

const COUNT = { blocker: "blockers", major: "majors", sent_back: "sent_back" } as const;
const zero = (): Tally => ({ runs: 0, built: 0, fixes: 0, blockers: 0, majors: 0, sent_back: 0, fixed_in: new Set() });
const SPLITS = {
  by_role: (s: Setup) => ({ project: s.project, role: s.role }),
  by_model: (s: Setup) => ({ model: s.model }),
  by_effort: (s: Setup) => ({ effort: s.effort }),
  by_setup: (s: Setup) => ({ project: s.project, role: s.role, model: s.model, effort: s.effort }),
};

/**
 * The model a run counts under: `used`, the one that took most of its tokens, else the declared one, an
 * alias as the model it names. A context tag and a date are no other model.
 */
export function modelName(used: string | null, declared: string | null): string | null {
  const m = (used || declared || "").trim().toLowerCase().replace(/\[[^\]]*\]$/, "").replace(/-\d{8}$/, "");
  if (m === "") return null;
  return m.startsWith("claude-") ? m : (weightOf(m)?.model ?? m);
}

/** The read's figures, project by project. A session's and a run's `pk` are the Board's, so no two projects share one. */
export class EfficiencyTally {
  private reviews = 0;
  private readonly total = zero();
  private readonly splits = { by_role: new Map<string, Tally>(), by_model: new Map<string, Tally>(), by_effort: new Map<string, Tally>(), by_setup: new Map<string, Tally>() };
  private readonly unattributed = { blockers: 0, majors: 0, sent_back: 0, fixes: 0 };

  /** `since`: a review closed from then on is in the window; the others only say what those cover and who pays for a fix. */
  add(project: string, sessions: EffSession[], runs: EffRun[], findings: EffFinding[], since: number): void {
    const builders = buildersOf(runs);
    const setupOf = (r: EffRun): Setup => ({ project, role: r.role, model: r.model, effort: r.effort });
    const features = new Map<number, EffSession[]>();
    for (const s of sessions) push(features, s.feature, s);
    const found = new Map<number, EffFinding[]>();
    for (const f of findings) push(found, f.review, f);

    for (const own of features.values()) {
      const reviews = own.filter((s) => s.kind === "review" && s.ended !== null).sort((a, b) => a.started - b.started || a.pk - b.pk);
      const builds = own.filter((s) => s.kind === "build").flatMap((s) => builders.get(s.pk) ?? []);
      const work = new Set<EffRun>();
      /** Per review in the window and task it listed: whose finding it is, or null for no one's. */
      const against = new Map<string, Setup | null>();
      for (const review of reviews) {
        if (review.ended! < since) continue;
        this.reviews++;
        const covered = coveredBy(review, reviews, own).flatMap((s) => builders.get(s.pk) ?? []);
        for (const r of covered) work.add(r);
        for (const f of found.get(review.pk) ?? []) {
          const key = `${review.pk}/${f.item}`;
          if (!against.has(key)) {
            const fixers = builds.filter((r) => r.started > review.started && r.tasks.includes(f.item));
            against.set(key, heaviest(whose(f.item, covered, fixers).map((r) => ({ setup: setupOf(r), tokens: r.tokens }))));
          }
          const setup = against.get(key)!;
          if (setup) this.each(setup, (t) => t[COUNT[f.role]]++);
          else this.unattributed[COUNT[f.role]]++;
        }
      }
      // A run's tokens, split evenly over its tasks: the share of a task a review listed before it is that fix's.
      const fixing = new Map<EffRun, number>();
      for (const r of builds) {
        const shares = apportion(r.tokens, Array.from({ length: r.tasks.length + 1 }, (_, i) => i / r.tasks.length));
        r.tasks.forEach((item, i) => {
          const review = reviews.findLast((v) => v.started < r.started && found.get(v.pk)?.some((f) => f.item === item));
          if (!review) return;
          fixing.set(r, (fixing.get(r) ?? 0) + shares[i]!);
          const setup = against.get(`${review.pk}/${item}`);
          if (setup) this.each(setup, (t) => ((t.fixes += shares[i]!), t.fixed_in.add(r.session)));
          else if (setup === null) this.unattributed.fixes += shares[i]!;
        });
      }
      for (const r of work) this.each(setupOf(r), (t) => (t.runs++, (t.built += r.tokens - (fixing.get(r) ?? 0))));
    }
  }

  result(since: string): Efficiency {
    const rows = <K extends keyof typeof SPLITS>(split: K) =>
      [...this.splits[split]]
        .map(([key, t]) => ({ ...(JSON.parse(key) as ReturnType<(typeof SPLITS)[K]>), ...counts(t) }))
        .sort((a, b) => b.built + b.fixes - (a.built + a.fixes) || b.runs - a.runs);
    return {
      since,
      reviews: this.reviews,
      total: counts(this.total),
      by_role: rows("by_role"),
      by_model: rows("by_model"),
      by_effort: rows("by_effort"),
      by_setup: rows("by_setup"),
      unattributed: { ...this.unattributed },
    };
  }

  /** Adds to a set-up everywhere it counts: the total and its row in each split. */
  private each(setup: Setup, add: (t: Tally) => void): void {
    add(this.total);
    for (const split of Object.keys(SPLITS) as Array<keyof typeof SPLITS>) {
      const key = JSON.stringify(SPLITS[split](setup));
      let t = this.splits[split].get(key);
      if (!t) this.splits[split].set(key, (t = zero()));
      add(t);
    }
  }
}

/** Per session, its builder runs: those that landed, else those that declared tasks, so a lead that only ran it isn't one. */
function buildersOf(runs: EffRun[]): Map<number, EffRun[]> {
  const all = new Map<number, EffRun[]>();
  for (const r of runs) push(all, r.session, r);
  return new Map([...all].map(([s, own]) => [s, own.some((r) => r.landed) ? own.filter((r) => r.landed) : own.filter((r) => r.tasks.length > 0)]));
}

/**
 * What a review covers: its feature's builds started before it, and after the start of the last review
 * that had closed by then; with none, the designs of that span. Two reviews side by side cover the same.
 */
function coveredBy(review: EffSession, reviews: EffSession[], own: EffSession[]): EffSession[] {
  const last = reviews.findLast((v) => v.started < review.started && v.ended! <= review.started);
  const span = own.filter((s) => s.started < review.started && (!last || s.started > last.started));
  const builds = span.filter((s) => s.kind === "build");
  return builds.length > 0 ? builds : span.filter((s) => s.kind === "design");
}

/** The covered runs a finding is against: those that declared its task, else those of a role that fixed it later, else all, if of one role. */
function whose(item: number, covered: EffRun[], fixers: EffRun[]): EffRun[] {
  const declared = covered.filter((r) => r.tasks.includes(item));
  if (declared.length > 0) return declared;
  const later = covered.filter((r) => fixers.some((x) => x.role === r.role));
  if (later.length > 0) return later;
  return new Set(covered.map((r) => r.role)).size === 1 ? covered : [];
}

/** The set-up with the most tokens, the earlier of equals; null with none. */
function heaviest(runs: Array<{ setup: Setup; tokens: number }>): Setup | null {
  const sums = new Map<string, { setup: Setup; tokens: number }>();
  for (const r of runs) {
    const key = JSON.stringify(r.setup);
    const sum = sums.get(key);
    if (sum) sum.tokens += r.tokens;
    else sums.set(key, { ...r });
  }
  return [...sums.values()].reduce<{ setup: Setup; tokens: number } | null>((top, s) => (top && top.tokens >= s.tokens ? top : s), null)?.setup ?? null;
}

function counts({ fixed_in, ...t }: Tally): EfficiencyCounts {
  return { ...t, fix_sessions: fixed_in.size };
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
