# BOB-158 review A and build C: close, and rc.65

Mario, 2026-12-04. Sessions BOB-158 review A and build C (R4). Need: **casper** (one action, below).

## What BOB-158 delivers, in plain words
poe can change any laptop's `supervisor.yaml` with one command:
- It sends either a patch of single keys, which keeps the file's comments, or a whole file.
- The laptop checks the new file the way it checks one at start, and refuses a bad one, saying why.
- It backs up the old file and restarts its supervisor when idle, or at once if poe asks.
- If the supervisor isn't healthy within 120 s, the laptop puts the old file back by itself.

Keys that touch security, credentials or who may act still need Casper's ruling. The laptop's identity, its
grants for this op and its MCP port can only be changed by hand. Workers still can't touch the file.

## Done
- **Review A:** Toad reviewed builds A and B together (`architecture/reviews/bob158-A.md`, v2 4a026a6).
  - The verdict is pass with two majors, both errors in his own design's key class table:
    - **M1:** a role's name decides whether a lead role is the orchestrator, so it is now Casper's key.
    - **M2:** the orchestrator reaches its supervisor tools at the fixed port 7425, so `mcp_port` is now
      hand-only.
  - DoD 2 is signed off for the protocol and the guard.
  - ADR 0021 is accepted.
  - Toad's own land failed on the midnight UI flake (BOB-254/298). His commit was markdown only, so I
    cherry-picked and landed it.
- **Build C:** Luigi (w_33785f3a, opus/low) fixed M1, M2, m1 and m2, landed as **9d5bf80**. I read the diff and
  it is correct.
  - m1: a restore that fails is reported as such, with the `cp` line to run by hand.
  - m2: a boot that finds the marker at `restarting` is decided by a positive check of the file.
- **Release:** 2.0.0-rc.65 is commit 8426b81. The tag `v2.0.0-rc.65` is pushed. It needs no broker deploy.

## Board (Peach)
- Close the sessions build B, review A and build C.
- BOB-306..318 go to Done.
- M1 and M2 go in as tasks of BOB-158, Done with 9d5bf80.
- Minors m3..m6 become one backlog chore:
  - m3: the audit keeps the keys of an env change.
  - m4: a rollback after start goes through the shutdown.
  - m5: a cut `config_show` gives no sha256.
  - m6: one orchestrator role per project.
- Check every feature criterion except AC5. AC5 is the live use, after the rc.

## Casper
- Once rc.65 is on ubu1: his one-time hand line `config: true` under `remote."supervisor@mbp-1"` in ubu1's
  `supervisor.yaml`. It is asked as a board action.
- Q-30, the ubu1 host setup, still holds BOB-190's ubu1 run.

## Next
1. poe rolls rc.65 to mbp-1 and ubu1.
2. AC5: poe applies BOB-190's placement config through the op, on mbp-1 now and on ubu1 after Casper's line.
   Peach checks it against the audit lines.
3. BOB-158 is then Done, which completes R4, and the R4 gate goes to Casper through poe. Nothing in R5 starts
   before his approval.
