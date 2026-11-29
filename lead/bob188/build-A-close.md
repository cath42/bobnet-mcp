# BOB-188 build A: close

Mario, 2026-11-29. Session BOB-188 build A (R4). Need: **none**. Review A follows. No rc until after it.

## Done
- Built: Luigi landed `50ed9a8..d420ae5` (BOB-264..270, supervisor only), to `architecture/bob188/design-A.md`.
  Typecheck and tests are green. Evidence for each criterion is in Luigi's handoff,
  `~/.local/state/bobnet/handoffs/bobnet/w_47d9208b.md`.
  - The exit-time land reported "exit 1" only because the range was already on v2.
- My read of the diff:
  - A run ends `failed` with `outcome.limit` only on a main-thread hit at a turn's error result.
  - `limitHit` counts a `rate_limit_event` only when its status is `rejected`. An allowed or allowed_warning
    event carries usage figures only and isn't a hit.
  - Each hit is told once: the event and its synthetic answer share a key.
  - A turn's hits are cleared at its result. Episodes live in the supervisor's SQLite (`usage_holds`,
    `limit_parked`).
  - Nothing outside `packages/supervisor`.
- Criteria: Peach checked all 18 criteria of BOB-264..270 (every one met, no write refused) and moved the seven tasks to In Review.
- Until build B, the Waits ask goes as `supervisor_ask` into the board outbox. Today's broker refuses it
  (bad_frame), and poe then gets one "Please put this on Casper's Waits" line, as designed.

## For the review (Toad)
1. Luigi asks whether a "not_resumed" event is needed for skipped v2 units. That would be build B, or a
   later protocol change.
2. A weekly limit that follows an exhausted 5-hour limit in the same episode gets no ask of its own.
   Its hold extends to the weekly reset. I lean to "not acceptable as is": Casper's Waits row would name
   the 5-hour reset while the laptop stays held for a week. The review rules on it.

## Alongside
- Q-27 = a and Q-28 = a (Casper). ADRs 0018 and 0019 are marked accepted by him (`e63a964`, `0cea3fdc`).
- BOB-253 is shipped:
  - The broker was deployed from `50ed9a8` (Version 7200fd3b) and checked.
  - Tag `v2.0.0-rc.60` is pushed, and poe rolls it.
  - Peach checked AC1-3 and moved BOB-256..261 to Done.
  - AC4 waits on Riker. His LAND-232 AC7 move was refused on rc.59, because the client checks against the
    old protocol. He redoes it after the rc.60 restart. Then Peach checks AC4 and BOB-253 closes.
- Build B (BOB-271..275) is Ready. It runs as its own session after build A's review.
- Casper's question about the feature page: it never draws a feature's description, notes or plan. I
  captured it as BOB-276 for Peach to order.

## Next
- poe starts BOB-188 review A.
- After the review: an rc with build A (and build B, if it is done by then), and poe rolls it.
