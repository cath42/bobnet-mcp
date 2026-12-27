# BOB-363 build D: step 9, and the end of the build

2026-12-27. The whole dashboard is in the approved look. Step 9 was the last: Usage, the Library, Laptops and rules, and the sweep of the old names.

| What | Item | v2 | Live (broker) | Review |
|---|---|---|---|---|
| Step 9 | BOB-409, 428, 429 | 221a520 | 07035c5d, 27 Dec 03:05 CST | Daisy yes |
| Her review's mends | BOB-414 | 798ad68 | 20a4e54d, 03:56 | Daisy yes, no new look needed |
| Our tests' temp folders | BOB-436 | 798ad68 | tests only | Mario, the diff |

Review: design/BOB-363/review-step-9.md: 0 blockers, 1 major (mended), 13 minors (5 mended, 8 can stay). Rollback, from 20a4e54d: 07035c5d (step 9), efc07e2f (steps 1 to 8).

## What to know

- **The major:** a feature's page guessed what comes next from its last session and ignored the plan the lead had recorded, so BOB-363's own
  page said "build D, the last one" and "Next: a review session". Older than BOB-363. Now the plan says it.
- **`#rules` is a page of its own**, the second tab of Laptops and rules. Its address used to lead to Laptops.
- **The look is held by a test** (test-ui/tokens.test.ts): a colour, a font size or a shadow outside tokens.css fails it.
- **The board's backup, first night as files:** 8e975e2, 27 Dec 03:00 CST: whole, 5 projects, 54 files, none over 5 MB. BOB-384 and 379 are Done.
  BOB-387 stays open: its second criterion isn't built.
- **The backup's new form broke our real-board check**, which read one file. It now goes through board-restore, tried on last night's backup.
- **A busy Mac fails our page tests:** with helix's tests beside it, dashboard.test.ts failed 25: the first ran past its 5 s, and the rest followed. Alone
  all 146 pass, and on ubu1. The page's tests still have vitest's 5 s; the other packages have 30.
- **BOB-436's proof:** a run of tests now fails when it leaves anything in the temp folder; the land passed with that on ubu1. On the Mac the
  supervisor's 38 test files ran in parts: 8 by Luigi, the other 30 at 04:01 CST (673 tests passed), with 5,656 folders of ours in the temp folder
  before and after, all from before the fix. poe clears them (his 25 Dec ruling on scratch): 5,619 are in
  bobnet-old-test-folders.txt in the handoffs folder; 36 bobnet-landr-* are not, since a test's git from 30 Nov still runs in one of them.
- **Not looked at by anyone:** a real phone, Safari, a screen reader, 200% zoom; the real Library (a backup doesn't hold it); the last mends in a browser.
- The minors that stay: 3 to 6 and 10 to 13 in the review.

## Casper's feedback of 26 Dec (BOB-438) is not in R10

"Needs you" off the top of the Overview, "Problems" rethought or dropped, agents and projects first. It changes what a screen shows, which BOB-363
leaves out, and it needs his ruling on Problems. So R10's Overview still has the old order. Peach put it first of what hasn't started, after R10
(bob438-place.md in the handoffs folder).

## Next

R10's build is complete. R10 waits for Casper's release gate, through poe. Nothing after it is started: BobNet stops until he says otherwise (26 Dec, via poe).
