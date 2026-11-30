import { type RemoteLand, type RemoteRequestV2, RoomReply } from "@bobnet/protocol";
import type { Logger } from "@bobnet/client/log";
import { repoName } from "./ci-poll.ts";
import type { ProjectConfig, SupervisorConfig } from "./config.ts";
import { git, runCommand } from "./proc.ts";
import { readHoldFile } from "./slots.ts";
import { workerEnv } from "./worker.ts";

// The placer (ADR 0020 §2-§6; BOB-190 design A §3, §4, §6): the supervisor whose worker called land
// decides where it runs. It asks its land hosts for room, pushes the worker's HEAD to a land ref on
// the project's remote, sends `land` to the chosen host and follows its events to the end. The Mac
// is the fall-back, never ranked against the hosts. It never re-places a land by itself.

/** A quiet land is asked about after this long, and after 3 quiet asks in a row the git check decides (§6). */
export const LAND_QUIET_MS = 60_000;
const QUIET_ASKS = 3;

type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;
type Reply = Record<string, unknown>;

export interface PlacerDeps {
  config: SupervisorConfig;
  /** This laptop's name on BobNet (null before it registered). */
  laptop: () => string | null;
  platform: () => string;
  /** The supervisor's address on a laptop, or why there is none to send to (offline, not on BobNet). */
  target: (laptop: string) => Promise<string>;
  /** One request sent and waited for: its reply, or null with none in time; `onSent` has its message id. */
  ask: (to: string, body: RemoteRequestV2, opts?: { onSent?: (messageId: string) => void; refuseQueued?: string }) => Promise<Reply | null>;
  /** Whether two addresses are the same, as the broker reads them. */
  same: (a: string, b: string) => boolean;
  sleep: Sleep;
  log: Logger;
}

export interface PlaceInput {
  project: ProjectConfig;
  worker: string;
  worktree: string;
  head: string;
  author: { name: string; email: string };
  by: string;
  env: Record<string, string>;
  /** A progress line for the worker's row and the orchestrator. */
  progress: (line: string) => void;
  /** The host took the land: its slot run starts. */
  accepted: (host: string) => void;
}

export type Placed =
  /** Here, as today; `line` says why when a placement was tried. */
  | { where: "here"; line: string | null }
  /** Nothing ran: the land ref couldn't be pushed (§6). */
  | { where: "refused"; why: string }
  /** It ran on `host` and ended as `event` says. */
  | { where: "there"; host: string; line: string; event: RemoteLand };

interface Candidate {
  host: string;
  to: string;
  room: RoomReply;
  index: number;
}

interface Follow {
  to: string;
  events: RemoteLand[];
  wake: (() => void) | null;
}

export class LandPlacer {
  private readonly deps: PlacerDeps;
  /** The lands this process sent, by message id, and the events come for each. */
  private readonly follows = new Map<string, Follow>();

  constructor(deps: PlacerDeps) {
    this.deps = deps;
  }

  /** Whether a project's lands are placed at all (§3 step 1): it declared Linux, and this laptop has land hosts. */
  placeable(project: ProjectConfig): boolean {
    return project.land?.linux === true && this.deps.config.landHosts.length > 0;
  }

  async place(input: PlaceInput): Promise<Placed> {
    const { project } = input;
    if (!this.placeable(project)) return { where: "here", line: null };
    const me = this.deps.laptop() ?? "this laptop";
    // The hold file is read here, and the land command answers "held" by reading it: a held land stays where it can be.
    const hold = project.holdFile ? readHoldFile(project.holdFile) : null;
    if (hold) return { where: "here", line: `Ran on ${me}: ${project.key} is held (${hold.reason}), and the hold is read here.` };

    const whys: string[] = [];
    const candidates = await this.candidates(project.key, whys);
    if (candidates.length === 0) return { where: "here", line: `Ran on ${me}, the fall-back: ${whys.join("; ")}.` };

    const land = project.land!;
    const remote = land.target?.remote ?? project.rebase?.remote ?? "origin";
    const repo = repoName(await git(input.worktree, ["remote", "get-url", remote]).catch(() => ""));
    if (!repo) return { where: "here", line: `Ran on ${me}, the fall-back: ${remote}'s URL names no owner/name repository.` };
    const ref = `refs/bobnet/land/${me}/${input.worker}`;
    const pushed = await runCommand(["git", "push", "--force", remote, `${input.head}:${ref}`], input.worktree, input.env, 120_000);
    if (pushed.code !== 0) return { where: "refused", why: `The land ref: git push --force ${remote} HEAD:${ref} failed (exit ${pushed.code}), so nothing ran:\n${pushed.output.slice(-2000)}` };

    try {
      const tipBefore = land.target ? await git(input.worktree, ["rev-parse", `${land.target.remote}/${land.target.branch}`]).catch(() => null) : null;
      const anyRoom = candidates.some((c) => c.room.room);
      for (const c of candidates) {
        const body: RemoteRequestV2 = { v: 2, op: "land", project: project.key, repo, ref, sha: input.head, author: input.author, worker: input.worker, by: input.by };
        const sent = await this.send(c, body);
        if ("why" in sent) {
          whys.push(sent.why);
          continue;
        }
        input.accepted(c.host);
        const position = typeof sent.position === "number" ? sent.position : 0;
        input.progress(position > 0 ? `land: queued on ${c.host} (${ordinal(position)})` : `land: running on ${c.host}`);
        const state = `${position > 0 ? `queued ${ordinal(position)}` : "slot free"}${anyRoom ? "" : "; no land host had room"}`;
        const line = `Ran on ${c.host} (load ${c.room.load_per_core}/core, ${state}${whys.length ? `; ${whys.join("; ")}` : ""}; ${me} is the fall-back).`;
        const event = await this.follow(c, sent.req, input, tipBefore);
        return { where: "there", host: c.host, line, event };
      }
      return { where: "here", line: `Ran on ${me}, the fall-back: ${whys.join("; ")}.` };
    } finally {
      void this.deleteRef(input.worktree, remote, ref, input.env);
    }
  }

