# The 24-hour window of a voice answer goes (BOB-365)

Toad, 2026-12-31. Casper wants an answer by voice handled like any other. His dashboard answer can be undone for two minutes (`UNDO_MS`), so one by voice then can too. BobNet at `4a84899`, Guppy at `311c149`.

**The smallest change, in BobNet: one file, `packages/broker/src/board/store.ts`.** Delete `VOICE_UNDO_MS` and `undoMs` (`:78-80`), and use `UNDO_MS` at `:3192` (`undo_until`), `:3215` and `:3290`; the refusal at `:3291`
loses its "24 hours" half. No migration, nothing in `protocol` or in the client's program: `undo_until` stays in every result, with an earlier time. It needs a broker deploy, no release. The dashboard follows by itself, as it goes by the
board's time; `answeredSince` (`public/app.js:1478`) no longer needs its day back. The tests that say 24 hours change: `answer-by-voice`, `voice-program`, `voice-examples` and its example files.
**The request id's own 24 hours stay:** they make a repeat safe, and have nothing to do with undoing.

**Does Guppy break? No.** `undo_until` is still a valid time, which is all that `calls.ts:190-195` and `:235` need. What it says about time is taken from it (`orders.ts:520`: "You can undo it on the dashboard until 4:05 PM today"). But four texts become wrong:

| Where | Today | After |
|---|---|---|
| `calls.ts:226` | An answer counts as given through Guppy until `undo_until` | It is forgotten after two minutes. Right, but it causes the next two rows |
| `orders.ts:206` | The model reads "in the last 24 hours" | It offers to take back what can't be taken back |
| `orders.ts:330` | "he has not answered … through you in the last 24 hours" | Untrue from the third minute on |
| `orders.ts:401` | "That answer is older than 24 hours, so it stands" | Untrue; that it stands is true |

**The order.** Finn first: the three texts in `orders.ts` say "a moment ago" and "too late to change, so it stands" and name no length, which is true before and after. Then BobNet's change and its deploy. The other way round nothing fails either;
Guppy only gives a wrong reason until Finn's change is in. Finn's copies of the example files (`brain/tests/voice-tools/`) follow BobNet's.

**What goes with it, for Peach to know.** The correction ("No, I meant B") and taking back by voice, both decided and not yet in BobNet's program (`tool-contract.md`, draft 6), then work for two minutes. That still covers the slip that he
hears at once. After that, any answer is final, wherever he gave it: the project's lead opens the question again, or he asks poe. ADR 0023 §4 and §7 (tests 6, 19 to 22) and draft 6 say 24 hours in many places; I change them with the build.
