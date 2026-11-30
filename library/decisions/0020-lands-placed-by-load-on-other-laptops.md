---
status: accepted
date: 2026-11-29
decision-makers: [Toad]
feature: BOB-190
---
# A land may run on another laptop, placed by load, with its commit sent through the project's git remote

- **Status:** accepted (Casper, Q-29 a, 2026-11-29: both readings as written; proposed by Toad). This is for BOB-190 (session
  `BOB-190 design A`), and the build is `architecture/bob190/design-A.md` §2-§6, build B. It extends
  ADR 0002 (landing) §3 and §5, and ADR 0007's remote ops. Line numbers are at 4f63b39.

## Context

- **The need.** Casper's ruling (Q-25, 2026-11-29): lands are spread by load across the machines with
  room, which are ubu1 and the coming ubu2, both Linux, with a fall-back to the Mac. A project
  says whether its land can run on Linux.
- **Today a land runs where its worker runs.** It runs in the worker's worktree, in that laptop's
  run slot (`packages/supervisor/src/supervisor.ts:2899-3007`; ADR 0002 §2, §3). On mbp-1, at a load
  of 11-32 on 8 cores, good commits fail on timing (BOB-190, LAND-110).
- **Supervisors already act for each other.** There are `v: 2` ops with a grant each in the target's
  `remote` entry (`packages/protocol/src/remote.ts:44-78`, `config.ts:232-237`). `upgrade` already
  runs long work on the target, and it is answered first and then reported in stages
  (`RemoteUpgrade`, `remote.ts:110`).
- **Nothing reports load.** The laptop snapshot (`frames.ts:208`) has no load or slots.

## Options

1. **A fixed host per project.** Simple, but Casper ruled it out ("not a fixed machine per job or
   project").
2. **The broker places lands** from the snapshots. That is a scheduler in the broker, on data up to
   60 s old (the snapshot's heartbeat), and the broker would hold work it can't run.
3. **The placer asks the hosts when a land is called, and sends the commit through git.** The
   worker's supervisor asks each host for `room` and picks one. It pushes HEAD to a land ref on the
   project's remote, and the host runs its **own** configured land on that sha.
4. **Copy the worktree** (rsync or a bundle over BobNet). The brief rules this out: never a file copy.
   It would also need a channel for large bodies that BobNet doesn't have.

## Decision

Option 3.

1. **Room.** Each supervisor knows its own load per core (`os.loadavg()[0] / cpus`). Its room is
   a free run slot and a load per core under `land_room_load` (default 0.7). A new op, `room`,
   answers with platform, cpus, load per core, slots, and the asked projects it may land for the
   asker. The snapshot carries the same values as optional fields.
2. **The choice is the placer's**, made when a worker calls `land`. These go to the Mac: a project
   with no `land.linux`, a placer with no `land_hosts`, a held project. Otherwise the placer asks the
   hosts. It picks the candidate with room and the lowest load. If none has room, it picks the one
   with the shortest queue. If there is no candidate at all, the land runs on the Mac and says why.
3. **Only commits travel.** The placer pushes HEAD to `refs/bobnet/land/<laptop>/<worker>` on the
   project's remote, and deletes it after the land. The host fetches that ref and checks the sha.
   It never receives a command, path, env or file. It runs the land command, `prepare`, env and
   target from **its own** config for that project.
4. **A new op, `land`, answered at once and reported by events** (`queued`, `running`, `ended`), as
   `upgrade` is. `land_status` reads a land's latest stage. The host keeps its lands for 24 h.
5. **ADR 0002 holds on the host.** The land runs in the host's run slot, through the hooks, as the
   worker's author. The tip check and the rebase run in the slot, and the outcomes are classified
   the same way. "One attempt per HEAD" stays the placer's (`refusedHeads`), so the supervisor
   never re-places a land by itself.
6. **A new outcome, `lost`.** The host went quiet or restarted mid-land, and git shows that the
   commits aren't on the line. Like `stale`, it doesn't count against the HEAD. If git shows they
   are on the line, the outcome is `landed`.
7. **Grants.** A host's `remote` entry gains `land: [projects]`, granted to a supervisor address.
   A project's `land.linux` (default false) is the project's declaration. Both are Casper's config.
8. **Additive.** An older host refuses `room` and `land` as bad requests and is never a candidate.
   An older placer never sends them. An older snapshot has no load, and the dashboard shows none.

## Consequences

- The Mac's load no longer decides whether a land passes. The worker, its tools and its result
  work as before, plus one line that says where the land ran.
- A host runs the project's code at commits another laptop pushed. That is the trust every land
  already carries, and Casper grants it per project and per sender.
- Each host needs its own clone, a warm land worktree, and push rights to the project's remote.
  Setting them up is Casper's job and poe's.
- A held project lands on the Mac, because the hold file is read there. A project that moves its
  hold to the remote side (Helix's integrator) would lift that limit later.
- A host cut off from the broker may still push a land the placer called lost. The line then has
  the commits, and the next land rebases them away. The cost is one run, and nothing is pushed
  twice.
- The pattern is "the supervisor runs a granted, configured job of its own on a sha another laptop
  pushed". Placing workers later can reuse `room`. It cannot reuse the commit-only transfer, because
  workers need their tree.
