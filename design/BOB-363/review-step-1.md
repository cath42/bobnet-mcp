# BOB-410: step 1 of BOB-363 (BOB-401, the notes), a quick look

Daisy, 2026-12-25, on `luigi/work` at c741668, before it landed. Measured against `spec.md` 2.5 (all but "Progress folded"), 2.7 and 2.8 step 1.

**Yes, it can go live.** No blocker, no major. Four minors; none has to hold the deploy.

## Findings

| | Severity | Screen, width | What is seen | Exact change | When |
|---|---|---|---|---|---|
| 1 | minor | Laptops while cut off, 390 and 1440 | "last seen **at Sun 22 Nov**" for an agent last seen on another day; `atTime` (`app.js`) always puts "at" first | "at" only before a bare time of today: "last seen at 07:50", "last seen Sun 07:50", "last seen Sun 22 Nov". The same for "reported" | Can wait for step 3. One line, so welcome in the amend if it is still open |
| 2 | minor | Needs you, an option while answering, 390 | A short flag breaks after its hyphens: "`--`" ends a line, "`report`" starts the next. It reads as two things | In `ticks()`: a piece of 24 characters or fewer without a space gets a second class with `white-space: nowrap`. Longer ones wrap as now, and so do commands | Step 3 |
| 3 | minor | Needs you, "edited ×1" opened, 390 and 1440 | The strike through the old text runs over the hyphens of `--skip`, so the flag is hard to read | `del code.tick { display: inline-block; text-decoration: none }`: the words round it stay struck, the code doesn't | Step 5, with the forms |
| 4 | minor, a gap in my spec | Laptops while cut off, 390 and 1440 | The card says "reported at 11:00", but under it "Last cleanup 1 h 50 min ago", "oldest 1 h" and "25 min ago · it tries again at the next check" still count on | While cut off: "Last cleanup at 09:30", "scheduled at 10:55" without "it tries again …", and no "oldest" | Step 9, where the card is rebuilt |

## 2.5, item by item

| Item | Holds | Seen |
|---|---|---|
| Ages, one way | yes | 4 min, 1 h 57 min, 7 h, 33 d, "just now" in the shots I opened. One function, `ages.js`. Ended ones rounded, by the code |
| Ages that tick | yes, by the code | The whole phrase is in `data-ago` and rewritten only when it changed |
| "open for" | yes | "open for 1 h 57 min", Progress |
| Backticks | yes | Needs you (text, option, recommended, edit, kept, context with its block), Overview, Progress, an agent, answered today. A command keeps its own. `<b>` stays words. A feature's Next by the code only |
| Flush left | yes | "Kept by" and "Unchanged" on their own line from the item's left edge |
| n1 | yes | Red dot, grey "no answer" |
| n2 | yes | 2, 4, 5 and 22 problems, at 1024 and 1440: the first row's columns, white after the last |
| n3 | yes, but finding 1 | "not known", "reported at 11:00", no Up, "On BobNet 7", grey rings |
| n4 | yes | "Next" on the first line |

## 2.7 and today's look

- Colours, type and icons are today's. Nothing from steps 2 and 3 shows.
- Nothing I saw breaks 2.7: no count on what couldn't be read, asks are text and never HTML.

## Not looked at

- I opened shots at 390 and 1440, light, not every state of every screen; Problems also at 1024. None in dark, no others at 768 or 1024.
- The feature page is shot only at its top; its ages further down I know from the code alone.
- Focus, keeping one's place, 44 px and contrast don't show in a still picture. I ran nothing: those rest on Luigi's script and tests.