  /** A land event from a host (§4 step 5): kept for the land it belongs to, from the host it went to; else logged and dropped. */
  onEvent(from: string, e: RemoteLand): void {
    const f = this.follows.get(e.req);
    if (!f || !this.deps.same(from, f.to)) {
      this.deps.log.info("a land event for no land placed here; dropped", { from, req: e.req, stage: e.stage, outcome: e.outcome });
      return;
    }
    f.events.push(e);
    f.wake?.();
  }

  /**
   * At start (§4 step 6): a land ref of this laptop's left on a project's remote belongs to a run that
   * is gone, since a land's worker dies with its supervisor. Each is deleted.
   */
  async sweep(): Promise<void> {
    const me = this.deps.laptop();
    if (!me) return;
    for (const p of this.deps.config.projects.values()) {
      if (!this.placeable(p)) continue;
      const remote = p.land!.target?.remote ?? p.rebase?.remote ?? "origin";
      const env = workerEnv(process.env);
      const listed = await runCommand(["git", "ls-remote", remote, `refs/bobnet/land/${me}/*`], p.path, env, 60_000);
      if (listed.code !== 0) {
        this.deps.log.warn("couldn't list the land refs left on the remote", { project: p.key, output: listed.output.slice(-500) });
        continue;
      }
      for (const line of listed.output.split("\n")) {
        const ref = line.split("\t")[1]?.trim();
        if (ref?.startsWith(`refs/bobnet/land/${me}/`)) await this.deleteRef(p.path, remote, ref, env);
      }
    }
  }

  /** Each host on the list asked for room at once (§3 step 2); a candidate answered in time, is Linux (or this platform), and lands the project. */
  private async candidates(project: string, whys: string[]): Promise<Candidate[]> {
    const own = this.deps.platform();
    const asked = await Promise.all(
      this.deps.config.landHosts.map(async (host, index): Promise<Candidate | string> => {
        let to: string;
        try {
          to = await this.deps.target(host);
        } catch (err) {
          return /offline/.test((err as Error).message) ? `${host} is offline` : `${host} isn't on BobNet`;
        }
        const reply = await this.deps.ask(to, { v: 2, op: "room", projects: [project] }).catch((err: Error) => err);
        if (reply instanceof Error) return `${host} couldn't be asked (${reply.message})`;
        if (!reply) return `${host} didn't answer`;
        if (reply["ok"] !== true) {
          const error = String(reply["error"] ?? "withheld");
          return /^bad request/.test(error) ? `${host} runs a supervisor without lands` : `${host} refused room: ${error}`;
        }
        const room = RoomReply.safeParse(reply);
        if (!room.success) return `${host}'s room doesn't read`;
        if (room.data.platform !== "linux" && room.data.platform !== own) return `${host} is ${room.data.platform}`;
        if (!room.data.lands.includes(project)) return `${host} has no grant for ${project}`;
        return { host, to, room: room.data, index };
      }),
    );
    const found: Candidate[] = [];
    for (const a of asked) {
      if (typeof a === "string") whys.push(a);
      else found.push(a);
    }
    // With room, the lowest load, then the list's order; then those without, the shortest queue, then the load.
    const withRoom = found.filter((c) => c.room.room).sort((a, b) => a.room.load_per_core - b.room.load_per_core || a.index - b.index);
    const without = found.filter((c) => !c.room.room).sort((a, b) => a.room.slots.queued - b.room.slots.queued || a.room.load_per_core - b.room.load_per_core || a.index - b.index);
    return [...withRoom, ...without];
  }

