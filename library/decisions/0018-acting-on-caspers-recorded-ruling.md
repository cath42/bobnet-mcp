---
status: accepted
date: 2026-11-29
decision-makers: [Toad]
feature: BOB-253
---
# A gated criterion is carried out on Casper's recorded ruling; criteria are dropped or moved, never deleted

- **Status:** accepted (Casper, Q-27 "a: Accept ADR 0018 as written", 2026-11-29), for BOB-253 (session `BOB-253 design A`). Amends ADR 0001
  §2 (the `criteria` table) and §5 (Casper's gates). The build is in `architecture/bob253/design-A.md`.
  Line numbers are at e249d88.

## Context

- **The case.** Helix LAND-232 AC7 was moved to LAND-258 by Casper's ruling (2026-11-28 19:56). When
  he was asked again, he said "Why, I already said so". Nothing on the board could carry the ruling out:
  - `criteria` has `add`, `edit`, `check` and `uncheck` and nothing else
    (`packages/protocol/src/board.ts:278-285`);
  - `edit` changes only text (`packages/broker/src/board/store.ts:1947-1951`);
  - `check` and `uncheck` of a `casper_gate` criterion are owner-only (`:1952`, `ownerOnly` `:3719`),
    and the dashboard has no tick for them.
- **The effect.** LAND-232 stayed on Waits as a review gate (`:635-653`) until Casper clicked a
  decision he had already made.
- **The precedent.** ADR 0001 §5 lists answering a question among Casper's gates. Yet §7 lets an
  agent with `questions` record his conversation answer verbatim (`record_answer`), and that record
  binds.

## Options

1. **Only the owner, with a dashboard control.** This keeps the gate pure, but he clicks again for
   every ruling, which is the failure.
2. **Any `criteria` holder, by giving a reason.** This needs no evidence, so the gate means nothing.
3. **A `criteria` holder, with his ruling as evidence.** The ruling is either an answered question or
   done action ref, or his words verbatim with where and when (words need `questions`, as
   `record_answer` does). It is recorded as its own row and on the event.
4. **Admin as the actor.** Admin is a right over the grants, not over the board's content.

## Decision

Option 3.

- **The ruling and its record.** A `Ruling` is `{ref: Q-n|A-n}` (in the project, answered or done)
  or `{words, where, when}`. The owner needs none. A non-owner needs one to `check`, `uncheck`,
  ungate (`gate` false), `drop` or `move` a gated criterion. Each act on a ruling writes an
  append-only `criterion_rulings` row (criterion, act, question or words with where and when, by, at,
  event), and a `ruling` change on the item's `criteria` event.
- **A criterion is never deleted.** `drop` sets `dropped_at`, `dropped_by` and `drop_reason`. Its
  number stays taken, and its state, evidence and gate stay as history.
- **Move.** `move` drops the criterion on the source and adds it to the target in the same
  transaction:
  - the target is in the same project, with the same text, gate, state and evidence;
  - `moved_to` and `moved_from` point each way;
  - one event is written on each item.
- **The gate moves with the criterion.** Ending it is a separate `gate` act.
- **Gating** (`gate` true) needs only `criteria`.
- **Live criteria.** Counts, the Waits review gate and the bug Done gate read only live criteria
  (`dropped_at IS NULL`).
- **Additive changes.**
  - The wire gains new actions and optional `CriterionRecord` fields (`dropped`, `moved_from`,
    `rulings`), and `state` stays `open | checked`.
  - Migration 10 adds columns and the table, so no rebuild is needed.
- **The pattern.** Any later Casper gate that an agent carries out on his words uses the same
  `Ruling` shape and is recorded the same way.

## Consequences

- **What Casper gets.** He is not asked again for a decision on record. He sees on the feature page
  which of his words each act cited, and who acted.
- **The PO's trust.** A PO holding `questions` can clear a gate by quoting him. This is the same
  trust that `record_answer` already gives, and the quote is kept verbatim with where and when.
- **Queries.** Every query on `criteria` has to filter on `dropped_at`. Task 5 of the build audits
  them, and export and import carry the new columns and table.
- **Open.** `edit` of a gated criterion's text still needs only `criteria`. That gap predates this
  ADR and is left to Peach.
