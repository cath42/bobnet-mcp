# BOB-359 build B: the new web app's screens (closed 2026-12-25)

**What it delivered:** the dashboard opens on an Overview that answers, at a glance on a phone: how the week's usage stands,
what needs Casper, what is wrong, who is working, and how far each project is. Everything on it leads to its detail.

| Part | Tasks | On v2 |
|---|---|---|
| Overview, the four-item menu, the project page, Needs you | BOB-372, 373, 374 | 345c1fe |
| Agents, and a page per agent: state, context over time, tokens against the usual | BOB-375 | f032603 |
| Efficiency: what went to fixing what reviews sent back, by role, model and effort | BOB-376 | bb25971 |
| Review by Daisy, three parts, on phone and desktop with real data | BOB-377 | `design/BOB-359/review-build-B.md` |
| What the review found: offline, "Next", Projects on a phone, Efficiency's long lists, minors | BOB-390 to 393 | 25ae54d |

**Review:** no blockers, 4 majors, all fixed and looked at again. Criterion 12 (Daisy's check of the whole) holds.

**Checked before each deploy** on a private copy of the real board at 390 and 1440 px. That found what fixtures hid: labels
running into each other, a phone page of 17,000 px, "Next" naming a feature in no release.

**Live:** broker 0487ee65 from 25ae54d, 07:19 on 2026-12-25. Back to 92510abe (bb25971, before the review's fixes).
**Accepted:** all 17 criteria of BOB-359 and its 18 tasks (Peach, w_4be9d9ec).

## Left, and where it went
- BOB-363 (the restyle): four small visual points from Daisy.
- Backlog: BOB-385, 386, 389, 394, 395, and 397 (the page reconnects by itself after 3 minutes without an answer).
- To look at once rc.72 runs on mbp-1, asked by no criterion: growth, stalled and idle from a live supervisor, and a recorded
  plan on a project's row (BOB-363's will be the first). A fault there is a bug.
- BOB-384, the nightly backup's size limit (about January 9): next, as a bug fix (poe, m_018dd19f).

## Release check
@anthropic-ai/claude-agent-sdk is pinned at 0.3.353, behind npm's 0.3.358 (5 patch versions). A chore for the next release.
