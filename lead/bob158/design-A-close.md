# BOB-158 design A: close

Mario, 2026-11-30. Session BOB-158 design A (R4, last item). Need: **casper** (Q-31, ADR 0021).

## Done
- **Design:** Toad wrote `architecture/bob158/design-A.md` and ADR 0021, Proposed (v2 fb30483). I read both and
  they are sound. The size is two builds and a review, inside the limit.
  - **The op:** poe changes a laptop's `supervisor.yaml` with one op, only the orchestrator may use it, and it
    takes either set and unset of single keys (comments kept) or a whole file that names the version it replaces.
    On poe's own laptop it runs in process; on another it needs that laptop's own `config: true` grant.
  - **Before any write:** the same check the supervisor runs at start, then a backup. The restart is the
    supervisor service at idle, or now when poe asks (Casper's Q-25).
  - **Automatic rollback:** the first start on the new file is a trial. If the supervisor isn't healthy within
    120 s, it puts the backup back and restarts on it.
  - **Keys:**
    - Hand only: the laptop's identity, upgrade, and the grants for this op.
    - Casper's: other remote grants, containment, land commands and env. The op refuses these unless his ruling
      comes with the request.
    - poe's: the rest.
  - **Workers:** the guard still denies the config folder.
  - **No broker deploy.** It needs a release and a supervisor restart on mbp-1 and ubu1.
- **Board:** Peach wrote it. BOB-158 is Ready, with the outcome sentence, a "Not in scope" line, five new
  criteria (AC5 is now BOB-190's placement config on mbp-1 and ubu1) and DoD 3 answered.
  - Build A: BOB-306..312 (the op up to the reply), Ready.
  - Build B: BOB-313..318 (restart, trial start, rollback), Draft.

## Casper
- **Q-31:** accept ADR 0021 (`library/decisions/0021-remote-config-change-with-trial-start.md`) with the op's own
  `config` grant. I recommend a. It holds BOB-306..318, both builds.
- Later, once the rc is on ubu1: his one-time hand line `config: true` for `supervisor@mbp-1` on ubu1 (this is
  in Q-31's context). The ubu1 run also still needs Q-30 (host setup).

## Open
- **BOB-77 and BOB-127** are out of scope (design A), but the board refuses to unparent them. Both sit under
  BOB-158 as Draft and would block its Done. Captured BOB-319. Until it's fixed, nobody builds them; Peach archives
  and recaptures them if BOB-319 isn't done by BOB-158's acceptance.

## Next
- On Q-31 a: build A (Luigi, BOB-306..312), then build B, then one review (Toad), then an rc. After that poe applies
  BOB-190's config through the op, then the ubu1 run (Q-30), then the R4 gate with Casper.
