# BOB-365 review 1, lens 2: the answer, its undo, the correction and the take-back in the store

Range `625c109..feb51c9`. No blocker, no major, 3 minors. Lines are `packages/broker/src/board/store.ts` unless named.

## Findings

### 1. Minor: a correction doesn't use up the id it names, so the first answer can still land after `changed` (`:1856`, `:3172`). Proven by a probe
- Steps: the first answer A (id `first`) is still on its way. The correction B with `replaces: first` arrives, and gets `changed` (nothing stands).
  Then A arrives with its version, which is still the question's: `recorded`. The question now has A, which he had just corrected, and the lead is told A.
- The contract sends the correction in just this case ("After `unreachable` on the first answer ... send the correction with `replaces` at once"). A take-back closes the
  same hole by writing the id into `op_keys`; the correction doesn't.
- Why only minor: A must land between `changed` and the ordinary answer that Guppy then sends. That answer gets `already_answered` with A in `item`, so Guppy can tell him, but A stands until he acts.
  If the ordinary answer is first, A is refused (`already_answered`).
- Fix: in `writeOnce`, do for `answer_by_voice` with `replaces` what is done for `takes_back` (the same `INSERT ... ON CONFLICT DO NOTHING`). A key that exists isn't touched. One test beside test 34, and a line in the contract.

### 2. Minor: ticking again on his new answer with the same evidence records no ruling, without saying so (`:2290`). Proven by a probe
- Steps: a gated criterion is ticked citing Q-1 with evidence `abc123`. He corrects Q-1 by voice (or undoes it and answers again). The lead reads "still ticked until someone unticks it", agrees with the
  new answer, and checks again: same evidence, `ruling: {ref: Q-1}`. The reply is a normal one, but nothing is written, and the criterion goes on showing only the withdrawn answer (`undone_at`, `again_at`).
- The early return is older than this feature; answers that change within 24 hours make it matter. Way round: other evidence, or untick and tick.
- Fix: return early only when there is no ruling, or when the newest ruling's cited answer still stands (`citedAnswer(...).answer` absent).

### 3. Minor: the withdrawal's notice can name a criterion that no longer rests on that answer (`tickedOn`, `:3378`). Proven by a probe
- Steps: Picard ticks LAND-1 AC 1 citing Q-1. Casper unticks it on the dashboard, looks himself and ticks it, without a ruling (the owner needs none). Then he takes the answer to Q-1 back.
  The notice says "Ticked on that answer, and still ticked until someone unticks it: LAND-1 AC 1". A lead may untick what Casper accepted himself.
  By reading, the same goes for a criterion without a gate, unticked and ticked again without a ruling.
- Cause: it looks at the newest ruling, and a tick without a ruling leaves none. `criteria.checked_at` isn't compared.
- Fix: also require that the ruling's `at` is the criterion's `checked_at` (both are `tx.at`, and a move copies `checked_at`).

## Checked and holds

- Once per id: same id again, also after an undo, correction or take-back, gives the first result with `stands` (`:1841`, `:1865`). Other content, project, or the other operation: `id_reused`.
  Another name's id is an error, never its reply (`:1850`). After 24 h the key is gone, and the version stops the repeat of an answer that was recorded and undone (probe: `changed`).
  An answer that never arrived and whose take-back is over 24 h old can be recorded under its id (probe); the contract promises 24 h only.
- A correction: one transaction (`board.ts:51`), all checks before the first write (`:3172-3187`), one notice row in the same transaction. Same question, name, last word and age: `voiceAnswer` (`:3242`).
  A, then B, then a take-back of B: open, not back at A (probe).
- Take-back before the answer: the id is used up, also with `unknown_ref` (`:1856`, test 34). With `no_right` it isn't, and the late answer has no right either.
- Undo: 24 h from the event's `at`, by the board's clock (`:3343`, `:3263`). Two devices at once: one undo, one `conflict`. Undo against a correction at the same moment: one wins, the other gets `changed` (probes).
- An action is reopened, is in `waiting` and holds its item again; so is a question after its take-back (probe).
- Version: every write to a question has an event on it, `keep` is left out (`:3253`). Withdraw and edit take only an open question.
- Rulings: the cited answer is found by the act's event (`:2410`), and an edited option shows the key alone (`:2423`). An open question can't be cited (`:2365`).
- Notices: lead, asker and whoever was told of the first, each once, no tools name (`:3475`, `broker.ts:644`). `toldOf` reads rows kept for 30 days. The supervisor's line fits the notice's fields.
  At 4,000 characters of words everywhere a correction and a take-back go through (probe).
- Export and import: `voice_through`, `answers`, `undo_of` and the rulings' events are carried; both new fields are optional, so an older document is read (`export.ts:647`, `:830`, `:868`). By reading and tests 9 and 29.
- Migration 14: two `ADD COLUMN`s with constant defaults, no rebuild, in one transaction (`board/board.ts:25`, `board/schema.ts:629`), so none is left half run. By reading and its test; not run on a copy of the live board.
- Nothing in the broker, protocol or supervisor leans on a read-back or a confirmation.
- Cost, no finding: `citedAnswer` looks up `undo_of`, which has no index (`:2416`), only for rulings whose answer no longer stands. `AND seq > cited` would keep the scan short.
