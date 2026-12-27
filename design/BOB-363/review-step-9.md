# BOB-414: the last review of BOB-363, after step 9 (BOB-409, with BOB-428 and BOB-429), on every screen

Daisy, 2026-12-27, on v2 221a520, live since 03:05. Measured against the approved prototype and `spec.md` 2.3 to 2.8.

**In two parts.** Part 1, this one, is from pictures and the code, with no browser: the committed shots, and 13 screens of the real board at 390 and 1440, light. Part 2 is the rest of the real board, once the Mac's browser is free. What it has to show is under "Still to see".

| | Verdict | Blockers | Majors | Minors |
|---|---|---|---|---|
| **Step 9**: Usage, Library, Laptops and rules, the sweep | **Yes** | 0 | 0 | 6 |
| **BOB-363 whole**, as far as part 1 goes | **Yes so far**, final after part 2 | 0 | 0 | 0 more |

**Is it one look? Yes.** Beside each other, the pictures of steps 4 to 9 can't be told apart by step: one header, band, card, disc, chip and choice, in light and dark. Step 9's screens are the ones he approved (10 to 12, 24 to 31).

**Of the six minors, two are worth a mend now, four can stay.** The two are a line of CSS each, and one word in the code. Neither holds anything up.

## Minors

"Tried" stands nowhere here: I had no browser. Both changes are written from the code.

| | Where, width | What is seen | Exact change | |
|---|---|---|---|---|
| **1** | Usage, a session opened; all | **"build HLX-57 build C"**: the kind is said twice. It is there on every session, since a session's name always has its kind | `style.css`, after 702: `.sp-h > .kind { display: none; }`. No icon in its place. The word stays in the page's structure, so usage-sessions 342 holds | **Mend now** |
| **2** | Usage, each project's graph; all | A dashed line that nothing explains, where he looks. Its `title` can't be reached by a finger | A short dash before the figure it stands for. `app.js` 3583: the piece `median day ‹20.5M›` in `h("span", { class: median === null ? "" : "u-med" }, …)`, the words as they are. `style.css`, after 602: `.u-med::before { content: ""; display: inline-block; width: 16px; margin-right: 5px; vertical-align: .3em; border-top: 1.5px dashed var(--muted); }`. No word changes, so no test does | **Mend now** |
| **3** | Usage, Efficiency, Library: read once, then failed; all | "Usage couldn't be read" and "What shows is from ‹11:00›." where 2.4 has "couldn't be read **again**" and "What is shown is from". The Library says only "What was read is below." | `app.js` 3598, `efficiency.js`, `library.js` 363: 2.4's words. Tests: usage 258, efficiency 257, laptops 148 and 153 | **Can stay.** All of it is true, and the Library's band has its commit and date |
| **4** | Usage's day and its two closings, the toast, Capture's "found in"; "↑ Out" and "Its flow ›" in the Library; all | "‹", "›", "×" and "↑" typed as letters, a little heavier than the icons beside them | `ui.icon("left")`, `"right"`, `"x"`. usage 292 holds the first two | **Can stay.** They have names for a screen reader and 44 px |
| **5** | Rules, a rule; 390 | The tile stands halfway down four lines, beside the button, not at the name | `style.css` 583, for the rules under 760 px: `top: var(--s4); transform: none` | **Can stay** |
| **6** | A library page, "On this page"; from 1280 | Links 32 px high | `@media (pointer: coarse)`: `min-height: 44px` | **Can stay.** 44 px is asked at 390 and 768; this list shows only on a wide screen |

## The rulings

| Question | Ruling |
|---|---|
| **The foot note and the dashed median line** | The note stays as it is. The line is explained where its figure stands: minor 2 |
| **"1 item in triage" on the Roadmap** | **It stays.** In a sentence, "3 items in triage, 1 bug, the oldest 4 d" says where they are, and the link leads to the tab Triage. "to triage" is a label under a figure. What I wanted gone was "backlog items", a second name for the same thing |
| **"Version" alone on a laptop cut off** | **Right as built.** How long it has been up isn't known, which version it last ran is. Without a version there is no line |
| **Rows under On BobNet that lead nowhere** | **They stay so.** They have no arrow, so they promise nothing; what a screen does isn't changed here (criterion 6); and an agent is reached from Agents. The prototype's links went further than 2.3 |
| **A diagram beside the rail (980 px) or the whole width (1240 px), at 1440** | **Beside the rail.** It is what he approved (shot 26), the other sections stay one tap away, and the drawing can be read at that width. Full screen is there for more |
| **The project choice above a quiet laptop's banner** | **Right as built.** In the Library it says whose library this is, as the tabs do on a project, so it belongs to the band. On Needs you it is a choice within the list, and stands under the banner, at the list |
| **"build HLX-57 build C"** | Once: minor 1 |

