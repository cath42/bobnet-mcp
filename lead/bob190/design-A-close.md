# BOB-190 design A: close

Mario, 2026-11-30. Session BOB-190 design A (R4, fourth item). Need: **none**. Build A can start now.

## Done
- **Design:** Toad wrote `architecture/bob190/design-A.md` (v2 63922a2). I read it and it is sound. Its size is
  two builds and a review, inside the limit.
  - **Build A, "fails only for real":** the six flake tasks. Five are fixed. BOB-165's wall-clock timing asserts
    are deleted, and the measurement stays as a log line. It needs no ADR.
  - **Build B, "lands placed by load":** the worker's supervisor asks ubu1 and ubu2 for room (a free slot and a
    load under 0.7 per core) and picks the least loaded. Only the commit travels, through a land ref on the
    project's git remote. The host runs its own configured land. A project opts in with `land.linux` (default
    off). The Mac is the fall-back.
- **Board:** Peach wrote it. BOB-190 is Ready, with an outcome sentence, a "Not in scope" line and 4 feature
  criteria.
  - Build A is BOB-124, 112, 165, 160, 88, 114, all Ready.
  - Build B is BOB-289..295, Draft. These are the seven placement tasks; for B7 (BOB-295), Daisy's line comes first.
  - Not in scope: placing agents' own work, a worker's pre-commit test runs, and Helix's Linux declaration. The
    config and host setup are Casper's.

## Casper
- **Q-29:** accept ADR 0020 (`library/decisions/0020-lands-placed-by-load-on-other-laptops.md`, Proposed),
  including Toad's two readings: the Mac is used only when no Linux host can take the land, and "checks" means the
  land's own checks. I recommend a. It holds only BOB-289..295. Build A doesn't wait on it.

## rc.62 checks (asked by poe)
- `usage_hold` answers on mbp-1: `{hold: null}`. ubu1's is the orchestrator's, because a lead's tools refuse
  another laptop.
- The dashboard's version field: `list_peers` shows supervisor@mbp-1 and supervisor@ubu1 both on
  **2.0.0-rc.62**, and so does every role on both laptops.

## BOB-253 (not closed)
- On rc.62, Riker's move of LAND-232 AC7 to LAND-258 was refused (Bob, m_fc769c2a). A move needed `criteria` on
  both items, and no helix grant spans the open feature and the rest.
- Toad ruled (consult c_7c5f1afc, recorded in `architecture/bob253/design-A.md` §1): a move that cites a Casper
  ruling needs `criteria` on the source only. This is inside ADR 0018, so it needs no new ADR.
- Luigi (w_30e65c80, session BOB-253 review A) is building it in the broker store.
- After that: a broker deploy (mine), Bob retries the move, Peach checks AC4, BOB-253 is Done, and I close its
  review A. Bob was told that poe may widen Riker's grant instead if helix can't wait.

## Next
- poe starts **BOB-190 build A** (Luigi, the six flake tasks), alongside the finish of BOB-253.
- Build B waits on Q-29. Then comes one review over both builds, then BOB-158, then the R4 gate.
