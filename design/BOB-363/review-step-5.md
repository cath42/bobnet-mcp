# BOB-412: steps 4 and 5 of BOB-363 (BOB-404, the Overview, Agents, an agent, Efficiency; BOB-405, Needs you, its forms and questions, Capture)

Daisy, 2026-12-25, on v2 6a9e343, live as broker ad93a116. Measured against the approved prototype and `spec.md` 2.3 to 2.8.

**Step 4: yes.** Six minors.

**Step 5: yes, since the second look on 2026-12-26 (at the end).** What follows is the first look, as it was.

**Step 5 at the first look: not yet. Three majors, no blocker.** It can stay live while they are mended: M2 was there before the restyle, and in M1 the item under the question still offers "Show all of it". Mend them before step 6, M1 first. I then need to see only those three.

**Is it the one he approved? Yes, both.** Side by side with 00 to 09 and 13, at every width, light and dark, the layout, the type, the discs and the colours are the prototype's. The majors are about what is said and what moves, not the look.

## Majors: a mend before step 6

| | Where | What is seen | Exact change |
|---|---|---|---|
| **M1** | **The question before Allow**, a command that is cut there. All widths | **He can allow it without being told.** The line "The command is cut here…" is last, and the buttons stay at the foot over it. A command of 60 short lines: the line is at 1,253 px, the buttons cover from 575 (390 × 667), 752 (390 × 844) and 808 (1440 × 900). He sees a command that seems to go on under "Allow". **And it can be false:** open the form, tap the text so it folds to two lines, tap Allow: "it is shown whole above" | Ruling 2 |
| **M2** | **Needs you**, a request opened before the board's items are there. All widths | It leaves the screen: down 748 px on a phone, 433 at 1440. Another item's Answer stands where he was reading. Also when he is writing a note: the page waits, then jumps as he leaves the box. Also untouched, from its address: `#needs/r_1` lands at 162 px, then stands at 910 of 844 | Ruling 4 |
| **M3** | **Needs you**, when the board couldn't be read or the page is cut off. All widths | Not read: "Holds work up **1**" while four do; 2.7 allows no count that isn't known. The same thing is said on two cards, the second in grey with Retry in the middle of its line. Cut off, on a phone: that all this is 20 minutes old is said once, 3,848 px down, after 18 items with their buttons on | Ruling 3 |

## The rulings

**1. "2 waiting for the run slot", from the laptops' reports: yes, no change.** It is known, it is true, and it is what the approved band says. Left out at none, when a laptop is quiet and when cut off: right. `spec.md` 2.3 now names the source.

**2. The question for a long command: Mario's words were right to replace the old ones, and they aren't enough.** "Above" reads as the block above the line, which is the cut one; the line can be out of sight; and it speaks of a page that may have changed. So the question shows the command itself, and says so first:

- The block holds `p.ask?.text ?? p.preview`, not the preview: the same dark block as in the item, cut at the same 12 lines (264 px).
- **Over the block, right under the title**, only when it is cut: "This is only the start of the command." and **Show all of it** (`more-t`, 44 px, `aria-expanded`). Opened there: "This is the whole command. Scroll to read it to its end." and **Show less of it**; the focus stays on that button.
- When `p.ask.cut`, or there is no `ask` and the preview ends with "…", under it, folded or not: "Cut at the laptop: too long to send whole." Then the opened line is only "Scroll to read it to its end."
- The two sentences about "above" go, and `folded` with them. The rest stays: a stopped worker, "Your note goes with it.", focus on Cancel.
- I tried it in the page: at 390 × 664 all of it fits, with the buttons under it; on a phone lying down (844 × 390) the line and its button are in sight.
- Tests: dashboard 3134 and 3135, question 96 and 100 name the old words; they need Mario's word. A new one: the line comes before the block. In `shots-bob363.mjs`, `5-asks-allow-long` with 60 short lines, and a check that the line is in sight.

**3. Failed and cut off: bring them to 2.4. In two places 2.4 changes, too.**

- **Couldn't be read, Needs you:** one card, first in `.needs-page`, before the groups: "**What waits on you couldn't be read**" bold, the reason, Retry at its end like Efficiency's. No "Board unavailable" over it then. The groups' headings have no number while `ov.waits` is null, also while it is being read. "Answered from here today" likewise.
- **"Board unavailable"** stays on Needs you only when the waits were read and the projects' list wasn't, and on the other screens. 2.4 now says so.
- **Cut off, and read once then failed:** `freshLine` says "This is from ‹10:40›.", grey, with the `cloud`, on the Overview too, where it is amber today beside four grey "This is from 11:00.". **On Needs you the band says it as well**, where its counts were. The band then keeps its height; today it loses a line.
- Tests, all for Mario's word. For the card: dashboard 3411, for #needs only, and needs 49, which gets the reason. For "Last updated": dashboard 2946, 2954 and 2982, notes 164, offline 109 and 159, overview 196 and 402.

