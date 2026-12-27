# BOB-363 build C: steps 6 to 8

2026-12-26. Steps 6 to 8 and the mend of their review are live.

A project's tabs (Progress, Roadmap, Features, Triage), Your gates, Close a release, and a feature's page with the drawing of its
sessions have their own new layouts.

| Step | Item | v2 | Live (broker) | Review |
|---|---|---|---|---|
| 6 | BOB-406 | 61e21d9 | 520b28ba, 26 Dec 04:44 CST | Daisy yes |
| 7 | BOB-407 | 5676945 | d6877e9c, 06:00 | Daisy yes |
| 8 | BOB-408 | 7cafe94 | 57f50e56, by 07:04 | Daisy yes, once mended |
| the mend | BOB-413 | c962990 | efc07e2f, 26 Dec 22:09 | Daisy yes, second look |

Review: design/BOB-363/review-steps-6-8.md (0 blockers, 1 major, mended; 24 minors, 17 of them mended here, one in part). Rollback, from efc07e2f: 57f50e56 (before the mend), d6877e9c (steps 1
to 7), 520b28ba (steps 1 to 6), 9fdb02f9 (the old look).

## What to know

- **The major:** on a feature's page, the tasks under a session showed the state that session left them in, so done tasks could
  read "Ready". They now show the board's state, and "left in review here" where that was another. The wrong words were live from
  07:04 until the mend's deploy at 22:09 CST.
- **The mend:** the major and 16 of 17 minors in full. Minor 16 in part: on a phone the page still moves by one line when a run's
  tokens are unknown. Daisy's rulings, both for step 9: "sessions, at least 178.9M"; a long name in the drawing whole, with a hyphen, not cut.
- **Minors 18 to 24 are step 9's** (BOB-409's notes). The five test lines that 19 and 23 change are ruled yes by Mario: only the words change,
  the figures are still checked.
- **Landed before the look on the real board**, which came before the deploy: the Mac's browser runs were helix's.
  The look, on that morning's backup at 390 and 1440 (BOB-359, BOB-363, Progress, Roadmap, Features, Triage, Agents): done tasks under
  "Design spec" say "Done", "left ready here"; BOB-363 is 5,281 px at 390 (was 8,733); no sideways scroll, no page error.
- **Test changes** beyond spec 2.7 were ruled one by one: bob407.md, bob408.md, bob413-mend.md in the handoffs folder.
- **Not looked at by anyone:** a real phone, Safari, a screen reader, 200% zoom.
- **Captured on the way:** BOB-430 to BOB-436.
- **Still to do:** the board backup's first-night check, after 03:00 CST on 27 Dec; then BOB-384, 379 and 387 can close. Not done at this close.

## Casper's question: why can't he see the tokens and context of supervisors like poe?

Only a laptop's supervisor reports tokens and context, and only for the workers it runs itself. poe and guppy's interactive sessions are
started by hand, outside it. They reach BobNet through the channel client, which has no field for either figure. So BobNet never gets
them; the dashboard doesn't hide them. The fix is BOB-435: something on the laptop reads such a session's transcript and reports it.
Related, with another cause: BOB-360, `list_workers` shows zeros for a running worker, whose context the Agents screen does show.

## Next

Build D is step 9 (BOB-409, 428, 429) and BOB-436 (our tests leave their folders in the temp folder; poe, 26 Dec), and ends R10's build. After R10 BobNet stops until Casper says otherwise (26 Dec, via poe).
