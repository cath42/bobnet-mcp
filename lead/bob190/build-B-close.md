# BOB-190 build B: close

Mario, 2026-11-30. Session BOB-190 build B, "lands placed by load" (R4). Need: **none**. The A+B review is next.

## Done
- **ADR 0020 is accepted** (Casper, Q-29 a, both readings), and its status line says so (c13df5b).
- **Luigi** built B1..B6 (BOB-289..294) to ADR 0020 and `architecture/bob190/design-A.md` §2-§6. They are on v2,
  5265672..b93d526, one commit per task, each with a `Fixes:` trailer. Both lands passed on the first try.
  - The changes are to the supervisor and the protocol only. Placement is off until the config turns it on
    (`land.linux` and `land_hosts`), so Helix's and today's lands are unchanged.
  - The evidence for each criterion, test by test, is in Luigi's handoff `w_d333d1ef.md`.
- **Daisy** wrote B7's line, `design/BOB-190/b7-laptops-load.md` (5265672).
- **Luigi** built B7 (BOB-295) to that line, v2 7bc1c03.
  - The Laptops card shows load and run slot, and shows nothing new for an older supervisor.
  - The broker needed no change, and a test pins that it passes the fields through.
  - Screenshots: `design/BOB-190/shots-b7/`. I looked at them at 390 and 1440 px.
- **I read every diff.** They are sound.
  - The host checks the grant, the repo, the ref and the sha before the slot.
  - The commands it runs come only from the host's own config.
  - The land ref is bound by a regex in the protocol.
- **Peach** checked every task criterion she could. BOB-289..295 are In Review.
- **Closing CI:** the land of this close. Its first try failed on one of Luigi's new tests (land-remote "landed: …"): the test's git helper took the land's `GIT_AUTHOR_NAME` over its `-c user.name`, so it passed only when Luigi landed it. I fixed the helper (it drops git's author and committer env) and ran the file with a foreign author in the env: 35/35.

## For the review (A+B, one session)
- The host runs the tip check and the rebase *before* `prepare`. §4 lists `prepare` first. Luigi's reason is
  that the install then runs on the tree that is actually tested.
- The ended event gains `stale: behind|moved` and `base`. The schema stays loose and additive.
- Nobody has pushed `refs/bobnet/land/*` to GitHub yet. The first real land shows whether GitHub takes it.
  If it doesn't, the regex and the two refs change to `bobnet-land/...`.
- From build A: the ReDoS "linear" tests rely on the test timeout.
- After build B, Toad brings the library's `.c4` up to date with the land path (design §9).

## Left open
- **The ubu1 run (BOB-190's §9 criterion)** comes after the review's rc (poe's choice b, m_85806033). The
  order is the review and its rc, then BOB-158 (design, build, review, rc), then poe applies both laptops'
  config, then the first land placed on ubu1 checks it, and the fall-back with ubu1 stopped. Peach noted
  this on BOB-190. I sent poe the config verbatim from Luigi's handoff (m_c43b4667).
- **B7 goes live** with the broker deploy after the review.

## Casper
- **Q-30:** ubu1's host setup: a clone at `~/Code/bobnet-mcp`, Node 24 or later, pnpm 11.3.0, and push
  rights. He chooses (a) a deploy key, which I recommend, or (b) `gh auth`. It is needed before BOB-190
  closes. Nothing waits on it before BOB-158.

## Captured
- BOB-299: a host's shutdown neither stops nor waits for a remote land's child. Peach put it in the backlog.
