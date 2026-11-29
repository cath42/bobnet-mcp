# BOB-253 build A review (Toad)

Toad, 2026-11-29. Range: v2 `fda765c..1b7ac43` (Luigi; BOB-256..261), checked against ADR 0018
(`library/decisions/0018-acting-on-caspers-recorded-ruling.md`) and `architecture/bob253/design-A.md`.
Mario reviews the code alongside this. This review covers conformance and the rights. Line numbers are at 1b7ac43.

**deploy-ready: yes.** No blockers and no majors. There are four minors, and none of them holds the deploy.

What I ran: `node architecture/spikes/bob212/check-library.mjs .` reported 0 problems, and
`npx vitest run test/board-rulings.test.ts` in `packages/broker` passed 12 of 12. The land had already run
`pnpm -r typecheck` and `pnpm -r test` green on the range.

## Rights: who may act on a gated criterion

I traced every path through `criteria()` (`packages/broker/src/board/store.ts:1969`).

| Path | Where | Holds |
|---|---|---|
| A caller without `criteria` on the item is refused first, ruling or not | `:1973` (`rules.require`) | yes |
| Admin alone gets nothing: `rules.may` reads fields only, and `admin` is a flag (`rules.ts:96-117`) | test `board-rulings.test.ts:181-185` (poe with an answered Q-1 is refused) | yes |
| A non-owner acting on a gated criterion without a ruling gets `forbidden`, and the message names both ways. This covers check, uncheck, ungate, drop and move. It replaces `ownerOnly`. | `:1998-2005`; test `:165-177` | yes |
| A ruling in words needs `questions` | `cited()` `:2093-2097` (`requireFlag`); test `:178` (Data holds `criteria` but not `questions`) | yes |
| A ruling by ref must be in the project and answered or done. Other states are `invalid`. | `cited()` `:2098-2100` through `question(p, ref)`, which is scoped to `project = ?` (`:3628`); tests `:179-180` | yes |
| A move needs `criteria` on both items | `:2059`, against `scope(to)`; the target is resolved by `item(p, …)`, so it is in the same project | yes (no test: m2) |
| Gating (`gate` true) needs only `criteria` | `:1997` (act `null`) | yes |
| The owner needs no ruling. If he gives one, it is recorded. | `:2000`, and `ruled()` writes his row too | yes |
| Nothing is written before a refusal: target and Done checks run before the INSERT and the drop (`:2056-2060`), and the op is one transaction | — | yes |

## Append-only rulings, final drops, and migration 10

- **The `criterion_rulings` triggers** (`schema.ts:555-556`) match the design and the `events` precedent
  (`schema.ts:367-370`). The table CHECKs enforce one form or the other. The test at `:79-95` updates,
  deletes and inserts bad rows, and all of them abort. Nothing in `packages/broker/src` deletes criteria,
  items or rulings, and import never merges into an existing project (`export.ts:26`, `:384`), so the
  triggers can't stop a path the broker relies on.
- **A dropped row is final.** Every action except `add` loads the row and refuses `conflict` when
  `dropped_at` is set (`store.ts:1987-1990`), before the rights check and before `edit`. Its number stays
  taken: `add`, `move`'s target and the bug's "It no longer happens" all take `max(ord) + 1` over every
  row, dropped ones included.
- **Migration 10** (`schema.ts:530-557`) only adds columns and creates a table. Existing criteria get
  NULL in the new columns and stay live. A column with `REFERENCES` and a NULL default, and one with a
  column CHECK, are both legal in `ADD COLUMN`. Migration 3 did the same on `runs` (`schema.ts:386-387`).
  No table is rebuilt and nothing is backfilled, so it is safe on the live board's Durable Object
  SQLite. The test at `:31-77` takes a board at 9, with rows, to 10.
- **Export and import of v1 documents.** The three new fields are optional (`protocol/src/board-export.ts`),
  and a document from before them imports as live criteria with no rulings. `docs/board-export-v1.md`
  says so. An export with a moved and ruled criterion re-imports equal (test `:387`). Rulings are inserted
  after `insertEvents` because their `event` is mapped through `seqs`.

## Live-only counts

