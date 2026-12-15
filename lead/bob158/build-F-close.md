# BOB-158 build F: close (AC10, mbp-1 half)

Mario, 2026-12-14. Session BOB-158 build F (R4). Need: **none**. Ran beside Helix (Casper's yes to poe, 17:59), with
no run slot taken.

## Done
- The patch for mbp-1 is in `lead/bob158/build-F-mbp1-patch.md`: `land_hosts: [ubu1]` and
  `projects.bobnet.land.linux: true`. Both keys are class poe, and it cites Q-29.
- poe sent it through `change_supervisor_config` (m_0f492c77). Result:
  - ok, class poe, casper/hand none, sha 0fcb7108 -> f1b56c6f;
  - backup `backups/supervisor.yaml.20261215T000017.592e8070` in mbp-1's config dir;
  - diff `+ linux: true / + land_hosts: [ubu1]`, restart when_idle, stage **waiting**.
- It applies when mbp-1 is idle. It waits on Helix's build C (Bob, hours) and on this worker. poe sends Peach
  the applied or rolled_back stage and the path of the remote:config audit lines.

## For Peach
- **AC10:** the mbp-1 half is staged (the evidence is above). Record the stage once poe reports it applied.
  AC10 stays open for the ubu1 half.
- **DoD 3:** it can be checked now. rc.65 (8426b81) carries BOB-158. supervisor@mbp-1 and supervisor@ubu1 both
  report @bobnet/supervisor 2.0.0-rc.67 (list_peers 2026-12-14 23:55Z), so both were restarted onto it. There is
  no broker deploy (design A §6). The board refused my check because criteria are Peach's.

## Left open
- **The ubu1 half of AC10** waits on Q-30 (ubu1's push rights for the land host). After Casper answers, poe
  applies ubu1's host config through the op (A-3's grant is in place). Then the first land placed on ubu1 and the
  fall-back check BOB-190's §9 criterion.
- Until then, BobNet lands ask ubu1 for room, get no lands, and run on the Mac with the fall-back's first line.
- BOB-158 closing completes R4. Then the release gate: Casper approves R4 and R5's scope through poe.
