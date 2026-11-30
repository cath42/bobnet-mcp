# BOB-275 AC2: the supervisor's wait on Casper's Waits (BOB-188 build B2)

AC2: "Dashboard Waits shows the row with the supervisor as asker, no UI change needed. Evidence:
screenshot on phone and desktop."

## How it was shot

Production is behind Cloudflare Access, so as in `design/BOB-44/laptop-mark-check.md`:
`packages/broker/test-ui/shots-bob275.mjs` serves `packages/broker/public` (unchanged by build B) against a
fake broker in the page. Run from `packages/broker`: `node test-ui/shots-bob275.mjs`.

The row is what `waitsOf` returns for a question made by `supervisor_ask` (`board/store.ts`, `supervisorAsk`
and `waitsOf`), as `test/supervisor-ask.test.ts` has it:

- `kind: action`, `ref: A-1`, `asked_by: "supervisor@mbp-1"`: `tx.who` of a supervisor connection is its
  name and laptop, and the test asserts that exact value on the Waits row and in the history.
- Text: `Weekly usage limit reached (resets Sat 2026-12-05 09:00). Nothing resumes by itself.` (design §7).
  Context: laptop, hit time, the parked units with their handoff paths.
- `holds.sessions`: the parked units' declared sessions (BOB-188 build B2, BOB-212 review C, both in the
  ask's project, as §7 has it); `holds.items` empty; `feature` is the first held session's, as `waitsOf` sets it.
- A second row, Q-31 from Mario, sits beside it to show the asker line is the same for both.

## What is shown

Shots in `design/BOB-188/shots-b2/` (all at 390 and 1440): `needs-you-*` (Needs you), `needs-you-open-*`
(its context shown), `overview-*` (the Needs you card on the Overview).

- Group "Holds work up 1", badge `action`, `A-1`, the weekly-limit text in full, "25m".
- Meta line: `BobNet › BOB-188 · holds up build B2, BOB-212 review C · from supervisor`.
- Buttons: Mark done (an action, as Casper marks any action), Show context.
- Context opened: the laptop, hit time, and the parked units with their handoff paths wrap on a phone with
  no sideways scroll.

## How the asker reads

`from supervisor`. The dashboard shows `shortName(asked_by)` unless it is an email (then "you"), so
`supervisor@mbp-1` reads "supervisor", with no laptop. It looks the same as "from Mario".

## Verdict: pass

The row shows with the supervisor as asker, on phone and desktop, with no UI change. Nothing is wrong for
Casper. One thing to know, not a finding: with two laptops, a weekly limit makes one row, the first laptop's,
so "from supervisor" never says which laptop; the context's first line does ("Laptop mbp-1").
