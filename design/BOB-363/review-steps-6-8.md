# BOB-413: steps 6 to 8 of BOB-363 (BOB-406, Progress; BOB-407, Roadmap, Features, Triage, Your gates, Close a release; BOB-408, a feature's page)

Daisy, 2026-12-26, on v2 7cafe94, live as broker 57f50e56. Measured against the approved prototype and `spec.md` 2.3 to 2.8.

| | Verdict | Blockers | Majors | Minors |
|---|---|---|---|---|
| **Step 6**, Progress | **Yes** | 0 | 0 | 6 |
| **Step 7**, the tabs, the gates, the dialog | **Yes** | 0 | 0 | 5 |
| **Step 8**, a feature's page | **Not yet: M1** | 0 | 1 | 10 |

**Later the same day: step 8 is a yes too, M1 is mended.** See "Second look" at the end.

**0 blockers, 1 major, 21 minors.** 17 minors and the major now, in build C; 4 in step 9. All can stay live meanwhile.

**Is it the one he approved? Yes, all three.** Beside 14 to 19, 22 and 23, at every width, light and dark, the layout, type, discs and colours are the prototype's. The major is about what is said.

## Major: now

| | Where | What is seen | Exact change |
|---|---|---|---|
| **M1** | **A feature's page, the tasks in a session** ("Tasks moved", "Tasks closed"). All widths | **Done tasks read "Ready".** BOB-363 on the real board, session "Design spec": 14 tasks, open by themselves, each with a ring and "Ready", BOB-401 with 4/4 beside it. Under Tasks on the same page 11 are done. The row shows the state the session left the task in, with today's criteria, and says neither. He reads that nothing is finished | In `stepItem`, `moved`: the disc and the word are the board's now, `byRef.get(m.task).status`, for every session. When `m.status` is another one, a grey piece after the criteria: **"left ‹in review› here"**, `m.status` in lower case. The fold's name and count stay ("Tasks closed" when it left every one done). Test: dashboard 2155 has the old ruling, BOB-42 "In Review" while the board says "In Progress". It needs Mario's word: "BOB-42 In Progress 0/3", and a new line for "left in review here" |

## Minors: now, in build C

`app.js`, `project.js` and so on are in `packages/broker/public`. **Tried** means that I put the change into the page, on the real board at 390 and 1440, and saw it work.