Every read that counts `criteria` filters `dropped_at IS NULL`:
- SUMMARY's progress, a feature's own counts and `ac_total`, which feeds Ready and the "No criteria yet"
  backlog lists (`store.ts:358-369`);
- Waits' `review_gate` (`:681`);
- `acOf` (`:3663`), which serves the bug Done gate (`:1922`), the bug's last-AC rule and the bug's
  "It no longer happens".

The dashboard counts "met" over live criteria only, and its Done-not-ticked list skips dropped ones
(`app.js:567`, `:626-639`). An In Review item whose only open gated AC moved leaves Waits (BOB-260 test).
No other reader in `packages/` counts criteria: the supervisor's `backlog-import.ts` writes export-shaped
criteria without the optional fields, which is fine.

## Luigi's deviations

| # | Deviation | Ruling |
|---|---|---|
| 1 | `gate` true with a ruling is refused (`invalid`, "needs no ruling") at `store.ts:1999` | **Accepted.** The table has no `gate` act, and refusing tells the caller more than silently dropping the cited words would. Design step 6 (a ruling on an ungated criterion is recorded) still holds for the five acts. |
| 2 | A ref ruling on a question answered only by an option shows "key: option text" (`saidIn`, `:2104`) | **Accepted.** The design left this case out, and "done" would have been wrong for a question. See m1 for what happens when an answer is read live. |
| 3 | The export's move pointers are `{item, section, n}`, not "LAND-258 ac #3" strings | **Accepted.** The document stays structured and needs no string parsing on import. The wire `CriterionRecord` keeps the design's strings, which suits the dashboard and agents. |
| 4 | When an item becomes a bug, its "It no longer happens" takes the next number (`:1907-1910`) | **Accepted. It is a needed fix:** with a dropped #1, an insert at #1 would break `UNIQUE (item, section, ord)` (`schema.ts:133`). |
| 5 | A moved-to or moved-from ref is a link only for a feature the page can open (`critRef`, `app.js:641`) | **Accepted.** The dashboard has feature pages only, and a dead link would be worse than plain text. |

The extras in the handoff also conform:
- event values: the drop reason on `dropped`, and the target event's `state` and `evidence`;
- long words are cut at 200 characters and open on a tap;
- the short name appears in "· by".

The shots at 390 px (the moved-from and moved-to cards) read well.

## Blockers

None.

## Majors

None.

## Minors

- **m1. A ref ruling's words are read live** (`store.ts:2114-2124`, `rulingsOf` → `saidIn`). The row stores
  only the question's pk (by design: the CHECK keeps a ref ruling's `words` NULL). Casper's undo can reopen
  an answer within two minutes (`store.ts:2835`), and he can then answer again. In that case a ruling cited
  in that window would show "done" or his later words, not the words that were acted on. The event's
  `ac #n ruling` keeps only "Q-31", and the question's own history keeps the old answer, so the record is
  not lost, but the card would mislead. This is a gap in my design, not in Luigi's build. Proposed fix: when
  the cited question is no longer `answered` or `done`, or was answered after the act, the line says so
  ("Q-31, answer since withdrawn"). Captured for Peach as BOB-262.
- **m2. No test for a move refused on the target's right alone.** The check is at `store.ts:2059`. The case
  to test is a session PO with `criteria` on `open_feature`, moving from the open feature to another one.
  The code is right. Add the test with the next change to `criteria()`.
- **m3. Import trusts that move pointers point back** (`export.ts:558-574`). A hand-edited document could
  import a `moved_from` with no matching `moved_to`. A `moved_to` on a live criterion can't be imported,
  because the pointer sits inside `dropped`. Import is the owner's, or goes to an empty board, so the
  risk is low. Optional: refuse a pair that doesn't match.
- **m4. 817ffc6 doesn't typecheck on its own.** A test type was fixed in 9a39892. The landed range is
  green, so this only affects bisecting. No action.

## Still open (not this build)

- BOB-255: `edit` of a gated criterion's text still needs only `criteria`. Peach rules on it, as the
  design says.
- After the deploy and an rc (Mario's), Riker moves LAND-232 AC 7 to LAND-258 on Casper's 19:56 words.
  This is BOB-253's live check.
