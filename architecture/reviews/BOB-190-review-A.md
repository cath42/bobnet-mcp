# BOB-190 review A: builds A and B, architecture (Toad, 2026-11-30)

Range: build A `611d40c..c40c408` (BOB-124, 112, 165, 160, 88, 114) and build B `c40c408..f2f4996` (BOB-289..295)
on v2. Checked against ADR 0020, `architecture/bob190/design-A.md` §2-§7 and §9, ADR 0002 §4-§6, and each task's
criteria on the board. Mario's points are from `lead/bob190/build-A-close.md` and `build-B-close.md`. Line numbers
are at `f2f4996`.

**Verdict: pass with majors. 0 blockers, 1 major (M1, BOB-301), 4 minors (BOB-302..305).** Every task's criteria
are met. M1 is against ADR 0020 §5, not a criterion. It must be fixed before a release turns placement on.
Placement is off by default (BOB-190 AC4), so the rc can carry builds A and B as they are, as long as nobody sets
`land.linux` and `land_hosts` until M1 lands.

At `f2f4996` I re-ran:
- `supervisor`: `test/land-remote.test.ts` and `test/land-hosts.test.ts`, 41 passed;
- `protocol`: `test/remote.test.ts`, 99 passed, and `test/protocol.test.ts`. The ReDoS "linear" tests take 27-203
  ms each, on a load of 1.2-3.1.

## Findings

| # | Sev | Item | Where | What |
|---|---|---|---|---|
| M1 | **major** (ADR 0020 §5; design §6 row 4) | BOB-291/294 → **BOB-301** | `supervisor/src/land-host.ts:95`, `:106`; `supervisor.ts:188`; `land-placer.ts:225-229` | **One land can run on two machines.** The host fetches the land ref *before* it replies, with a 120 s timeout. It writes its `remote_lands` row only after the fetch. The placer waits 60 s for the reply (`LAND_REPLY_WAIT_MS`), then asks `land_status`. During the fetch that answers `unknown`. The placer then sends the land to the next candidate, or runs it on the Mac. Once the host's fetch ends, the host runs the same land as well, and its events are dropped because nothing follows them. ADR 0020 §5 says the supervisor never re-places a land by itself. Design §6 says "if it ran, follow it". Here `unknown` doesn't mean the land didn't run. Two fixes would work: (a) the host records the land before the fetch, and a refusal after that is an `ended` event; or (b) the accept-time fetch is bounded well inside the reply wait minus the 30 s ttl (e.g. 20 s), and refuses past it. The same-worker duplicate check (`:87`) also has to hold across that await. Test: a fetch slower than the reply wait, and the land runs once. |
| m1 | minor | BOB-293 → BOB-302 | `land-placer.ts:106`, `:287-289` | When the git check finds the land on the line, it returns `pushed` = the target's tip and `base` = `tipBefore`. `tipBefore` was read without a fetch, although design §4 step 6 says "after a fetch". The range `base..tip` can include other lands' commits, so their `Fixes:` trailers are reported again under this worker's push. Those bugs' fixes did land, so the board is not wrong about them. |
| m2 | minor | BOB-289/293 → BOB-303 | `protocol/src/remote.ts:44` | Nobody has pushed `refs/bobnet/land/*` to GitHub yet. Design §4's fall-back, a `bobnet-land/...` branch, changes `LAND_REF`, and a host on the older regex refuses the new ref, so that change is not additive. See ruling 3. |
| m3 | minor | BOB-114, BOB-165 → BOB-304 | `supervisor/test/requester.test.ts:328`, `copies.test.ts:818`; `protocol/test/protocol.test.ts:148` | Two absences are asserted when the call returns, with no later signal, so a wrong note sent after the return would not fail them. One ReDoS test title still says "in a few ms" but asserts no time. |
| m4 | minor | BOB-190 → BOB-305 (Peach) | `library/usecases/0004-land-committed-work.md` | The use case still says a land runs on the agent's laptop. The uc0004 view now draws placement (below). Use cases are the PO's. |