| | Step | Where, width | What is seen | Exact change |
|---|---|---|---|---|
| **1** | 8, 6 | An open session with nobody on it; all | The drawing and Progress say "going on now", its own row "in progress, nobody on it now", with a disc that is hardly seen | Ruling 1. `stepItem`: `waiting` takes the disc `going` and the words "going on now"; `data-state` stays "waiting". After "open for ‹21 h›" a grey piece **"nobody on it now"**. In `latelyLi` the same piece after "open for". Not written while a laptop is quiet or the page is cut off: then it isn't known. No test names it for a session (feature 510 and roadmap 115 are features, and stay) |
| **2** | 8 | The folds of an open session; all | BOB-363 has three open sessions with nobody on them, each with Who ran and its tasks open. And where somebody is on it, the same three agents stand in the card twice, one under the other | "Who ran" is shut by itself on every session: `whoRan(…, false)`; who is on it stands above it already. The tasks are open only when `st === "running"`. One he comes to by a link opens both, as now. **Tried: 8,733 px becomes 5,283 at 390**, 4,270 becomes 3,254 at 1440 |
| **3** | 8 | A met criterion; BOB-359 AC 1 at 1440 | Five lines, whole, beside others cut at three | `measureCrits`: first show every `.cr-more` and take `all` off every `.cr-t`, then measure all, then set both. So the arrow's room is there when the lines are counted. **Tried** |
| **4** | 8 | About, cut; BOB-359 at 390 | Half a line at its foot | `.it-d.cut:has(+ .more-t:not([hidden])) { mask-image: linear-gradient(#000 calc(100% - 3lh), transparent); }`: it fades out, which also says that it goes on. **Tried** |
| **5** | 8, 6 | The drawing's names, from 520 px of room; Progress, Overview, a feature | "Design pr…", "Design ve…", "Design pr…", "Design ap…": four sessions of BOB-359 that can't be told apart | In the block `@container of (min-width: 520px)`: `.ss-n` gets `white-space: normal; overflow-wrap: anywhere`, without `overflow` and `text-overflow`. A short name stays on one line, "Design prototype" takes two. **Tried**: one of eight is still cut, by a letter |
| **6** | 6, 8 | The drawing, 390 | The eighth stop alone on a second row | In a drawing up to 334 px wide, when one stop would stand alone, six to a row: `@container of (max-width: 334px) { .ss:has(> li:nth-child(7n + 1):last-child):not(:has(> li:only-child)) { grid-template-columns: repeat(6, minmax(0, 1fr)); } }`, and the same for `.of.own .ss`, after line 424. **Tried**: 6 and 2. At 1024 it is 6 and 2 already: no change |
| **7** | 8 | A session's times; 390 to 1024 | In a `title` only | The first line in "Who ran", grey, `--t-small`: what `span()` gives, **"22 Nov 14:50 to 15:24, 33 min"**; for an open one "since ‹25 Dec 09:36›". The `title` stays. The shut card gets no longer |
| **8** | 6 | Progress, Sessions; all | "4 majors" stands 3 px under the words beside it. Step 8's `.outcome` has a margin that reaches this row | `.lt-m .outcome { margin: 0; }`. **Tried** |
| **9** | 6 | Progress, Usage couldn't be read; all | Its words are amber. Amber means that something waits on him (2.1) | `pieces.js`, `AT.text`: `muted`, not `warn-t` |
| **10** | 6 | Progress, the release while read, and not read; all | More room over its line than in the other cards | A `p` or `.bones` alone in the card: the card gets no padding of its own, the line keeps the one it has in every other card. `.prog .prel .card:has(> :is(p, .bones):only-child:not(.pj-0)) { padding: 0; }`, and that same child out of the rule after it (790) |
| **11** | 7 | Triage couldn't be read; all | Two cards, two Retry | When the items and what is ready both failed: "Board unavailable" alone, without the health card. When what is ready was read, its card stays, since that is known |
| **12** | 7 | Nothing there; all | "0 features" over "No features out of a release."; "0 releases · 0 features" over "has no releases yet"; "Helix has no feature yet." without a grey line | "Not in a release": no count when it is 0, only the triage line. Roadmap: no counts line when both are 0. Features: grey line **"‹Nils› writes the first one."** (`poOf`), only when it has none at all, not when a choice or his words find none |
| **13** | 7 | Close a release; all | HLX-57 "going on now", blue, in the dialog; "waits on you", amber, on the page behind it | The dialog takes the row's own state: `pages.featureState(key, f)`, its disc and word |
| **14** | 6, 7 | A feature's row; 1024 | "Marvin, Rosa, Ines on / it" | `.fs { text-wrap: pretty; }` |
| **15** | 6 | Agents, a laptop quiet or the page cut off; all | The band loses 28 px of its height at 390, and 8 from 768, once the report is there | The line says what is known instead of going: quiet, **"‹mini-1› is quiet, so not all is known"**, with more than one "‹2› laptops are quiet, so not all is known"; cut off, `lateWords()`, **"This is from ‹10:40›."**, as on Needs you. Still no count. Test: agents 179 wants no line when cut off; Mario's word |
| **16** | 8 | Where it stands, while its sessions are read; 390 | "– sessions" is one line, "sessions, 189.0M" two: all under it moves down | Under 760 px the third figure's words keep two lines: `min-height: 2lh` |
| **17** | 8 | The committed shots `8-feature-partial-*` | They show the page before anything is read, the same as `8-feature-reading-*`. The page itself is right: I gave it 6 s, and the band, the figures, the drawing and the criteria stand over the bones | `drawn()` in `shots-bob363.mjs`: in state "partial" wait for `.ft-w`. Take the three anew |

## Minors: in step 9 (BOB-409)

| | Step | Where, width | What is seen | Exact change |
|---|---|---|---|---|
| **18** | 8 | A task's row; all | "Ready", "In Progress" with a capital, "3/8" alone, and "in no session yet" on a done one | `.t-m .badge { text-transform: lowercase; }`; `.t-m .ac::after { content: " criteria"; }`; for a done one "in no session". The first two need no test changed |
| **19** | 7 | Triage's figures; all | "94 backlog items" under a tab "Triage 94", and "1 item in triage" on the Roadmap | **"to triage"**. Tests: dashboard 907, menu 317 and 329; Mario's word. "median age" and the rest stay |
| **20** | 7, 6 | A quiet laptop and a failed read at once; all | The two banners are 24 px apart | 8 px, as 2.4 has it, on every screen |
| **21** | 8 | A feature with no session; all | "Next: ‹Nils› makes it Ready" twice, one under the other, and never 2.4's words | With no session: Sessions shows "No session has run on this yet" with its grey line, the code is there; no Next in the list. The Next above it stays, as a row without a link |

## The rulings

### BOB-413's thirteen points

