# BOB-414: the last review of BOB-363, after step 9 (BOB-409, with BOB-428 and BOB-429), on every screen

Daisy, 2026-12-27, on v2 221a520, live since 03:05. Measured against the approved prototype and `spec.md` 2.3 to 2.8.

**In two parts.** Part 1 is from the committed shots and 13 screens of the real board at 390 and 1440, light, on 221a520. **Part 2, at the end, is the rest of the real board**: 76 pictures Mario took at 03:20 on c604e6a (221a520 with minors 1 and 2 mended), from last night's backup. I had no browser in either.

| | Verdict | Blockers | Majors | Minors |
|---|---|---|---|---|
| **Step 9**: Usage, Library, Laptops and rules, the sweep | **Yes** | 0 | 0 | 6 |
| **BOB-363 whole**, after part 2 | **Yes, once major M1 is mended** | 0 | 1 | 7 more, three to mend now |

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

## BOB-363's criteria, as far as part 1 went

The final table is in part 2.

| | |
|---|---|
| **2**, one set | **Yes.** A test now finds every colour, size and shadow that isn't a token. A state has the same disc and word on the Overview, Agents, Progress and a feature: going on now, idle, stalled, waits on you |
| **3**, header and menu | **Yes**, on every screen I saw, 390 and 1440. A project, a feature and the Library light Overview; an agent, Efficiency, Laptops and rules light Agents |
| **4**, empty, loading, error | **Yes.** Step 9's all drawn; none has a count it can't know, "none" only where it was read. On the real board: "No library from BobNet's laptop yet", "No tokens in these 30 days", true in that copy |
| **5**, 390 px, 44 px, light and dark | Made up: Luigi's whole check, OK, exit 0, on 8c91f99. The real board: no sideways scroll at 390 or 1440, no error, 13 of 13 screens. **Taps, contrast and dark on the real board: part 2** |
| **6**, what screens do | Not run by me. Luigi ran the page's tests, the land the rest |

## What I looked at, part 1

- **Made up, step 9**: Usage's day at 1440 and 390 dark, a session and What's factored at 390; its failed, nothing and reading at 390. Laptops and Laptops cut off at both widths, failed, reading and nothing at 390. Rules in four states at 390. The Library: home, sections, all seven kinds of page, five states, at 390 or 1440, three of them in dark.
- **Made up, steps 4 to 7**: an agent, a permission, Progress, Roadmap, Triage, one picture of each at 390, two light, three dark, beside each other.
- **The real board, 26 Dec, light**: all of Overview, Needs you, Usage, Progress, BOB-363, Agents and Efficiency at 390; Laptops and the Library at 390; Overview, Needs you, Progress, Usage and Rules at 1440, the top of BOB-363 and Efficiency at 1440. For the other sizes the log of the pictures: height, sideways scroll, errors.
- The prototype's 26 at 1440 beside the build.

## What part 1 did not look at

- Anything in a browser. A real phone, Safari, a screen reader, zoom, 320 and 360 px.
- 768 and 1024, anywhere: not committed, and not drawn on the real board yet.
- The real Library; a library behind main, a file too large, a viewer that fails, problems with the standard (tests only, by Luigi).
- Full screen, and "Tap to explore". Taps, keys, the focus over a redraw, Back.
- The order of the Overview, Needs you and Problems: BOB-438, after R10.

---

# Part 2: the rest of the real board

**Verdict: BOB-363 is a yes once M1 is mended.** M1 is one wrong line on a feature's page. It needs no new look from me if its test says what is written below. The look itself holds on every screen, at 390, 768, 1024 and 1440, in light and dark.

## The major

