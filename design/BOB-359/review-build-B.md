# Review of build B (BOB-377)

Daisy, 2026-12-25, on f032603. Efficiency (BOB-376) isn't in it: see Part 2.

**Verdict: right in content and structure, and it can stay live. No blockers; 3 majors to fix before BOB-359 closes, 8 minors.**

Seen: the committed shots of BOB-372 to 375 (nearly every state of 373, 374 and 375 at 390, six at 1440, one of them dark; the others I only checked are there), and the live screens on a private copy of the real board at 390, 768, 1024 and 1440. There I also held back, failed and cut each read, and followed 19 links and 14 old addresses. Every link led to the right place, and Back returned to the same spot each time. No page scrolled sideways.

## Majors

### M1. When the page itself is offline, it says things that aren't true (criterion 3)

A phone just taken out of a pocket is in this state. All widths.

| Screen | Offline for | It says | Wrong because |
|---|---|---|---|
| An agent's page | under 3 min | "working", "212k now", "52k of it in the last 10 min", a chart that ends at "now" | nothing says it is an old report |
| An agent's page | over 3 min | "mbp-1 stopped reporting", with a link to Laptops | the laptop is fine; it's this page that is cut off |
| A project's page, Progress | 20 min | "Now build A", its agents and lands | nothing says from when |
| Overview, Projects | 20 min | "Now build A" | the only part of the Overview without "This is from 04:22." |
| Menu | 20 min | "Needs you 17" | no count is shown while it isn't known (BOB-363 spec, "Header and menu") |

Change wanted:
- **Agent's page**, while `behind()`: a banner in place of the laptop's: **BobNet can't be reached.** **This is from ‹04:22›.** No link to Laptops. State **not known**, the figure **at ‹04:22›** instead of "now", the chart ending at that time, no growth flag, "Waiting request" **Not known**, no Stop or Reset. "‹mbp-1› stopped reporting" only while the page is live.
- **Project's page**: the same banner, once, under the tabs, on every tab.
- **Overview, Projects**: **This is from ‹04:22›.** under the rows, as the other parts have.
- **Menu**: "Needs you" without its number while `pageLate()`.

### M2. "Next" names a feature that isn't next (Overview, all widths)

On the real board one project's row shows its current release, then "Next" with a Ready feature that is in no release at all. The same project's Progress says "Nothing in ‹R13› is Ready". The read's `next_ready` is the first Ready feature of the whole project; the row shows it as this release's (`track.js`, `row`).

Change wanted, the first that is true:

| Case | "Next" says | Goes to |
|---|---|---|
| `next_ready` is in the row's release | as today | the feature |
| the release still has features neither done nor open | **Nothing Ready in ‹R13›**, grey | Roadmap |
| nothing is left to start in it, and `next_ready` is in a later release | **‹R14›** before the ref, then as today | the feature |
| otherwise | **Nothing Ready yet**, grey | Roadmap |

### M3. Projects can't be read at a glance on a phone (Overview, 390)

On the real board Projects is 3,133 of the page's 5,513 px. One row alone is 1,303 px: five open features, with titles of three to six lines and the number floating halfway down beside them. Titles in the samples were one line. My spec allowed this, so I have changed it.

Change wanted, on the Overview's row only (Progress keeps all of it):
- A feature's title is cut at **two lines** with an ellipsis, at every width; whole in its `title`. The same for "Next".
- At most **three panels**, in today's order. The rest are one line under them, a link to Progress: **‹2› more open** and their refs.
- The number (**20th**, **R3**) stands at the title's first line, not at its middle.

## Minors

| | Screen, width | What is wrong | Change wanted |
|---|---|---|---|
| m1 | Progress, all | An earlier release all done is an amber line under the panels; the Overview has the box | The Overview's box, above the current release's figures in the same card, one per release: **‹R3› all done.** **Waits for your approval**, to the Roadmap. The line goes. In the spec now |
| m2 | Overview, Needs you, all | "Holds build 1" doesn't say of which feature. An agent is named two ways: "Holds ● Tess (design 1)", with a green dot in a red line, and "Holds Howard, on HLX-57 build C" | Always with its feature, and one way: **Holds ‹TSH-14 design 1›**, or with someone in it **Holds ‹Tess›, on ‹TSH-14 design 1›**. No dot. The Needs you screen stays as it is |
| m3 | Agents, all | "Not running 6" has poe in it, with a green dot and "online" | The heading is **Everyone else** |
| m4 | Overview, Problems, 390 | "Agent stalled" breaks its ref over two lines ("HLX-" / "57 build C") | The `.nb` span the held rows use |
| m5 | Overview, Problems and Done, all | After "Show all 21" there is no way back | **Show fewer** in its place |
| m6 | Overview, all | A release titled "R3 — Voice" reads "R3 — Voice": only the ref is taken off | Take off a dash or colon after the ref too, in the row and in Done |
| m7 | Overview, Problems, 960 to 1279 | Six problems stand as five, and one stretched over the whole width | Three by two there; from 1280 six in a row, as now |
| m8 | An agent on a quiet laptop, 390 | The line says "not known" and drops the "no report 38 min" that 1440 has | **not known, no report for ‹38 min›** at every width, and only the laptop's name after the agent's |

## Luigi's decisions

### BOB-373 (w_6d13efbc)

| Decision | |
|---|---|
| The nine cases of the consult | Yes; in the spec since c78f698. M3 changes one: at most three panels on the Overview |
| Which ask is a release's approval; an earlier release goes to the Roadmap | Yes, in the spec |
| Stops up to 132 px from 520 px | Yes, in the spec |
| BOB-370's 250 ms limit left alone | Not a design matter |