| | Ruling |
|---|---|
| 1. Agents, a laptop quiet: the band shrinks | Say something in it: minor 15 |
| 2. Usage failed is amber | Grey: minor 9 |
| 3. More room in the release's card | The same as the others: minor 10 |
| 4. Who ran, then what it found | **No change.** The approved picture has it so; 2.3 had it the other way, and is corrected |
| 5. "it" alone; "maybe more" on a second row | Minors 14 and 6 |
| 6. The left column ends long before the right at 1024 | **No change.** The right one holds what he looks up, not what he looks for first. Moving cards by their length would change their places from day to day |
| 7. Overview: "What is stuck couldn't be read." under the card | **No change.** 2.4 has every such line under its card |
| 8. Read once, then failed: no Retry | **No change**, on the Overview, Agents and Needs you: they read again by themselves. The other screens have one, seen on Roadmap and a feature |
| 9. The words that changed in the tests | **Yes to all three.** They are 2.1's and 2.3's |
| 10. Goal and counts over the gate buttons on a phone | **No change.** He reads what a release is before he closes it. The prototype had it worse |
| 11. Backlog health's words | They stay, but for the first: minor 19 |
| 12. Triage failed, two cards | One: minor 11 |
| 13. "Not in a release" says it twice; no grey line | Minor 12 |

### Step 8's seven

**1. An open session with nobody on it is "going on now", everywhere, and its own two rows add "nobody on it now".** A session is open or closed. That is what the board knows and what the drawing shows, and 2.1 has "nobody on it now" as a *state* only for a feature with no open session. But BOB-363 has one that has been open for 21 hours with nobody on it: that he should see, so it is said, in grey, where the session is listed: on Progress and on its feature's page. Not on the drawing or in its sentence.

**2.** Goes with it: the disc is the blue one.

**3.** Minor 3.

**4. A session's tokens stay bold and dark.** The prototype has them so, and they are what he compares down the list. My "still muted" was about the test's class, not the look. Nothing to do.

**5.** Minors 4 and 6.

**6.** Minor 7.

**7. The summary cut at two lines: yes.** And the length: with minor 2 the longest real page is about 6,500 px at 390, under the 7,000 I expected. The made-up one, 20 sessions with every word there is, may be 13,000: he comes to a session by its stop, and does not scroll for it. A word is 44 px high to a finger, so a folded card is about 250 px and not 150. `spec.md` 2.6 says so now.

### Luigi's other differences

All accepted: the oldest done first in Features; a closed release's count only to a screen reader; "waits on you: Q-12"; Close release in red words and Close R13 as the primary; `.gated`; "tokens of 1 run unknown"; an ask cut at three lines here; "No handoff"; no footnote; folds kept over a reload. "Done 23 Dec" stands twice on a done feature with criteria not ticked: the second is the name of its fold. No change.

## 2.7, gone through

| | |
|---|---|
| **While it redraws** | Not tried by me. Luigi's tests have it |
| **Getting about** | A stop brings its session under the header, with its folds open: seen at 1024. Minor 16 |
| **Touch, keys, ear** | Not tried by me. Luigi's whole `--check` on this page: OK |
| **Content policy** | No console error and nothing refused while the shots were taken |
| **What it says** | Broken by M1. Minors 1, 11 to 13 |
| **Tests** | Not run by me |

## What I looked at

- **Made up**, taken anew at 768 and 1024, light and dark, all of 6-, 7- and 8-; step 8 also at 1440 dark. With the committed shots at 390 and 1440 that is every width.
- **Progress** whole at 390 and 1440, whole at 1024 light, the upper half dark at 1024 and 768; reading and failed at 390 and 1440, nothing at 390 dark.
- **The tabs**: Roadmap and Triage at 390 and 1440, their gates at 390, 768 and 1024 (Triage's at 1024 not); Features at 390 and 1024. Triage failed and reading, Features with nothing, Roadmap read again at 390 and 1024; Roadmap and Triage with nothing and nothing found at 390; the dialog at 390 and 1024.
- **A feature** at every width; done, nothing, failed, a session opened, one come to, tasks opened, partly read.
- **The real board** of 03:00 at 390 and 1440: BOB-359, BOB-363, Progress, Roadmap, Features, Triage. No sideways scroll, no error, each there within 1.6 s.
- The prototype's 14, 15, 18 and 22 at 1440 beside them.

## What I did not look at

- A real phone, Safari, a screen reader, 200% zoom, 320 and 360 px.
- The real board in dark, or at 768 and 1024. Helix's board, whose features are the longest.
- Roadmap and Features failed, Roadmap and Features reading; the dialog at 768; Progress cut off above 390; the lower half of Progress in dark at 1024.
- Taps, keys, the focus over a redraw, Back. What a gate sends.
- Minors 1, 7, 9 to 16 and 18 to 21, and M1, are ruled from the code and the pictures; I didn't try the changes.

## Second look, 2026-12-26: M1, minors 1 and 2, two questions

**Step 8: yes.** No blocker, no major. M1 and minors 1 and 2 are mended. Judged from Mario's pictures of the real board (that morning's copy) on c962990, live as broker efc07e2f, and from the code; no browser. Three minors, all for step 9 (BOB-409, build D).