Luigi's other decisions, **all accepted**: the sections as a button that looks like the select, up to 960 px; "Home" for "All sections"; "As of main at … · checked … ago from mbp-1"; what the home said over its tiles as a card under them; problems with the standard in grey; a draft's chip grey; "No tokens in these 30 days."; the sizes and washes with names of their own; a ring without blur as an edge.

## Minors 18 to 24 of the last review

| | Seen |
|---|---|
| **22**, whole names in the drawing | **On the real board**, BOB-363 at 390, on its page, on Progress and on the Overview: "Design an-swers", "Design proto-type", three lines, nothing cut. At 1440 whole, without a hyphen. The Overview has a harder one, two labels alike but for their last letter, which can now be told apart |
| **23**, "at least" | **On the real board**: "sessions, at least 178.9M", two lines at 390, one at 1440 |
| **18**, a task's row | **On the real board**: "ready", "0/6 criteria" |
| **19**, "to triage" | Made up, 390 dark: "237 to triage" |
| **20**, two banners | Made up, the Library at 390: 8 px apart |
| **21**, **24** | Not seen by me: no session, and agents under On it now, are in none of the pictures I opened. Luigi drew both |

## BOB-363's criteria, as far as part 1 goes

| | |
|---|---|
| **2**, one set | **Yes.** A test now finds every colour, size and shadow that isn't a token. A state has the same disc and word on the Overview, Agents, Progress and a feature: going on now, idle, stalled, waits on you |
| **3**, header and menu | **Yes**, on every screen I saw, 390 and 1440. A project, a feature and the Library light Overview; an agent, Efficiency, Laptops and rules light Agents |
| **4**, empty, loading, error | **Yes.** Step 9's all drawn; none has a count it can't know, "none" only where it was read. On the real board: "No library from BobNet's laptop yet", "No tokens in these 30 days", true in that copy |
| **5**, 390 px, 44 px, light and dark | Made up: Luigi's whole check, OK, exit 0, on 8c91f99. The real board: no sideways scroll at 390 or 1440, no error, 13 of 13 screens. **Taps, contrast and dark on the real board: part 2** |
| **6**, what screens do | Not run by me. Luigi ran the page's tests, the land the rest |

## Still to see, in part 2

Everything is ready in `/tmp/bob414-daisy/part2`: `bash run.sh`, once. It checks the disk, starts the private copy, takes 76 pictures with one browser at a time, stops and deletes the copy, also when it fails. Beside the pictures it runs the committed check's own functions for taps, contrast, lists and cut words **on the real data**, which the real board's tool doesn't.

1. 390 and 1440, light: BobNet's Roadmap, Features and Triage; an agent; BOB-44, which has the most sessions; Helix's Progress, Roadmap, Features, Triage and its feature with the most sessions.
2. 768 and 1024, light: all of these and the thirteen of part 1.
3. Dark, 390 and 1024: Overview, Needs you, Usage, BOB-363, Roadmap, Triage, an agent, Helix's Progress and its longest feature.
4. What part 1 left open: minor 24 where agents are on a session; a rule and a release's goal at full length; the length of the longest feature at 390 (I expect under 7,000 px).

The real library can't be seen this way: it isn't in a backup. It is judged on the made-up one only.

## What I looked at

- **Made up, step 9**: Usage's day at 1440 and 390 dark, a session and What's factored at 390; its failed, nothing and reading at 390. Laptops and Laptops cut off at both widths, failed, reading and nothing at 390. Rules in four states at 390. The Library: home, sections, all seven kinds of page, five states, at 390 or 1440, three of them in dark.
- **Made up, steps 4 to 7**: an agent, a permission, Progress, Roadmap, Triage, one picture of each at 390, two light, three dark, beside each other.
- **The real board, 26 Dec, light**: all of Overview, Needs you, Usage, Progress, BOB-363, Agents and Efficiency at 390; Laptops and the Library at 390; Overview, Needs you, Progress, Usage and Rules at 1440, the top of BOB-363 and Efficiency at 1440. For the other sizes the log of the pictures: height, sideways scroll, errors.
- The prototype's 26 at 1440 beside the build.

## What I did not look at

- Anything in a browser. A real phone, Safari, a screen reader, zoom, 320 and 360 px.
- 768 and 1024, anywhere: not committed, and not drawn on the real board yet.
- The real Library; a library behind main, a file too large, a viewer that fails, problems with the standard (tests only, by Luigi).
- Full screen, and "Tap to explore". Taps, keys, the focus over a redraw, Back.
- The order of the Overview, Needs you and Problems: BOB-438, after R10.