BOB-299 (a host's shutdown doesn't stop or wait for a remote land's child) is already in the backlog. I agree it
is minor, because the next start marks the land `lost`, and that doesn't burn the HEAD.

## Rulings on Mario's four points

1. **Tip check and rebase before `prepare` (design §4 lists `prepare` first): accepted. The design is amended.**
   Luigi's order is the better one. A rebase can bring a lockfile change, so `prepare` must run on the tree that is
   tested. A `stale, behind` then costs no install. ADR 0020 §5 only requires that the tip check and the rebase run
   in the slot (`land-host.ts:173-185`, inside the slot taken at `:145`), so the ADR holds. Design §4 step 4 now
   says the order as built (amended in this commit).
2. **The ended event's `stale: behind|moved` and `base`: accepted. The design is amended.** Both are needed.
   `stale` decides the worker's words, and in either case nothing is burnt (`supervisor.ts`, `landedThere`).
   `base` is the host's `tipBefore`, and the placer reads the fixes from `base..pushed`, as a local land does. Both
   are optional in `RemoteLand`'s loose schema (`remote.ts:164-179`), and an older placer drops every land event in
   any case. That is additive under ADR 0020 §8. Design §4 step 5 now lists them.
3. **`refs/bobnet/land/*` on GitHub, untested: not a blocker, but settle it before the rc (BOB-303).** Git lets a
   push create refs outside `refs/heads` and `refs/tags`. As far as I know, GitHub refuses only its hidden
   namespaces (`refs/pull/*`). If I'm wrong, though, the fall-back changes a wire regex after release. Before the
   review's rc, someone who may push (not me) should push a throwaway ref `refs/bobnet/land/probe/x` to
   `cath42/bobnet-mcp` and then delete it. If GitHub refuses it, widen `LAND_REF` in the same rc to also accept
   `refs/heads/bobnet-land/<laptop>/<worker>`, and add a `branches-ignore: bobnet-land/**` to the CI workflows.
4. **The ReDoS "linear" tests rely on the test timeout: accepted.** That follows design §7: a land asserts nothing
   about how fast the machine is. The bound still catches backtracking. Each input runs 4 times (a warm-up and
   the best of 3). A backtracking pattern on 200 KB takes seconds per call. The protocol package uses vitest's
   5 s default, and the whole test takes 27-203 ms, so the headroom is about 25×. Under the land's 4-5× slowdown
   it still passes. What it would no longer catch is a slightly superlinear pattern, and no timing-free test
   catches that either. Keep the logged numbers, as they are now.

## Per item

### Build A: pass

- **BOB-124:** `broker/vitest.config.ts:23` sets 30 s for tests and hooks, with the supervisor's comment.
- **BOB-112:** the 103 features go in through one `importBoard` into a fresh board (`board-status.test.ts:199-216`),
  and the assertions are unchanged.
- **BOB-165:** the two `toBeLessThan(1000)` asserts are gone from `board-scale`. The protocol and exit `fastest()`
  asserts and the `upgrade.test` 5 s assert went too, and the measurements are logged. See ruling 4.
- **BOB-160:** `Date` is held for the whole file before `iso()` (`dashboard.test.ts:26-30`), and there are no
  per-describe holds. A new test proves the drift and the hold.
- **BOB-88:** the test builds its own fixture: 20 of 20 runs and alone with `-t` (`packages/bob190-build-A-results.md`).
- **BOB-114:** the commit (`79ed82e`) lists each `tick(20)` and its positive signal. Two of them are weak (m3).

### Build B: pass, except M1

- **BOB-289 (protocol):** `room`, `land` and `land_status` are strict `v: 2` ops. `land` carries no command,
  path or env (ADR 0020 §3). `LAND_REF`, the sha and the repo are bound by regex. The snapshot fields are
  optional, so an old snapshot parses, and an old target refuses the new ops as a bad request (ADR 0020 §8).
- **BOB-290 (config):** `land.linux` defaults to false and `land_hosts` to `[]`, so every land stays on the Mac
  (BOB-190 AC4; `land-hosts.test.ts`). A `land` grant for a project that isn't configured here, or has no land
  command here, is refused at parse (`config.ts:597-603`), as `spawn`'s is.
- **BOB-291 (host, serving):** before the slot, the host checks the grant, `by`, the ref (which it rebuilds from
  the sender's laptop, so a placer can't name another laptop's ref), the repo against its clone's remote, the
  fetch and the sha (`land-host.ts:78-101`). The sender must be in the remote list (`supervisor.ts:2305`). The
  slot holder is `remote:<laptop>/<worker>`, and the land runs in a detached worktree per project and slot under
  `state_dir`.
- **BOB-292 (host, running):** the host resets and cleans, runs the tip check and rebase as the author, then
  `prepare`, env and the command, with `GIT_AUTHOR_*`/`GIT_COMMITTER_*` taken from `author`. It classifies the
  result as `doLand` does. `refused` covers every step before the command, so the HEAD isn't burnt. The 24 h store
  and `land_status` are there, and `lostAtStart` goes through the outbox. The host reports no `slot_run`
  (`onSlotGranted` finds no worker for `remote:`), as design §5 says.
- **BOB-293 (placer):** the choice follows design §3 exactly. A held project, no `linux` or no hosts means the Mac.
  Among hosts with room, the lowest load wins, then the list's order. With no room, the shortest queue wins. A
  refusal goes to the next host, then to the Mac. The placer pushes and deletes the land ref, and the start-up
  sweep removes leftovers. It finishes like a local land, and `refusedHeads` is set only on `flaky` and `failed`.
  The slot run is `land@<host>`, and the first line says where the land ran and why.
- **BOB-294 (failures):** there is one test per row of §6. Apart from M1, the "no reply" row behaves as designed.
- **BOB-295 (dashboard):** this follows Daisy's line (`design/BOB-190/b7-laptops-load.md`): each line appears only
  when its fields are there, a stale report hides the holders, and the look is from `style.css`. The broker passes
  the fields through, and a test pins that.

BOB-190's own criteria 1-3 (the ubu1 runs) stay open for the order Mario set in the build B close. Criterion 4 is
met by BOB-290's config test, and Peach can check it.

## Library (design §9)

`library/architecture/model.c4` has two new supervisor components, **Land placer** (`land-placer.ts`) and
**Land host** (`land-host.ts`, `proc.ts`), and their relations: the placer to the run slot (the fall-back), to
GitHub (the land ref) and to the broker (the `room`, `land` and `land_status` ops); the router to the host; the
host to its slot, to GitHub, to the store and to the broker (events). The Router, Run slot, Supervisor store and
laptop node descriptions now mention ADR 0020. The `uc0004` view in `views.c4` now draws the placed land from end
to end. `check-library.mjs`: 0 problems. `likec4 validate` wasn't run: there is no local likec4, and npx was
refused here. The edits only reuse constructs the files already have.

## Re-check of M1 (BOB-301), at v2 `cc9ac83`

**Closed.** It meets ADR 0020 §5, design §6 row 4 and BOB-301's criterion ("a fetch slower than the reply wait,
and the land runs once"), and it adds no new break. This is fix (a) from M1.

- **Recorded before the first await.** `accept` runs the synchronous checks (grant, `by`, ref, same-worker
  duplicate, `land-host.ts:84-91`) and then writes the `remote_lands` row as `queued` (`:92-98`). After that comes
  the first await, `check()` with the repo, the 120 s fetch and the sha (`:100`, `:122-136`). So `land_status`
  (`:139-144`) answers `queued` all through the fetch, never `unknown`. When the placer's 60 s reply wait runs
  out (`supervisor.ts:188`), it asks `land_status`, gets `queued` and follows the land there
  (`land-placer.ts:225-227`). It no longer re-places it. The ADR's "never re-places a land by itself" holds.
- **The duplicate check holds across the await.** The row is open (`stage != 'ended'`, `store.ts:801`) from
  before the fetch, so a second land of the same worker is refused at `:91` while the first one is still fetching.
- **A refusal after the record is the land's ended event.** On a refusal the row becomes `ended`/`refused`
  (`:101-106`), and that event is emitted on the next turn. Three cases:
  1. The placer is still waiting for the reply. It gets the refusal and goes to the next candidate (design §6
     row 3), then drops the event (`land-placer.ts:131-133`). If the event arrives first, it waits in `follows` and
     `send()` deletes it with the refusal (`:220-222`). Either order is harmless.
  2. The placer already follows the land. It finishes on the event as `refused`, which doesn't burn the HEAD.
  3. The event is lost. `follow()`'s quiet ask reads `ended` from `land_status` (`:247-251`).

  The refusal doesn't go to the next host, but that is §5's rule: once a land is followed, only the worker
  lands it again.
- **Restart mid-fetch.** The open row is marked `lost` at start (`lostAtStart`, `:147-156`), and the following
  placer hears that. This matches §6 row 6.
- **Test.** "the host's fetch outlasts the land reply wait …" (`test/land-remote.test.ts:664-686`) holds ubu1's
  fetch past 300 s of the broker clock. It asserts at least one `land_status`, one `land` to ubu1, none to ubu2,
  one `remote:land:landed` on ubu1 and none on ubu2, no "ran here", and the line's tip at the sha. The duplicate
  test is at `:379`. The refusal test (`:290`) now expects one ended/refused event per late refusal. Re-run on
  `cc9ac83`: `land-remote.test.ts` and `land-hosts.test.ts`, 43 passed.

No backlog capture. With M1 closed, the hold above is lifted: a release may turn on `land.linux` and
`land_hosts`, subject to BOB-303's probe before the rc (ruling 3).