| | Where, width | What is seen | Exact change | |
|---|---|---|---|---|
| **M1** | A feature's page, Next: the row under "Where it stands", and the last card of Sessions; all. Seen on BOB-363 | **Two lines that can't both be true.** "Now build D, the last one. The plan is final." and right under it "Next: a review session, once build D closes". `nextOf` guesses from the last session's kind and never reads the plan the lead recorded. By the code it is as wrong where the plan names the next one: with "Now review A, then 1 more planned" and build D drawn, Next says the PO's acceptance. The guess is older than BOB-363, but criterion 4 says no screen says something untrue, and spec 2.3 already has "Next ‹build C›" | Below | **Mend now** |

`app.js`, `nextOf(p, f, sessions, track = null)`; its call at 689 becomes `nextOf(p, f, sessions, item?.track)`. From `const last` to the end of `const after`:

```js
const last = sessions.at(-1);
// The lead's plan says what is next; only without it, or past the end of one that may grow, is it the usual order.
const left = track?.plan ? track.sessions.find((x) => x.state === "planned") : null;
if (!last) return { text: left ? stepName(left) : "a design session" };
const ends = `${poOf(p)}'s acceptance`;
const after = left ? stepName(left) : track?.plan?.final && ["design", "build"].includes(last.kind) ? ends : { design: "a build session", build: "a review session", retro: "nothing more on this feature" }[last.kind]
  ?? (last.close && (last.close.majors.length || last.close.blockers.length || last.close.sent_back.length) ? "a build session for the fixes" : ends);
```

The three returns after it stay. I ran this choice alone, outside the page, on nine cases:

| The last session | The plan | Next |
|---|---|---|
| build D | final, none left | ‹Peach›'s acceptance |
| review A | build D planned | build D |
| none yet | build D planned | build D |
| build D | more may be added, none left | a review session, as today |
| build D | none recorded, also when an old broker lists a planned one | a review session, as today |
| review A, which found majors | final, none left | a build session for the fixes, as today |
| review A, clean | final, none left | ‹Peach›'s acceptance, as today |
| none yet | none | a design session, as today |

**Test**, in `feature.test.ts` beside the one at 468, on `.next-banner` and `#next`: a build going on, the plan final and none left, says "‹Peach›'s acceptance"; with build B planned it says "build B"; without a plan, the words of today. The two in `dashboard.test.ts` (2116, 2118) have no plan, so they should hold.

## The minors

Numbers go on from part 1.

| | Where, width | What is seen | Exact change | |
|---|---|---|---|---|
| **7** | Usage, minor 2 as built; all | The dash nearly touches the dot before it: "today so far 0 ·---- median day". It can be read as part of the dot | `style.css`, `.u-med::before`: `margin: 0 5px 0 4px` in place of `margin-right: 5px` | **Mend now** |
| **8** | A feature's band, the project's name; 390 | "Helix / Navigator" breaks in the middle of the link, and a finger between its two halves hits nothing: the 41 px of the check | `components.css`, after 64: `.fh-top a { display: inline-block; }`. The name goes whole to the next line, its box is then a line and 26 px high | **Mend now** |
| **9** | A feature's criteria, "moved to BOB-359 AC 13"; all | The link has its 44 px (`inset: -15px -4px`), but the next criterion lies over the lowest of them, so about 42 are left. The check's "16 px" is the word's height, not the tap's | `style.css` 447: `z-index: 1` in `.crit-sub a` | **Mend now** |
| **10** | Roadmap, a release without features; all. Six of them on one real board | "No features" in its head and "No features in this release yet." under it | `app.js` 1354: with a release and none in it, no list and no empty line, as a closed one has. dashboard 747 and 766 hold the head's words | **Can stay** |
| **11** | Triage's titles, a feature's criteria; all | Backticks as typed: "`done_at`" | `ticks(…)` on both. The spec asked it only of asks (2.5), so this is no miss | **Can stay**, a backlog item |
| **12** | The Overview's drawing; 1024 | One of the lines breaks before its end, and "final" stands alone on a second line | The end bar keeps the last session company: a rule in the drawing's grid. Not worth a change on the last day | **Can stay** |
| **13** | A feature with many sessions; 390 | Long: 8,525 px with 15 sessions, 8,853 with 20. **My "under 7,000" was wrong**: each session's links take two to four rows of 44 px | None now. If it is to be shorter, "Closed at" and "Remote Control" go into "Handoff"; that changes what a screen does | **Can stay**. It is in order, and nothing in it is empty |

