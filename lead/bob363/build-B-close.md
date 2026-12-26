# BOB-363 build B: steps 4 and 5, live

2026-12-26. The Overview, Agents, an agent, Efficiency, Needs you with its forms, and Capture have their own new layouts.

| Step | Item | v2 | Live (broker) | Review |
|---|---|---|---|---|
| 4 | BOB-404 | dd14d9b | b77ee7ba, 25 Dec 19:34 CST | Daisy yes |
| 5 | BOB-405 | 6a9e343 | ad93a116, 22:50 | Daisy no: three majors |
| 5, the mend | BOB-405 | f19eaca | fe0f9f59, 26 Dec 00:46 | Daisy yes (BOB-412) |
| the last five | BOB-426, 422, 423, 424, 425 | b225fab | 240c1daf, 26 Dec 02:05 | Mario, the diff and the real board |

Reviews: design/BOB-363/review-step-5.md. Rollback: fe0f9f59 (before the last five), ad93a116 (before the mend), b77ee7ba (steps 1 to 4), 9fdb02f9 (the old look).

## What to know

- **The question before Allow could mislead.** Folding a long command on the page made the old line "shown whole above" false. My own
  first mend (6a9e343) still could be; Daisy found it. Now the question holds the whole command and says over it when it is cut. For two
  hours, 22:50 to 00:46, the weaker line was live.
- **The same Allow on a request that a lead answers** sent at one tap, before the restyle too. Since 02:05 it asks first
  (BOB-426). Tried at 390 and 1440: Escape sends nothing, yes sends one answer.
- **Landed before Daisy's second look**, in a free slot on ubu1, since the live words could be false. She said yes after.
- **Found on the way:** a file edit shows only its path when Casper is asked to allow it (BOB-420); the week's figure was hours old, since
  mbp-1 runs rc.71 (BOB-422, bob422-ruling.md); deploys don't cut the agents' connections (root CLAUDE.md).
- **Test changes** beyond spec 2.7 were ruled one by one, (k) to (s): w_645d0efb.md, w_5ca8f0b6.md, w_5db92d6c.md.
- **Not looked at by anyone:** a real phone, Safari, a screen reader, 200% zoom.

## The last five

- BOB-426: above. BOB-422, the page's part: a week's reading over 30 minutes old says "at least 84% used, read 3 h ago", with no
  forecast. **Its bug closes only after rc.73 is on mbp-1**, whose readings are still old.
- BOB-423: "The lead hasn't recorded the next sessions." BOB-424: the Overview's "This is from" goes by the broker's clock. BOB-425: a
  test that failed between 00:00 and 00:30. These three I read, and didn't try on the real board.
- Daisy hasn't seen the five as built; her look at build C (BOB-413) can take them in.
- The whole `shots-bob363.mjs --check` wasn't run on their new states: asked of build C's Luigi.
- Found on the way, older: the device's clock in seven more places, 320 px, a folded request at 1440 (Luigi's w_afa2f384.md; with Peach).