**4. Pushed down by the board's items: bad enough to mend now, and not step 5's doing.** Measured with the board's answer held back:

| | Before the restyle, 4b316e1 | Before step 5, dd14d9b | Now |
|---|---|---|---|
| 390 | 576 px | 686 px | 748 px |
| 1440 | 275 px | 394 px | 433 px |

Not by waiting: a request that holds an agent must show at once. In `render()`, on Needs you: before the draw note one item's id and its top on the screen; after it, `scrollBy` the difference, `behavior: "instant"`, before the focus goes back. Which item: the one whose form is open; else the one the address names, until he scrolls; else, when the page is scrolled, the first `li.need` in sight. At the top with nothing open: none. I tried the first and the last of these in a copy: the request and its Allow stay within 1 px at 390 and 1440. `#needs/r_1` untouched stays too, as the first in sight; the rule for the named one at the top of the page I didn't try. A test for each.

**5. An opened request's text loses the focus: mend it, minor** (1 below). By touch nobody notices. By keys or with a screen reader he is thrown to the top of the page, several times a minute.

**6. Luigi's other differences, both steps: all accepted**, but for the three above. The command in the item's text, over what it holds, is better than the prototype: he reads it first. No second column when nothing was answered, "Found in" with its ×, no link on the project's name, green and red only in a real patch: yes.

## Minors

| | Takes it | Screen, width | What is seen | Exact change |
|---|---|---|---|---|
| 1 | With the majors | Needs you; and every link on the Overview, Agents, an agent, Efficiency | The focus is lost at a redraw. Of 58 stops on the Overview 45 lose it. Older than the restyle, but for the opened request, which step 5 gives the focus | `"data-fk": \`t/${id}\`` on `.l-t`. In `render()`, for a link without a `data-fk`: its `href`, and which of those with that `href` it is; a `summary` by its place in its item |
| 2 | 406 | Overview, Agents; all | The band grows when the first report comes: Overview 56 px at 390 and 28 at 1440, Agents 28 and 8. All under it moves | Overview, reading: the room of the line under the verdict and of the line under the bar. Agents, reading: "Reading…" under the name, as Needs you has |
| 3 | 406 | Overview, couldn't be read; all | "Board unavailable" and "The board's projects couldn't be read." have no Retry; only Problems has one | Retry on the banner, reading all of it again; none on the parts |
| 4 | 406 | Agents; 1024 | "Fieldnotes ·" and "lead" on two lines | The project and the step are one piece that doesn't break; it goes whole under the name |
| 5 | 406 | Overview, Agents; 390 | "stalled, no turn for / 42 min" breaks beside empty room under the bar | The state's line goes on under the bar, to the arrow, as in the prototype |
| 6 | 406 | Efficiency; 768 and up | A faint line at both sides of the bar's foot: the first card is two that meet there | One element with the ground, the corners and the shadow round both; `.ef-un` stays its own element in it, without a clip |
| 7 | 406 | An answer's options; all | "✓ recommended": the tick is done's icon | The words only |
| 8 | 409 | Agents, cut off; all | Everyone else still says "online", with a tick | As n3 on Laptops: the `question` disc, no "online" |

407 and 408 take none. Of step 3's review, minors 5 to 9 are mended: seen.

## 2.7, gone through

| | |
|---|---|
| **While it redraws** | Broken by M2 and minor 1. The note stays, with a redraw after it. What was opened stays open. The questions don't lose their place under a redraw: Luigi's tests; I didn't try that again |
| **Getting about** | Broken by M2 and minor 2. An address opens where it should once the board is there |
| **Touch, keys, ear** | The forms' buttons 44 px, options 52 and up. Question before Allow: Tab goes Allow, the browser, Cancel; Escape is a no and Allow has the focus again. Capture: the words first, all its choices by Tab, Escape closes and gives Capture the focus. Seen focus on both |
| **Content policy** | Nothing refused, no console error, in anything I opened |
| **What it says** | Broken by M1 and M3 |
| **Tests** | Not run by me; Luigi's handoff has them passing |
| **320 and 360 px** | Nothing scrolls sideways on the five screens |

