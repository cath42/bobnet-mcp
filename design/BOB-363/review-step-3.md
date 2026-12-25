# BOB-411: step 3 of BOB-363 (BOB-403, the look everywhere)

Daisy, 2026-12-25, on `luigi/work` at d00c221, before it landed. Measured against the approved prototype and `spec.md` 2.1, 2.2, 2.4, 2.7 and 2.8 step 3.

**No, not yet: four majors, no blocker.** Each is a small fix in one place, and I tried all four in a copy: they hold. With them in, it's a yes. I then need to see only those four, not every screen again.

**Is it one product, and the one he approved? Yes.** Every address I opened has the header, the band, the cards, the type, the discs and the colours of the prototype, light and dark. What differs is layout, and that belongs to steps 4 to 9. The four majors are things that stopped working or can't be seen, not another look.

## Majors: this step fixes them

| | Where | What is seen | Exact change |
|---|---|---|---|
| **M1** | Your gates on **Triage and Roadmap**: the list that puts an item or feature in a release. 768, 1024, 1440, light and dark; at 390 a long name | The list is 50 to 76 px wide, its arrow lies over the words: "No rele▾", "R13 One m▾". He can't read which release it is in. Before this step it was readable | In `style.css`, `td select.move`: padding `9px 34px 9px 12px` (today's `3px 6px` takes away the arrow's room), `text-overflow: ellipsis`, and from 760 px `min-width: 200px` |
| **M2** | **One of a few** (`.seg`) where it scrolls: Features, Triage, Needs you, the Library. 390 | At every redraw it jumps back to its start. Tap "Done 94" on Features or "No release 177" on Triage and the chosen one is out of sight. Before this step those two didn't scroll. Spec 2.2 and 2.7: its place is kept, the chosen one is brought into view | In `drawView` (`app.js`): note each `.seg`'s `scrollLeft` and chosen one before, set it again after; if the chosen one is another, or it is drawn for the first time, bring it into view inside the `.seg` (not with `scrollIntoView`, which can move the page). Its counts change, so compare without them. A test for both |
| **M3** | **A feature**, every met criterion. All widths, both themes | A green disc with no tick to be seen: it is green on green, 1.5 to 1 in light, 2.0 in dark (needs 3) | Delete `.crit-list li[data-done="true"] .mark { color: var(--ok); }` (`style.css` 498). I measured every disc and tile on 18 addresses in 4 states, light and dark: this is the only one |
| **M4** | **`#laptops` and `#rules`** opened by their address, or reloaded. 390 and 1440 | The page opens scrolled down, 190 px on a phone, 144 on a desktop: the name and the way back are gone under the header. From a link it is right. The browser goes to the part whose id is `laptops`; before this step it stayed at the top | `#laptops { scroll-margin-top: 100vh; }` with a line saying why. The id stays, tests use it |

With M1, M3 and M4 as above, and a version of M2, `shots-bob363.mjs --check` still says OK. The dashboard's tests: 513 pass; one fails because I also took out the turning icon (minor 1), and two files didn't load, since my copy lacks files they import.

**The check should have found M1 and M3.** Add to it: an icon on its disc under 3 to 1, and a `select` whose words are wider than its room. In this step if it's quick, else step 5.

## Minors: the step that takes them

| | Step | Screen, width, theme | What is seen | Exact change |
|---|---|---|---|---|
| 1 | 6 | Progress, Checks; all | The icon of a running check turns round and round, so its play triangle points up, down and left | Take out `.ci-mark.spin` and its animation. Working is the same still disc everywhere. A test asks for the turning by name (dashboard, about 3511): it changes with it, and needs Mario's word |
| 2 | 7 | Features; all | "ready ready · 7 criteria to meet", "draft draft", "done done 6 Oct", the first word 4 px higher. The words are from before; without the pill they read as a mistake | The state once: "ready, 7 criteria to meet". Both on one baseline |
| 3 | 7 | Roadmap; all | The current release says both "open" and "current" | Only "current" |
| 4 | 7 | Triage, couldn't be read; 390 | In Backlog health the disc is at the left, its words at the right, a line lower | Disc and words on one line, left |
| 5 | 4 | Agents, Overview; all | "@mini-1" in amber. Amber is only for what waits on him | `.lap.stale` and `.lap-age` in `--bad`. The same in Usage, "mini-1's as of 38 min ago" (step 9) |
| 6 | 4 | Overview, Progress; 1024 | In a feature's drawing the last stop, on its second row, says "maybe m…" | It wraps to two lines, as at 390 |
| 7 | 4 | Overview; all | "Now build C" in the text's colour | `--work`, as in the prototype |
| 8 | 5 | Needs you, reading; all | Only the words "Reading the board…". Every other screen has its bones | Four rows (2.4) |
| 9 | 5 | Needs you, Progress; all | 20 px discs inside the red line "holds up Marvin, Rosa" lift that line | No discs there; the `hold` icon first (2.3) |
| 10 | 6, 8 | Progress, a feature; all | "tokens unknown" in amber | `--muted` |
| 11 | 8 | A feature; all | "open" where the prototype says "going on now" | The word from 2.1 |
| 12 | 9 | Usage; all | A spike's whole bar is amber or brown | As 2.3: only its foot and its figure |
| 13 | 9 | Laptops; all | "Board reports stuck" in amber | Red (2.3) |
| 14 | 9 | All; 320 | The page is 4 px too wide, a project's page 22. Before it fitted. 360 and 390 are right | The menu's and tabs' side padding smaller under 340 px, until nothing scrolls sideways |