  /**
   * `land` sent to a candidate (§3 step 4, §6): accepted, its message id and place in the queue; refused,
   * the host's words. Unanswered, `land_status` says whether it ran: if so it is followed, else refused.
   */
  private async send(c: Candidate, body: RemoteRequestV2): Promise<{ req: string; position?: unknown } | { why: string }> {
    let req: string | null = null;
    let reply: Reply | null;
    try {
      reply = await this.deps.ask(c.to, body, {
        onSent: (id) => {
          req = id;
          this.follows.set(id, { to: c.to, events: [], wake: null });
        },
        refuseQueued: `${c.host} dropped as the land was sent`,
      });
    } catch (err) {
      if (req) this.follows.delete(req);
      return { why: (err as Error).message };
    }
    const id = req as string | null;
    if (!id) return { why: `${c.host} wasn't sent the land` };
    if (reply?.["ok"] === true) return { req: id, position: reply["position"] };
    if (reply) {
      this.follows.delete(id);
      return { why: `${c.host} refused: ${String(reply["error"] ?? "its reply was withheld")}` };
    }
    const status = await this.deps.ask(c.to, { v: 2, op: "land_status", id }).catch(() => null);
    const stage = status?.["ok"] === true ? status["stage"] : undefined;
    if (stage === "queued" || stage === "running" || stage === "ended") return { req: id, position: status!["position"] };
    this.follows.delete(id);
    return { why: `${c.host} didn't answer the land` };
  }

  /** Waits for the land's ended event (§4 step 5); a quiet host is asked, and after 3 quiet asks git decides (§6). */
  private async follow(c: Candidate, req: string, input: PlaceInput, tipBefore: string | null): Promise<RemoteLand> {
    const f = this.follows.get(req)!;
    let misses = 0;
    let running = false;
    try {
      for (;;) {
        const e = await this.next(f, LAND_QUIET_MS);
        if (e) {
          if (e.stage === "ended") return e;
          if (e.stage === "running" && !running) input.progress(`land: running on ${c.host}`);
          running ||= e.stage === "running";
          misses = 0;
          continue;
        }
        const status = await this.deps.ask(c.to, { v: 2, op: "land_status", id: req }).catch(() => null);
        if (status?.["ok"] === true && typeof status["stage"] === "string") {
          const { v: _v, re: _re, req: _req, ok: _ok, id: _id, ...latest } = status;
          if (latest["stage"] === "ended") return { v: 2, event: "land", req, ...latest } as RemoteLand;
          // The host doesn't know the land: it isn't running it, so git says what became of it.
          if (latest["stage"] === "unknown") return this.gitCheck(c.host, req, input, tipBefore, `${c.host} doesn't know the land`);
          misses = 0;
          continue;
        }
        if (++misses >= QUIET_ASKS) return this.gitCheck(c.host, req, input, tipBefore, `${c.host} went quiet mid-land`);
      }
    } finally {
      this.follows.delete(req);
    }
  }

  /** The next event kept for a land, or null after `ms` with none. */
  private async next(f: Follow, ms: number): Promise<RemoteLand | null> {
    if (f.events.length > 0) return f.events.shift()!;
    const quiet = new AbortController();
    await Promise.race([new Promise<void>((resolve) => (f.wake = resolve)), this.deps.sleep(ms, quiet.signal)]);
    quiet.abort();
    f.wake = null;
    return f.events.shift() ?? null;
  }

  /**
   * The git check (§6): the target fetched, `git cherry <target> <sha>` lists no `+` commit when every
   * commit of the land is on the line, landed; otherwise, or with no target to look at, lost.
   */
  private async gitCheck(host: string, req: string, input: PlaceInput, tipBefore: string | null, why: string): Promise<RemoteLand> {
    const target = input.project.land!.target;
    const lost = (detail: string): RemoteLand => ({ v: 2, event: "land", req, stage: "ended", outcome: "lost", output: `${why}; ${detail}` });
    if (!target) return lost("the project has no land target, so git can't say whether it landed");
    const onto = `${target.remote}/${target.branch}`;
    const f = await runCommand(["git", "fetch", target.remote, target.branch], input.worktree, input.env, 120_000);
    if (f.code !== 0) return lost(`git fetch ${target.remote} ${target.branch} failed, so git can't say whether it landed`);
    const cherry = await runCommand(["git", "cherry", onto, input.head], input.worktree, input.env, 60_000);
    if (cherry.code !== 0) return lost(`git cherry ${onto} failed`);
    if (cherry.output.split("\n").some((l) => l.startsWith("+"))) return lost(`git shows your commits aren't on ${onto}`);
    const tip = await git(input.worktree, ["rev-parse", onto]);
    this.deps.log.info("a quiet host's land is on the line, by git", { host, req });
    return { v: 2, event: "land", req, stage: "ended", outcome: "landed", output: `${why}, but git shows your commits on ${onto}.`, pushed: tip, base: tipBefore };
  }

  private async deleteRef(cwd: string, remote: string, ref: string, env: Record<string, string>): Promise<void> {
    const r = await runCommand(["git", "push", remote, "--delete", ref], cwd, env, 60_000);
    if (r.code !== 0) this.deps.log.warn("couldn't delete a land ref", { ref, output: r.output.slice(-500) });
  }
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
