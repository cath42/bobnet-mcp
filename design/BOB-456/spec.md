# BOB-456: where poe is, and the flip

For Luigi. The states, fields and failures are Toad's (`architecture/bob456/for-the-screen.md`, ADR 0024); this says what stands on the screen. Criteria 1, 2, 4, 5 and 6.

- `prototype/`: static, invented data, **ready to deploy as it is**. The purple bar at the foot steps through 16 states (`?s=crashed` opens one). A flip confirmed there runs, 12 times as fast.
- To build from: **`poe.js`** and **`poe.css`**. They use `pieces.js`, `icons.js` and `ages.js` as they are. Never built: `page.js`, `sample.js`, `switcher.css`; the other files are copies of `public/`.
- `tools/check.mjs`: every state's words, without a browser. `tools/shots.mjs`: `shots/` and the checks.

## Where

**One place, on the Overview, where the band ends.** It is the first screen he opens, and no other page is about poe: it belongs to no project, and Laptops is two taps away. No new page, tab or menu item.

- **poe is up: one quiet line** at the foot of the band, under the week (`screen`'s `under`).
- **No poe is up, a flip runs, or one has just ended: a card** in the line's place, across the band's edge (`screen`'s `over`), before every banner. Never both.
- No `poe` field (an older BobNet): nothing at all.

It isn't repeated in Problems. A machine that stopped reporting stays there as today ("Laptop quiet").

## What shows

`shows(poe, now)` picks it, from `live.is` first (Toad: not from `poe_left` alone). `now` runs on from `poe.now`, never the phone's clock.

| State | When | Look | Says |
|---|---|---|---|
| up | `live.is` up | line | **poe is up on mbp-1** · since Tue 08:12 · Open in Claude · [Flip to ubu2] |
| up, with `live.why` | a usage limit that poe waits for | line, grey clock | the same, and `why` under it in amber. On the done card too |
| blink | `unreachable`, for less than 2 min | line, grey | **mbp-1 doesn't answer** for 1 min; poe is on it · [Flip to ubu2] |
| back | `returning`, for less than 5 min; `starting` with no flip | line, grey | **poe is coming back on mbp-1** by itself, since 14:04 · [Flip to ubu2] |
| hand | `live` null | line, grey | **poe was started by hand** BobNet can't see where it runs. Start it from here to flip it later. · [Start on mbp-1] [Start on ubu2] |
| cut off | the page is | line, grey | **poe was up on mbp-1** (or "No poe was up") at 13:58, not known now. No button |
| running | `flip.stage` is one of the four | card, blue | below |
| done | `done`, `live.is` up, for 1 h | card, green | below |
| stayed | `failed`, `live.is` up (or `live` null), for 1 h | card, white, red cross | **poe stayed on mbp-1** · the flip to ubu2 failed at 14:04. Nothing was stopped. · `reason` · [Try ubu2 again] · the link |
| **loud** | `down`; `unreachable` from 2 min on, at once after a flip that failed with `poe_left` false; `returning` from 5 min on | card, **its head filled red** | **No poe is up** · since when, how long · why · the ways on |

- The done card stays 24 h instead of 1 h when `old` is `not_stopped` or `not_saved`: he may look late. Then the line. Nothing to close.
- While the page is cut off no card shows either: a card's facts are "now". The line stands instead, dated.
- Since when: "14:02" today, "Tue 14:02" within 6 days, "3 Jan 14:02" before.

## The flip: two taps

1. **The button names the machine**, so tapping it is the pick. "Flip to ubu2"; on the machine that poe was on, "Start again on mbp-1"; after a failure there, "Try ubu2 again"; before the first flip, "Start on mbp-1".
2. **The question** (`question()`, with Cancel) has the same words on its button. That sends `flip_poe`.

The question's lines, each with its icon (`asked()` has every variant):

1. What happens. Up: "The poe on mbp-1 saves its work and stops. Then a new one starts on **ubu2**." Unreachable: "**mbp-1 can't be reached, so its poe can't be stopped.** BobNet makes sure that it can do nothing any more. Then a new one starts on ubu2, from the last saved state: 10:48, 3 h ago, or newer."
2. "**It takes 5 minutes at most.** Messages to poe wait meanwhile. ubu2 is checked first: if it can't take poe, nothing is stopped."
3. "Helix, BobNet, Vitals and Guppy run only on mbp-1. **While mbp-1 is off, they stand still.**" For every other machine with `projects`. Off now: "They stand still until mbp-1 is back."
4. If poe is up: the old link stops working, the new one shows here.

**Which buttons.** The line has the other machine's. A card has each machine's that can, the likeliest first and filled: after a crash the same machine, after a failure the one that failed, else the other. If poe is up and the other machine can't take it, the line's button is "Start again on mbp-1", for a poe that hangs.

**A machine that can't take poe** is a grey line with why, never a disabled button: "ubu2 can't take poe now: poe isn't set up here." It can't when `can` is false **or** `online` is false: "not connected, last seen 11:02.", then `why`.

**Sending.** The `id` is made at the yes and kept until the reply; sent again with the same one after a reconnect. Meanwhile the buttons are off and say "Sending…". `conflict`: its sentence as a toast, and the new state is drawn. Not connected: today's toast. If `term` changed while the question was open, yes sends nothing: "poe has been flipped since. Look again."

## The card while it runs

Title "Flipping poe to ubu2" ("Starting poe on mbp-1" when none was up, or it is the same machine), with **how long still**: "at most 4 min more", from `ends_by`, rounded up; under a minute "less than 1 min more"; past it "any moment now". Then the steps, down on a phone, across from 760 px:

1. Check ubu2
2. The poe on mbp-1 saves and stops. Or, for `waiting`: "Wait until the poe on mbp-1 can do nothing", with `waits_until`; `saving` can turn into it after 10 s, and only this step's words change. Left out when no poe was running.
3. Start poe on ubu2

Then "**You can lock your phone.** This goes on without it. Messages to poe wait until it is up." There is no cancel. The minutes count without a frame: the page draws again when the words change, as the week's line does.

## After it

**Done.** "poe is up on ubu2, since 14:04, after 3 min"; poe's own line as a quote; the filled button **Open poe in Claude** (`remote_url`; a line says so while it hasn't come); then "Flip to mbp-1", and that the old link no longer works. An hour later the link is on the quiet line.

**mbp-1 off** (`not_stopped`), an amber panel over all that, in the running card too from `starting` on: "**The poe on mbp-1 couldn't be stopped.** The new one starts from the state of 10:48, 3 h old. What came after that isn't in it. The old one can do nothing any more, and ends when mbp-1 is back." The age is measured at the flip, so it doesn't grow. `state_at` null: "How old the state is … isn't known." Also which projects stand still. `not_saved`: the same panel with `old_note`.

**Failed, no poe up** (loud). `reason` as it came, in bold; what became of the old poe; "Messages to poe wait until one is up."; [Try ubu2 again] [Flip to mbp-1]. For `not_up` also: "It may still come up by itself. This page says so if it does."

## For the build

- `--bad-solid: #b92a26` goes to `tokens.css`, light and dark: white on it is 6.2 to 1. It is used only here. The rest of `poe.css` goes to `style.css` after the week.
- `role="alert"` on the loud card only, and drawn anew only when its words change, or a screen reader repeats it each time.
- Every button and link has a `data-fk`, so a redraw keeps the focus.
- Taps are 44 px or more, the card's 48. The card with its buttons fits the first screen at 390 × 844.
- Words never used on the screen: term, lease, broker, laptop's supervisor.
