import { existsSync, mkdirSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { isValidSegment, type LandOutcome, type RemoteRequestV2, type RoomReply } from "@bobnet/protocol";
import type { Logger } from "@bobnet/client/log";
import { repoName } from "./ci-poll.ts";
import type { ProjectConfig, SupervisorConfig } from "./config.ts";
import { git, LAND_FREE_SLOT, LAND_OUTPUT_MAX, parseExports, runCommand } from "./proc.ts";
import type { RunSlots } from "./slots.ts";
import type { Store } from "./store.ts";
import { workerEnv } from "./worker.ts";

// A land host (ADR 0020; BOB-190 design A §2, §4): this supervisor runs another laptop's land in its
// own run slot, on a sha that laptop pushed to the project's remote. Only the commit travels: the
// command, `prepare`, env and target are this laptop's config for the project. It answers `room`,
// takes `land` into the slot, and reports it in events to the placer, as `upgrade` does.

type LandRequest = Extract<RemoteRequestV2, { op: "land" }>;

/** This laptop as `room` and the snapshot say it (§2): its platform, cores and 1-minute load per core. */
export interface Machine {
  platform: string;
  cpus: number;
  load_per_core: number;
}

export const ownMachine = (): Machine => {
  const n = Math.max(1, cpus().length);
  return { platform: process.platform, cpus: n, load_per_core: Math.round((loadavg()[0]! / n) * 100) / 100 };
};

/** How long a land's `prepare` may run (§4): an install on a cold store takes a while. */
export const PREPARE_TIMEOUT_MS = 20 * 60_000;
/** How long the host keeps a land, for `land_status` (§4). */
export const LAND_KEEP_MS = 24 * 3_600_000;

export class LandRefused extends Error {}

export interface LandHostDeps {
  config: SupervisorConfig;
  store: Store;
  slots: RunSlots;
  machine: () => Machine;
  /** Sends an event to the placer, through the outbox, checked for credentials. */
  emit: (to: string, body: Record<string, unknown>) => void;
  audit: (actor: string, action: string, detail: Record<string, unknown>) => void;
  /** This laptop's name on BobNet, for the words of a refusal. */
  laptop: () => string | null;
  log: Logger;
}

export class LandHost {
  /** Each project's land worktrees in use, by slot index. */
  private readonly busy = new Map<string, Set<number>>();

  private readonly deps: LandHostDeps;

  constructor(deps: LandHostDeps) {
    this.deps = deps;
  }

  /** `room` (§2): the asked projects this laptop may land for `from` (its grant and its config), and whether it has room now. */
  room(from: string, projects: string[] | undefined): RoomReply {
    const { config } = this.deps;
    const m = this.deps.machine();
    const st = this.deps.slots.status();
    const granted = config.remoteLand.get(from.toLowerCase()) ?? new Set<string>();
    const lands = (projects ?? [...granted]).filter((p) => granted.has(p) && config.projects.get(p)?.land !== undefined);
    const busy = st.holders.length;
    return { platform: m.platform, cpus: m.cpus, load_per_core: m.load_per_core, slots: { size: st.size, busy, queued: st.queue.length }, lands, room: busy < st.size && m.load_per_core < config.landRoomLoad };
  }

  /**
   * `land` (§4 step 3): checked and its ref fetched before the slot, so a wrong grant, repo, ref or sha
   * is refused at once and costs the placer a round trip, not a run. Accepted, it queues for the slot
   * (once the reply has gone) and answers its place in the queue.
   *
   * The land is recorded before the first await (BOB-301): through a fetch slower than the placer's
   * reply wait, `land_status` answers it queued, so the placer follows it rather than placing it again,
   * and another land of the same worker is refused. A refusal after that is also the land's ended event.
   */
  async accept(from: string, req: string, r: LandRequest): Promise<{ stage: "queued"; position: number }> {
    const { config, store } = this.deps;
    if (!config.remoteLand.get(from.toLowerCase())?.has(r.project)) throw new LandRefused(`${from} may not land ${r.project} here: its remote entry's land doesn't list it`);
    const project = config.projects.get(r.project)!;
    const land = project.land!;
    if (!isValidSegment(r.by)) throw new LandRefused(`by "${r.by.slice(0, 40)}" isn't a BobNet name`);
    const laptop = from.split("@")[1]!;
    const ref = `refs/bobnet/land/${laptop}/${r.worker}`;
    if (r.ref.toLowerCase() !== ref.toLowerCase()) throw new LandRefused(`the land ref of ${r.worker} from ${laptop} is ${ref}, not ${r.ref}`);
    if (store.openRemoteLands().some((l) => l.sender.toLowerCase() === from.toLowerCase() && l.worker === r.worker)) throw new LandRefused(`a land of ${r.worker} is already here`);
    store.pruneRemoteLands(new Date(Date.now() - LAND_KEEP_MS).toISOString());
    const record = (stage: string, fields: Record<string, unknown>) => {
      const event = { v: 2, event: "land", req, stage, ...fields };
      store.putRemoteLand({ req, sender: from, project: r.project, worker: r.worker, sha: r.sha, stage, event: JSON.stringify(event) });
      return event;
    };
    record("queued", { position: this.position() });
    try {
      await this.check(r, laptop, project, land.target?.remote ?? "origin");
    } catch (err) {
      const why = err instanceof LandRefused ? err.message : `the land on ${this.laptopName()} failed to start: ${(err as Error).message}`;
      const ended = record("ended", { outcome: "refused", output: why });
      // After the refusal's reply: a placer still waiting for that drops this; one that asked land_status meanwhile follows the land to here.
      setImmediate(() => this.deps.emit(from, ended));
      throw err;
    }
    const position = this.position();
    record("queued", { position });
    // After this turn, so the reply goes first: every event comes after it.
    setImmediate(() => void this.run(from, req, r, laptop));
    return { stage: "queued", position };
  }

  /** Where a land queued now stands: 0 with the slot free and none waiting for it. */
  private position(): number {
    const st = this.deps.slots.status();
    return st.holders.length < st.size && st.queue.length === 0 ? 0 : st.queue.length + 1;
  }

  /** `land`'s checks that wait (§4 step 3): the repo against this laptop's clone, the ref fetched, and its sha. */
  private async check(r: LandRequest, laptop: string, project: ProjectConfig, remote: string): Promise<void> {
    const clone = project.path;
    const url = await git(clone, ["remote", "get-url", remote]).catch(() => "");
    const mine = repoName(url);
    if (!mine || mine.toLowerCase() !== r.repo.toLowerCase()) throw new LandRefused(`this laptop's clone of ${r.project} (${clone}) is ${mine ?? "no owner/name repository"} on ${remote}, not ${r.repo}`);
    const local = landingRef(laptop, r.worker);
    const env = { ...workerEnv(process.env), ...project.env };
    const f = await runCommand(["git", "fetch", "--no-tags", remote, `+${r.ref}:${local}`], clone, env, 120_000);
    if (f.code !== 0) throw new LandRefused(`git fetch ${remote} ${r.ref} failed (exit ${f.code}): ${f.output.slice(-1000)}`);
    const got = await git(clone, ["rev-parse", local]).catch(() => "");
    if (got !== r.sha) {
      await git(clone, ["update-ref", "-d", local]).catch(() => "");
      throw new LandRefused(`${r.ref} is at ${got.slice(0, 12) || "nothing"}, not the sha sent (${r.sha.slice(0, 12)})`);
    }
  }

  /** `land_status` (§4 step 5): the latest stage of a land `from` asked for, or unknown. */
  status(from: string, id: string): Record<string, unknown> {
    const row = this.deps.store.remoteLand(id);
    if (!row || row.sender.toLowerCase() !== from.toLowerCase()) return { id, stage: "unknown" };
    const { v: _v, event: _e, req: _r, ...latest } = JSON.parse(row.event) as Record<string, unknown>;
    return { id, ...latest };
  }

  /** At start (§6): a land this supervisor was running when it stopped ended with it, `lost`; the placer hears it once registered. */
  lostAtStart(queue: (to: string, body: Record<string, unknown>) => void): void {
    for (const row of this.deps.store.openRemoteLands()) {
      const ended = { v: 2, event: "land", req: row.req, stage: "ended", outcome: "lost", output: "This host's supervisor restarted mid-land, so the land's run died with it." };
      this.deps.store.putRemoteLand({ ...row, stage: "ended", event: JSON.stringify(ended) });
      this.deps.audit(row.sender, "remote:land:lost", { message: row.req, worker: row.worker });
      queue(row.sender, ended);
    }
    this.deps.store.pruneRemoteLands(new Date(Date.now() - LAND_KEEP_MS).toISOString());
  }

  /** The land in the slot (§4 step 4): the worktree at the sha, the tip check, prepare, env, the command, then its outcome. */
  private async run(from: string, req: string, r: LandRequest, laptop: string): Promise<void> {
    const { config, slots } = this.deps;
    const project = config.projects.get(r.project)!;
    const land = project.land!;
    const say = (fields: Record<string, unknown>) => {
      const body = { v: 2, event: "land", req, ...fields };
      const row = this.deps.store.remoteLand(req);
      if (row) this.deps.store.putRemoteLand({ ...row, stage: String(fields["stage"]), event: JSON.stringify(body) });
      this.deps.emit(from, body);
    };
    // Said once the slot is free and the fetched ref gone: the placer that hears it ended can land again here.
    let ended: [LandOutcome, Record<string, unknown>] = ["refused", { output: "the land ended without an outcome" }];
    const end = (outcome: LandOutcome, fields: Record<string, unknown> = {}) => void (ended = [outcome, fields]);
    const release = await slots.acquire(`remote:${laptop}/${r.worker}`, r.author.name, `land ${r.project} for ${r.by}@${laptop}`);
    const index = this.takeIndex(r.project);
    try {
      const wt = await this.worktree(r.project, index, r.sha).catch((err: Error) => {
        throw new LandRefused(`the land worktree: ${err.message}`);
      });
      const author = { GIT_AUTHOR_NAME: r.author.name, GIT_AUTHOR_EMAIL: r.author.email, GIT_COMMITTER_NAME: r.author.name, GIT_COMMITTER_EMAIL: r.author.email };
      const env: Record<string, string> = { ...workerEnv(process.env), ...project.env, ...author, GIT_EDITOR: "true" };
      const step = async (what: string, argv: string[], timeoutMs = 120_000) => {
        const s = await runCommand(argv, wt, env, timeoutMs);
        if (s.code !== 0) throw new LandRefused(`${what}: ${argv.join(" ")} ${s.timedOut ? "timed out" : `failed (exit ${s.code})`}:\n${s.output.slice(-2000)}`);
        return s.output;
      };
      // A run cut off mid-rebase leaves it open in the kept worktree.
      await runCommand(["git", "rebase", "--abort"], wt, env, 60_000);
      await step("the checkout", ["git", "reset", "-q", "--hard", r.sha]);
      await step("the checkout", ["git", "clean", "-ffdq"]);

      // ADR 0002 §4.6's tip check, as doLand does it, in the land worktree and as the worker's author.
      const target = land.target;
      const onto = target && `${target.remote}/${target.branch}`;
      const fetchTip = async (): Promise<string | null> => {
        const f = await runCommand(["git", "fetch", "--no-tags", target!.remote, target!.branch], wt, env, 120_000);
        return f.code === 0 ? git(wt, ["rev-parse", onto!]) : null;
      };
      const contains = async (tip: string) => (await runCommand(["git", "merge-base", "--is-ancestor", tip, "HEAD"], wt, env, 60_000)).code === 0;
      let base: string | null = null;
      let rebased: { from: string; to: string } | null = null;
      if (target) {
        base = await fetchTip();
        if (base === null) throw new LandRefused(`the tip check: git fetch ${target.remote} ${target.branch} failed`);
        if (!(await contains(base))) {
          const rb = await runCommand(["git", "rebase", onto!], wt, env, 300_000);
          if (rb.code !== 0) {
            await runCommand(["git", "rebase", "--abort"], wt, env, 60_000);
            return end("stale", { stale: "behind", base, output: tailOf(rb.output) });
          }
          rebased = { from: r.sha, to: await git(wt, ["rev-parse", "HEAD"]) };
        }
      }
      if (land.prepare) await step("prepare", land.prepare, PREPARE_TIMEOUT_MS);
      if (land.envCommand) Object.assign(env, parseExports(await step("the environment", land.envCommand, 60_000)));
      const missing = land.requiresEnv.filter((k) => !env[k]);
      if (missing.length > 0) throw new LandRefused(`the environment: ${missing.join(", ")} must be set on ${this.laptopName()}`);

      const head = await git(wt, ["rev-parse", "HEAD"]);
      say({ stage: "running", head });
      // BOB-347, as doLand: the marker frees the slot; the worktree index stays busy until the command ends.
      let freed = false;
      const c = await runCommand(land.command, wt, env, land.timeoutMinutes * 60_000, (line) => {
        if (line !== LAND_FREE_SLOT || freed) return;
        freed = true;
        this.deps.audit(from, "remote:land:slot-freed", { message: req, worker: r.worker });
        release();
      });
      const ok = c.code === 0;
      const held = !ok && !c.timedOut && land.heldExit !== undefined && c.code === land.heldExit;
      let stale = false;
      if (!ok && !held && target) {
        const after = await fetchTip();
        stale = after !== null && after !== base && !(await contains(after));
      }
      const flaky = !ok && !held && !stale && !c.timedOut && land.flakyExit !== undefined && c.code === land.flakyExit;
      const outcome: LandOutcome = ok ? "landed" : held ? "held" : stale ? "stale" : flaky ? "flaky" : "failed";
      end(outcome, {
        ...(stale ? { stale: "moved" } : {}),
        code: c.code,
        timed_out: c.timedOut,
        output: tailOf(c.output),
        pushed: ok ? await git(wt, ["rev-parse", "HEAD"]) : null,
        base,
        rebased,
      });
    } catch (err) {
      const why = err instanceof LandRefused ? err.message : `the land on ${this.laptopName()} failed to run: ${(err as Error).message}`;
      end("refused", { output: why });
    } finally {
      this.busy.get(r.project)?.delete(index);
      release();
      await git(project.path, ["update-ref", "-d", landingRef(laptop, r.worker)]).catch(() => "");
      const [outcome, fields] = ended;
      this.deps.audit(from, `remote:land:${outcome}`, { message: req, worker: r.worker, ...(fields["code"] !== undefined ? { code: fields["code"] } : {}) });
      say({ stage: "ended", outcome, ...fields });
    }
  }

  /** The lowest slot index with no land of this project in its worktree: one per project and slot (§4). */
  private takeIndex(project: string): number {
    const used = this.busy.get(project) ?? new Set<number>();
    this.busy.set(project, used);
    let i = 0;
    while (used.has(i)) i++;
    used.add(i);
    return i;
  }

  /** The project's land worktree for slot `index`, under state_dir, made detached from its clone and kept (its node_modules warm). */
  private async worktree(project: string, index: number, sha: string): Promise<string> {
    const dir = join(this.deps.config.stateDir, "land", project, String(index));
    if (existsSync(join(dir, ".git"))) return dir;
    mkdirSync(join(this.deps.config.stateDir, "land", project), { recursive: true });
    const clone = this.deps.config.projects.get(project)!.path;
    await git(clone, ["worktree", "prune"]).catch(() => "");
    await git(clone, ["worktree", "add", "--detach", dir, sha]);
    return dir;
  }

  private laptopName(): string {
    return this.deps.laptop() ?? "this host";
  }
}

/** Where the host fetches a placer's land ref to: its own, per laptop and worker. */
const landingRef = (laptop: string, worker: string) => `refs/bobnet/landing/${laptop}/${worker}`;

const tailOf = (output: string) => (output.length > LAND_OUTPUT_MAX ? `…${output.slice(-LAND_OUTPUT_MAX)}` : output);