### BOB-374 (w_8f99a90c)

| Decision | |
|---|---|
| Six, then "Show all N" | Yes, with m5 |
| Order: land, stalled, laptop, run, CI, held | Yes. What stands still now comes first |
| The heading stays, grey, while a read is unfinished or failed | Yes. The short flash on load is the honest choice |
| The quiet laptop is a problem on the Overview, a banner elsewhere | Yes |
| "Up to date" only when behind, then no count and no "nothing" | Yes |
| An ask cut at three lines; "about" to ten minutes | Yes to both |
| `#needs/<ref>?project=<key>`, showing what it was and what he said | Yes |
| A failed land or red CI opens Progress at that card | Yes |
| A stalled agent opens at its row | No longer so: its page since BOB-375, which is right |
| `land@ubu1` reads "Land failed" | Yes |

### BOB-375 (w_93dc2401)

| Decision | |
|---|---|
| `#agent/<name>@<laptop>` | Yes |
| "Over 150k" is over; growth and tokens "or more" | Yes, as the criterion |
| Times the usual is cut, not rounded; from 1.5 "1.6 times the usual", uncoloured | Yes |
| Far over, "twice" loses its word | Yes |
| "by Luigi" | Yes |
| A quiet laptop's agent stays, "not known", no growth flag, no Stop or Reset; gone after a day | Yes, with m8, and M1 for when it's the page that is cut off |
| "waits on Mario", grey; "waits on" everywhere | Yes |
| Outside a session: "lead" or "no session" | Yes |
| Allow, Deny, Stop, Reset on the page; the feature page's row still opens in place | Yes until BOB-363 restyles the feature page |
| "Last on" from the reports and 14 days of runs | Yes. The supervisors only on Laptops: yes |
| A project filter on Agents | Yes |

### The old amber line on Progress (w_c78cda28, lines 20 and 21)

My version is right: m1. On the real board a project has a release in this state now, and the same fact looks like two different things on the two screens. It is in `spec.md`, "Cases live data has".

## The shot set, per criterion

In `packages/broker/test-ui/shots/`, each at 390 and 1440.

| AC | Shots | |
|---|---|---|
| 1 | `BOB-374/week-pace`, `-early`, `-used`; hot in `overview-problems`; `usage` | **`week-none` shows "Running hot"**, not "No reading yet": `null ?? reading(0.84)` in `shots-bob374.mjs`, line 60. The state itself is right, in `overview-failed`. Retake |
| 3 | `BOB-374/overview-problems`, `-no-problems`, `problems-held`, `-many` | Retake the two `overview-` ones (below) |
| 4 | `BOB-375/overview-agents`, `-none`, `-long` | Complete |
| 5 | `BOB-373/rows` | Complete |
| 7 | `BOB-375/agent-*`, 13 states | Complete; add one of the page offline (M1) |
| 8 | none | Part 2 |
| 9 | all of them | Complete |
| 10 | `BOB-373/helix-ahead` and `-long` (may grow), `-final`, `-none` | Complete |
| 13 | `BOB-372/progress`, `roadmap`, `roadmap-gates`, `features`, `triage` | Complete |
| 14 | `BOB-374/overview-*` | Retake (below) |
| 15 | `BOB-372/overview`, `BOB-374/overview-*` | Retake (below) |
| 16 | `BOB-375/agents`, `-none`, `-reading`, `-failed`, `-long` | Complete |
| 17 | `BOB-372/progress`, `triage`; `BOB-374/usage` | Complete |

**To retake: every whole-Overview shot in `BOB-374/`** (`overview-*`). They were taken before BOB-375 and show the old Agents part, grouped by project with "waiting on you" and "quiet 42 min". No committed shot shows the Overview whole as it is now. `node test-ui/shots-bob374.mjs` after the fixes does it, with line 60 mended.

## Criterion 3: nothing untrue, no money, no 5-hour figure

- **Money:** none on any screen. The one "$" on the real board is inside a question's own text.
- **5-hour figure:** none, on the Overview or elsewhere.
- **A read unfinished:** each part says it is reading. No count, no "none", no token flag without its usual.
- **A read failed:** each part says it couldn't be read. The rest stays.
- **The page cut off: not met on four places, M1.** Needs you, Problems, Agents and Done on the Overview, and the Agents list, do say from when they are.
- **Untrue with every read in:** M2.
- Known and not counted here: BOB-385, BOB-386, BOB-389.

## Part 2: Efficiency (BOB-376)

To be added when it is built: AC 8, its link in both places, its shots, and M1 to M3 looked at again.

## Outside both specs, for the backlog

- "Feature held" counts a feature whose turn hasn't come: 9 of the real board's 21 problems are an answered ask on work not started, some over 30 days old. Should one count only when its feature is next, or in the current release? The criterion says it counts, so this is Peach's.
- The supervisor's "Weekly usage limit reached" action still waits on him 8 days after that week's reset. It should withdraw itself.
- Ages are written three ways: "33 d", "33 days", "1h 36m" beside "1 h 58 min". One way, with BOB-363's restyle.
- Progress says "open since 1h 57m ago": "open for 1 h 57 min".
- Asks show raw Markdown backticks on Needs you and Progress.
- Needs you on a desktop sets the "Kept by …" note flush right over several lines; it reads better flush left.
- Progress on a phone is up to 9,600 px, most of it closed sessions with every run open. BOB-363 folds them (its choice 5).