## What I looked at

- **All made anew from v2 6a9e343, one page at a time.** Dark at 768, 1024 and 1440: Overview, Agents, Needs you. Dark at 1440 also Efficiency, an agent that waits on him, Stop, Capture refused; at 1024 a permission.
- **Efficiency** at 768, 1024 and 1440, All three at 1024, with nothing and reading at 1440, failed at 768, cut off at 1024.
- **Needs you** with nothing, reading, failed and cut off at 1440; failed and cut off at 390; answering at 1440.
- **Capture** at 1440, and for a bug at 390. Overview failed, cut off and reading at 1440; Agents failed at 1024, cut off at 1440.
- **Luigi's phone shots**, light: Overview (part), Agents, an agent, Efficiency, Needs you (part). The prototype's 01, 03, 05 to 09 and 13 beside them.
- **By script:** about 200 stops of the focus over a redraw on six pages; the held board at two widths and three commits; the question at six sizes.

## What I did not look at

- The real board, a real phone, Safari, a screen reader, 200% zoom. All is Chromium on made-up data.
- The whole `--check` and the tests: not run, the Mac was helix's tonight.
- Dark: an agent and Efficiency at 768 and 1024; Capture and the question before Allow at 768 and 1024 in any theme; Reset. Undo in "Answered from here today".
- Agents with nothing or reading; an agent reading, cut off or not running; the Overview hot, on a quiet day, and calm above 390.

## Second look, 2026-12-26: M1, M2, M3 and minor 1

**Step 5: yes.** All four are mended. Looked at in Luigi's three commits (live as v2 f19eaca), in Chromium, on made-up data.

**Can he reach Allow anywhere without having been told that the command is cut? On what waits on him: no. On what waits on a lead: yes, and that is a major of its own (L1).** It isn't step 5's: both buttons are older than the restyle, and nothing there says anything false.

| | Seen |
|---|---|
| **M1** | Ten commands: 12 lines, 13, 40, one line of about 4,000 characters, 40 blank lines before the last word, cut at the laptop, without an `ask` (long and flat), short, withheld. All at 390 × 667 and 844 × 390; two also at 390 × 844, 320 × 568, 768 × 1024 and 1440 × 900. Whatever is cut is said over the block, in sight, with both buttons in sight; 12 lines say nothing, 13 do. The focus is on Cancel, and stays on Show all of it after a press. Escape sent nothing, ten of ten |
| **M2** | Opened by its address, with its form open, while a note is written and left, and scrolled: 0 px at 390 × 667, 844 × 390 and 1440 × 900 as 17 items came in above it. The note stayed. At the top with nothing open it goes down, as asked |
| **M3** | Not read: one card, the reason, one Retry, no number in a heading. Behind: "This is from 11:00." in the band and under the list. "Last updated" is gone. At 390, 1024, 1440 |
| **Minor 1** | 122 stops of the focus on five pages at 1440, each over a redraw: none lost |

### L1, major, not step 5's: Allow on a request that a lead answers sends at once

`agents.js` 262 (an agent's page) and `app.js` 504 (an agent's line opened, on a feature and in the lists that use it). One tap on Allow sent `allow`; no question came. It can't be taken back. Cut at two lines on a phone there is "Show all" under it; without an `ask` the only sign that it is cut is "…" at its end.

**Exact change:** both go through the same question as on Needs you, with the same command, the same two sentences and the same looks again before it sends. Under the command, one line more: "‹Piet› usually answers this." (the name `whoAnswers` has). Deny stays one tap, as on Needs you's form. Without an `ask`, a preview that ends with "…" has "Cut at the laptop: too long to send whole." under it, as one with `cut` has. When: before step 6 if a slot is free, else first in 406.

### Luigi's decisions

- **"Cut at the laptop…" over the block: yes.** Better than under it: nothing can hide it, and it stands beside the other sentence. My "under it" meant that sentence. 2.3 has it right.
- **Read once and then failed, neither the reason nor Retry on Needs you: yes.** The page reads again by itself every minute, and the band says from when it is before he answers. 2.4 now says so, since its row for this said otherwise.
- The rest (what is held when it is scrolled away from, where the page stands as the sign that he scrolled, the next one when the held one is gone): yes.

### Not looked at

A real phone, Safari, a screen reader, the real board, the tests. The question in dark. M2 with an item that leaves instead of coming. A question that is open while its request goes: not tried again.