| | Seen |
|---|---|
| **M1** | BOB-363, "Design spec", its 14 tasks open, at 390 and 1440: the 8 done ones have the green tick, "Done", their criteria and "left ready here"; the 6 that are still Ready say "Ready" and nothing more. The same 6 are Ready in Tasks on the same page |
| **Minor 1** | Its three open sessions: blue disc, "going on now", how long it has been open, "nobody on it now", at 390 and 1440, and the same in Progress. The drawing and its sentence agree and don't say it |
| **Minor 2** | Who ran and the tasks are shut on all six. 5,281 px at 390, 3,254 at 1440 |
| **By the way** | Mended as asked: 3, 4, 6, 7, 8, and 5 from 520 px of room |

### A. The third figure (minor 16): shorter words, no third line

3lh would leave a hole of one or two lines on every feature whose tokens are all known, and most are. And "178.9M and some unknown" says in four words what two can: when some runs aren't known, the sum is a floor. Which session it is, its row says ("tokens unknown", Build C).

### B. The names under 520 px of room (minor 5): whole, with a hyphen, three lines at most

As it is, BOB-359 has "prototy…" twice, and what tells the two apart is just what is cut. Whole as tried they can be told apart, but "answer / s" and "prototyp / e" read badly. The browser can hyphenate English, and the page says it is in English: "an-swers", "proto-type", "proto-type-2". Where it can't, it looks as in `tried-*.png`, which is still better than today. The row gets 15 px higher, only where a name is that long. A label may have 40 characters, hence the cap.

### The exact changes, all in step 9

| | Where | Exact change |
|---|---|---|
| **22** (B) | `style.css`, 871, the second rule. Every drawing: a feature, Progress, the Overview | `.ss-n > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; padding: 0 2px; overflow: hidden; white-space: normal; overflow-wrap: anywhere; -webkit-hyphens: auto; hyphens: auto; }`. `text-overflow` and `nowrap` go. The block from 520 px (875) stays as it is: it comes later and sets its own `display` and `overflow` |
| **23** (A) | `app.js`, `standsCard`, 735 | **"sessions, at least 178.9M"**: `` `, ${sum ? `${gaps ? "at least " : ""}${fmtTokens(sum)}` : "tokens unknown"}` ``. With one session "session, at least …". Plain spaces, so that it may break anywhere. `min-height: 2lh` stays. Tests: feature 70 and 83, "2sessions, 4.0M and some unknown" becomes **"2sessions, at least 4.0M"**; Mario's word |
| **24** (new) | On it now, and the same line in a session's card; 390, BOB-359 | "tokens" and "build B" stand under the disc, not under the name. `.a-btn { padding-left: 26px; }` and `.a-btn .l-who > :first-child { margin-left: -26px; }`, 26 px being the disc and the space after it |

**To see in step 9's shots:** BOB-363 and BOB-359 at 390 and 1024, no "…" in the drawing, and the third figure in two lines at 390. I look at both in BOB-414.

**What I know and what I expect.** Measured with the page's own font, not in a page: "sessions, at" and "least 178.9M" are about 71 and 75 px in a column of 101 at 390 and 91 at 360, so two lines; whole, about 150 px, so one line at 1440, and just one at 1024 (161). The hyphens are what macOS gives for these words, the same that Chrome asks there; a phone may give others. "tokens unknown", when no run at all is known, may still take three lines at 390: rare, left as it is.

`spec.md` 2.3, a feature, says both now.

### Not looked at this time

- Anything in a browser: no change of 22 to 24 was tried as written. The tried pictures have the names whole without hyphens and without the cap.
- The pictures of Roadmap, Features, Triage and Agents, BOB-359 whole, BOB-363 in dark but for one screen; `log.json`.
- The Overview's drawing with a name on three lines: no picture of it.
- Minors 9 to 15 and 17 on the new code: none of these pictures shows them, or I didn't look for them. Luigi drew them.
- Still a real phone, Safari, a screen reader, zoom, Helix's board.
