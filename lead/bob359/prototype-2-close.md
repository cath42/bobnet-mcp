# BOB-359 design, session "prototype-2": close, 2026-12-24

**Need: casper**, on Q-38 (verdict on the revised prototype). Mario asked it.

## Done
- Project progress revised from Casper's Q-35 words: release figures (R13, 16 of 27, 59%) over a bar with a block per
  feature, the 17th feature's session track (done, current, planned), and "maybe more" or "final" at its end.
- Daisy, claude-opus-5-6 at high, `a9a6f14`; landed on v2 as `57b4b62`.
- Redeployed to https://bobnet-prototype-bob-359.casper-cth.workers.dev, static files only; the broker is untouched. The
  workers' no-deploy hook refused Daisy, so Mario deployed the folder Daisy staged. The live files match it.
- Checked: Mario looked at 8 screenshots (Helix row on phone and desktop, first screen on the phone, more planned, final
  plan, no plan, long track, whole Overview at 1440). Daisy's script: 110 addresses, 0 failures.

## Known, left as is
- Sample wording in Agents still says "review 1" for a Helix agent while the row says build C. That part was
  approved, so Daisy didn't touch it. Align it at the build or in the next round.
- Q-30 (ubu1 push rights) was due its 48 h check: kept, still needed by BOB-190.

## Open with Casper
Q-38 (this verdict), Q-34 (release), Q-36 (who records planned sessions), Q-37 (agent page or row in place).

## Next
- Yes on Q-38: Peach finishes the criteria. Not yet: another round on this part only.
- No build of BOB-359 until he has approved the prototype and its release. BOB-362 (recording the plan) goes to Toad first.