**Minors 1 and 2 as built.** 2 is seen, 768 light and 390 dark: the dash is the graph's own, in the same grey, and gone where there is no median. With 7 it is right. **1 is in no picture**: no session was opened on Usage. Its CSS is as I wrote it.

## What the checks flagged

| | |
|---|---|
| 41 px, the project's name | Real, minor 8 |
| 16 px, "BOB-359 AC 13" | Real but small, minor 9 |
| "is open" … "is null" on Triage | **A false alarm, and true.** It is the title of a bug, BOB-351, word for word. The page says nothing of its own there |
| 8,525 px | Minor 13 |
| "UNANSWERED", Agents at 768 and 1024 | A read of the usual tokens still on its way when the log was written, not an error. The pictures are whole |
| Contrast, lists, a drawing's words | **Nothing**, in all 76. Taps were measured at 390 and 768 only |
| Cut words | Only what is meant to be: words for a screen reader, tables' heads under 1200 px, and the filter rows and one table that scroll in their own box. The log keeps only the first eight of a page, so on the long pages the rest is by eye |

## BOB-363's criteria, final

| | |
|---|---|
| **2**, one set | **Yes.** Every screen, also a project of 109 features and 245 items |
| **3**, header and menu | **Yes**, four widths, light and dark. The right item is lit everywhere |
| **4**, empty, loading, error, nothing untrue | **After M1.** The rest holds: no error, no word cut that matters, "tokens unknown" and "at least" where a run is lost |
| **5**, 390 px, 44 px, light and dark | **After 8 and 9**, both a matter of 2 or 3 px. No sideways scroll in 76 of 76; contrast right in light and dark on the real words |
| **6**, what screens do | Not run by me: Luigi's tests, and the land. M1 changes one line's words to true ones; that is criterion 4's, and wants a word in the commit |

**Minor 24** (words under a name, not under the disc): **not seen**. No feature pictured has an agent on it; the two agents on a feature are on BOB-359, which wasn't among the routes. The rule is in the code as I asked for it (`style.css` 460). The same lines on Agents and the Overview stand right.

A rule and a release's goal at full length: the rule is seen, at 768. The goal is seen cut at three lines with "More", not opened.

## What I looked at, part 2

- **Whole, 390 light**: BobNet's Roadmap, Features, Triage, BOB-44; Helix's Progress, Roadmap, Triage and its longest feature.
- **Whole, 768 light**: Overview, Usage, BOB-363, Agents, an agent, Efficiency; the most of Needs you; Laptops, Rules, the Library.
- **Dark**: at 390 all of Usage and of an agent, the first 1,500 px of Triage, Helix's Progress and Needs you; at 1024 all of the Overview and BOB-363, the top of Helix's longest feature.
- **The first screen, light**: Triage, Helix's Progress and its longest feature at 1440; Helix's Roadmap at 1024.
- All three logs: height, sideways scroll, errors, taps, contrast, lists, cut words.

## What nobody looked at

- **By the log only**: Helix's Features at every width; BobNet's Roadmap and Features at 768, 1024 and 1440; most of 1024 light; BOB-44 from 768.
- A session opened on Usage (minor 1), agents under On it now (24), a goal opened, a feature without a session (21), on the real board.
- **M1 and 7 to 9 once mended.** None was tried in a browser.
- The real Library: it isn't in a backup. The agents and the laptop in these pictures are made up by the private copy, the boards are real.
- A real phone, Safari, a screen reader, zoom, 320 and 360 px. Taps, keys and Back on the real board.