The spec's own later items (the week on the band, sessions folded, the command's dark block, the Library's cards and icons, one name for a session) aren't repeated here. Seen, and right to wait.

## Decided

- **The band says "Overview" until step 4: yes.** The week moves up onto it then, and the name stays for a screen reader only.
- **An open release that isn't the current one is a ring: yes,** the tone of what is planned, never blue. In a release's chip that means grey, the word "open", no icon.
- **The connection keeps today's words,** "live · 2 laptops" and "1 quiet" (Luigi's question 1). It is content, and there the build holds. `spec.md` 2.2 now says so.

## The test changes, 40317fa and d8e1690 by themselves

Read line by line. **They check the same promises,** and stay inside rulings (a) to (h). Nothing is loosened to let a page through, but for two small things:

| | Test | What is no longer checked | Do |
|---|---|---|---|
| a | feature, about 120 | That a criterion moved here is open: "○" went and no label came instead. The other three got theirs | Add its mark's label, "open". In this step, it's one line |
| b | track 184 | The size of the session going on now | 30 px and its ring, in step 4, where the drawing is finished |

- Dashboard 3468: ○ and ● are both grey now, so the tone alone doesn't tell queued from cancelled. The next line of that test checks both words. Fine.
- Dashboard 3515 checks more than before: that no kind has a colour, and the icon's 4.5 to 1.
- Dashboard 597 (h) is stronger than the old one.

## What I looked at

- **All 56 of step 3's pictures' screens** at 390, light or dark or both, beside the prototype's where it has one; 1440 light for every screen but the Library's architecture, use cases, decisions and cards; no states at 1440. 1440 dark: Overview, Needs you, Usage, Progress. 768: Progress, Agents, Needs you, Usage, Overview, Triage's gates. 1024: Overview, Progress, Features, Triage, Library, Laptops, Roadmap's gates. Made anew from a copy of d00c221.
- **What Luigi hadn't opened:** Close a release, Undo in the toast, the rule's form filled in, a diagram and the data model in full screen, a decision's own page. All in the look.
- **Also:** a bug in Capture, an option picked, answered today, a day of Usage, nothing found, an agent nobody knows, a project without a library, cut off and read-once on the main screens.
- **By script:** the check itself (OK, 188 addresses, as in the handoff); every icon on its disc; where each screen opens; Escape and Back; an answer half written kept over a redraw; the focus ring on 14 stops; 320 px.

## What I did not look at

- The real board, a real phone, Safari. All of this is Chromium on made-up data.
- An address with an unknown **project**: the made-up board breaks on it, not the page. Reopening a release: only its button.
- 768 and 1024 in dark, but for Agents, Overview, Triage and Roadmap's gates. A feature's 31,000 px at 390: seven places of it.
- 200% zoom, print, a screen reader.
- The whole of `style.css` and `app.js`: only the rules the findings touch.

## Second look, 2026-12-25: the four majors, at 217243b

**Yes, it can go live.** All four are mended and so is minor 2. Nothing new found in them. Looked at in a copy of `luigi/work` at 217243b, in Chromium, on made-up data; I looked at these five only.

| | | What I saw |
|---|---|---|
| **M1** | Mended | Roadmap's and Triage's gates at 390, 768, 1024 and 1440, light and dark: the words stop with "…" before the arrow, nothing scrolls sideways. **`min(200px, 24vw)`: yes.** At 768 the list is 184 px and says "R13 One model for e…", at 1024 203 to 207 px, "R13 One model for every…" (Triage: "for ever…"). With a 44-letter name, "R13 One place for ev…" and "R13 One place for every acc…". The number and the first words tell which release it is; the whole name is in the opened list. At 390, "R13 One model f…" |
| **M2** | Mended | 390, light and dark: Features, Triage, Needs you and the Library's projects. The last one tapped is in view, and still is after a redraw. Scrolled away by hand, it stays where it was put, on Features while finding too. The Library cards' own choice I didn't try |
| **M3** | Mended | HLX-57's criteria at 390 and 1440: a white tick on the green disc, light and dark |
| **M4** | Mended | `#laptops` and `#rules` at 390 and 1440, light and dark: by address, by a changed address and reloaded, the page stands at its top, the name and the way back in sight |
| **Minor 2** | Mended | Features at 390, 768, 1024 and 1440: "ready, 7 criteria to meet", "draft, no criteria yet", "done 6 Oct", on one baseline. Roadmap's table still says "ready" beside "ready · 7 criteria to meet": two columns, not part of this |

I didn't run the tests or the whole `--check` again; Luigi's handoff has both passing. The other minors stand, each in its step.
