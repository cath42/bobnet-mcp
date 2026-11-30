# BOB-253 design A: acting on Casper's ruling about a gated criterion

Toad, 2026-11-29, session `BOB-253 design A` (R4, second item). The decision is ADR 0018
(`library/decisions/0018-acting-on-caspers-recorded-ruling.md`). This doc covers how it gets built. Line numbers
are at e249d88.

## The case

Helix LAND-232 AC7 was moved to LAND-258 by Casper's ruling (2026-11-28 19:56). Asked again, he said
"Why, I already said so". Riker, Helix's PO, cannot carry the ruling out, for three reasons:

- `criteria` has no action that removes a criterion or moves it (`packages/protocol/src/board.ts:278-285`).
- `edit` changes only text. Nothing changes `casper_gate` after `add` (`store.ts:1947-1951`).
- `check` and `uncheck` of a gated criterion are owner-only (`store.ts:1952`, `ownerOnly` at `:3719`), so poe
  (admin) was refused. The dashboard has no control that ticks a criterion, so in practice no one
  could clear it. Casper would have had to make a raw owner `board_op`.

LAND-232 stays on Waits as a `review_gate` (`store.ts:635-653`) for as long as AC7 is open and gated.

**Rule:** Casper is never asked to click a decision he has already made. Once his ruling is on
record, the PO carries it out and cites the ruling. The record shows whose words they were, who
acted on them and when.

## 1. Who may act on a Casper gate, and on what evidence

**Who:** the owner, as today. Also any agent holding the `criteria` field on the item, when it cites
his ruling. For a move on a ruling, that is the source item only: his ruling names the target, so
the target's grant isn't checked. A move without a ruling (an ungated criterion) needs `criteria` on
both items. *(Amended 2026-11-29, Mario's consult c_7c5f1afc: Helix has no agent holding `criteria`
on both LAND-232 and LAND-258. In the move, `store.ts:2063`'s `require(scope(to))` runs only when
there is no ruling. Inside ADR 0018, which bases a non-owner's move on his ruling and never asks for
the target's grant.)* That agent is the project's PO, or the session PO on an
open feature. `admin` gives no extra right: it already lets an agent change the grants, and that
change is an event. So poe acts only if it holds `criteria`. A Casper gate is carried out by the PO
and is not an operation done by poe.

**Evidence: a `ruling`, in one of two forms:**

| Form | What the broker checks | Extra right |
|---|---|---|
| `{ ref: "Q-31" }` or `{ ref: "A-9" }` | The ref is a question or action in the same project, `answered` or `done`. His words are already on record, written by him (`via: dashboard`) or by a `questions` holder (`via: conversation`). | none |
| `{ words, where, when }` | `words` is his verbatim text (1-4000), `where` says where he said it (1-200, e.g. "Riker's session, relayed by poe"), `when` says when (1-100, e.g. "2026-11-28 19:56"). Not checkable, like `record_answer`'s words. | `questions` (the right to record his words, ADR 0001 §7) |

LAND-232's case is the second form. Riker holds `criteria` and `questions` on Helix, so Riker cites
the 19:56 words.

**Recorded:**

- **A `criterion_rulings` row** for each act on his words: the criterion, the act (`check`,
  `uncheck`, `ungate`, `drop` or `move`), the question or the words with where and when, who acted
  (`by`) and when (`at`). The row is append-only, like events.
- **The `criteria` event, as today,** with one more change, `ac #7 ruling` → `Q-31` or
  `"Why, I already said so" (Riker's session, 2026-11-28 19:56)`. The actor is the agent.
- The owner needs no ruling. If he gives one, it is recorded too.

**How it shows:**

- **On the feature page's criteria card** (`app.js:623`):
  - a criterion acted on through his ruling carries a line: "on your words: Q-31", or the words in quotes with where and
    when, then "· by riker".
  - A dropped criterion is muted, after the live ones, with "dropped: <reason>" or "moved to
    LAND-258 AC 3" (a link).
  - A moved-in criterion carries "from LAND-232 AC 7" (a link).
  - "N of M met" counts live criteria only.
- **In the feature's history:** it reads the events as any criteria change does (`app.js:812`). The new
  suffixes (`dropped`, `moved_to`, `moved_from`, `ruling`) show as their field name and value.
- **On Waits:** nothing new is added. A `review_gate` row leaves Waits once its item has no live gated
  criterion open, which is how LAND-232 leaves. If LAND-258 is In Review with the moved AC still
  gated and open, it shows there. That is correct, because Casper still accepts it there. Daisy owns the
  look. This is content, in the card's existing style, and needs no new design session.

## 2. Removing and moving a criterion

**A criterion is never deleted. It is dropped:** the row stays, with `dropped_at`, `dropped_by`,
`drop_reason`, and `moved_to` when it moved. Its number stays taken, so "AC 8" in old messages
and evidence still means the same line, and new criteria keep taking `max(ord) + 1` (`store.ts:1931`).
Its state, evidence and gate stay as they were, as history. A dropped criterion is final: `edit`,
`check`, `uncheck`, `gate`, `drop` and `move` on it are refused (`conflict`, "AC 7 was dropped
<at>: moved to LAND-258 AC 3").

**Move** = drop on the source, plus a new criterion on the target in the same transaction:

- **The target row:** the same section, next `ord`, the same text, `casper_gate`, `state`,
  `evidence`, `checked_by` and `checked_at`, and `moved_from` = the source row's pk.
- **The source row:** `moved_to` = the target row's pk. So each side points to the other.
- **The rulings:** stay on the source row, where the act happened. The target's `moved_from` leads
  back to them and to the source's history.
- **The events:** one `criteria` event on each item, both with the op's reason. The source's has
  `ac #7 dropped`, `ac #7 moved_to` (`LAND-258 ac #3`) and `ac #7 ruling` if one was given. The target's has
  `ac #3` (its text), `ac #3 moved_from` (`LAND-232 ac #7`), plus `casper_gate`, `state` and `evidence`
  when set.

**A move is refused when:**
- the target is in another project, is the source itself, or is archived;
- the criterion is open and the target is Done (the rule at `store.ts:1850`: a Done item never gets
  an open criterion);
- the source is a bug and this is its last live `ac` (same for `drop`: a bug keeps "It no longer
  happens", `store.ts:3496`, `BUG_DONE`).

**The gate moves with the criterion.** Casper's acceptance stays his on the target. A ruling that
also ends his gate is a separate `gate` act, on the target, citing the same ruling.

## 3. API, store and rights

### Protocol (`packages/protocol/src/board.ts`), additive

```ts
const Ruling = z.union([
  z.object({ ref: QuestionRef }),
  z.object({ words: z.string().trim().min(1).max(4000), where: z.string().trim().min(1).max(200), when: z.string().trim().min(1).max(100) }),
]);
// criteria change, beside add | edit | check | uncheck:
{ action: "check",   section, n, evidence, ruling?: Ruling }
{ action: "uncheck", section, n, reason,   ruling?: Ruling }
{ action: "gate",    section, n, casper_gate: boolean, reason, ruling?: Ruling }   // new
{ action: "drop",    section, n, reason, ruling?: Ruling }                          // new
{ action: "move",    section, n, to: ItemRef, reason, ruling?: Ruling }             // new

interface CriterionRecord {           // + optional fields; an older broker sends none
  dropped?: { at: string; by: string; reason: string; moved_to: string | null } | null; // "LAND-258 ac #3"
  moved_from?: string | null;                                                           // "LAND-232 ac #7"
  rulings?: Array<{ act: "check" | "uncheck" | "ungate" | "drop" | "move"; ref: string | null; words: string; where: string | null; when: string | null; by: string; at: string }>;
}
```

For a ref ruling, `words` is the question's `answer_words`, or for a done action its note (else
"done"). The dashboard and agents then have his words without a second read. `state` stays
`open | checked`, so an old client reads a dropped criterion as one with `dropped` set.

### Rights (`store.ts` `criteria()`, `:1925`)

The check runs in the order below:

1. `rules.require(caller, p, "criteria", scope(item))`, as today. For `move`, also against
   `scope(target)`.
2. **A gated criterion** (`casper_gate = 1`): for `check`, `uncheck`, `gate` with `casper_gate: false`,
   `drop` and `move`, the caller is the owner or gives a `ruling`. Otherwise `forbidden`: "LAND-232 AC 7 is
   Casper's acceptance: the owner, or you with his ruling (`ruling: {ref}` of his answer, or his
   words with where and when)". That replaces `ownerOnly` at `:1952`.
3. **A `ruling` with words:** `rules.requireFlag(caller, p, "questions")`.
4. **A `ruling` with a ref:** the ref is in `p`, `answered` or `done`. Otherwise `invalid`, "Q-31 is open:
   only an answered question or a done action is a ruling".
5. **Gating** (`gate` with `casper_gate: true`) needs only step 1, because it tightens.
6. **An ungated criterion:** a ruling is accepted, recorded and not required.

`edit` is unchanged (see Not in this build).

### Schema (migration 10, `schema.ts`)

```sql
ALTER TABLE criteria ADD COLUMN dropped_at  TEXT;
ALTER TABLE criteria ADD COLUMN dropped_by  TEXT;
ALTER TABLE criteria ADD COLUMN drop_reason TEXT CHECK (length(drop_reason) <= 500);
ALTER TABLE criteria ADD COLUMN moved_to    INTEGER REFERENCES criteria (pk);
ALTER TABLE criteria ADD COLUMN moved_from  INTEGER REFERENCES criteria (pk);

CREATE TABLE criterion_rulings (
  pk        INTEGER PRIMARY KEY,
  criterion INTEGER NOT NULL REFERENCES criteria (pk),
  act       TEXT NOT NULL CHECK (act IN ('check', 'uncheck', 'ungate', 'drop', 'move')),
  question  INTEGER REFERENCES questions (pk),
  words     TEXT CHECK (length(words) <= 4000),
  said_where TEXT,
  said_when  TEXT,
  by        TEXT NOT NULL,
  at        TEXT NOT NULL,
  event     INTEGER NOT NULL REFERENCES events (seq),
  CHECK ((question IS NULL) != (words IS NULL)),
  CHECK ((words IS NULL) = (said_where IS NULL) AND (words IS NULL) = (said_when IS NULL))
);
CREATE INDEX criterion_rulings_criterion ON criterion_rulings (criterion);
CREATE TRIGGER criterion_rulings_no_update BEFORE UPDATE ON criterion_rulings BEGIN SELECT RAISE (ABORT, 'rulings are never changed'); END;
CREATE TRIGGER criterion_rulings_no_delete BEFORE DELETE ON criterion_rulings BEGIN SELECT RAISE (ABORT, 'rulings are never deleted'); END;
```

I chose new columns over a `dropped` state. A new state would mean rebuilding `criteria` (its
CHECKs), and it would break `(state = 'checked') = (checked_at IS NOT NULL)` for a criterion that was
checked before it moved. The price is that every query on criteria counts only live rows
(`dropped_at IS NULL`):

- progress (`store.ts:326-337`);
- the Waits gate (`:638`);
- the bug Done gate (`:3496`);
- the overview's and status's criteria counts, wherever they read `criteria`;
- export (`export.ts:188`) and import (`:524`). These carry the new columns and the rulings, and a
  pre-migration export imports with them null.

`library/data-model.dbml` follows the migration in the same build.

### MCP (`packages/client/src/board-tools.ts:145`)

`criteria {ref, change: {action add|edit|check|uncheck|gate|drop|move, n?, text?, evidence?, reason?, casper_gate?, to?, ruling?}}`, then:

> "A Casper-gated criterion is checked, unchecked, ungated, dropped or moved by the owner, or by you
> with his ruling: `ruling: {ref}` of a question he answered or an action he marked done, or his words
> verbatim `{words, where, when}` (needs the questions right). Don't ask him again for a decision he
> has made. A criterion is never deleted: drop keeps it, with your reason. Move puts it on another
> item, with a pointer both ways."

## 4. ADR, and whose call

**ADR 0018** (accepted, Toad), with a pointer added to ADR 0001 §2's `criteria` row and §5's fixed rules.
It needs an ADR because it changes the schema and the protocol and sets a pattern: an agent with the
right grant carries out one of Casper's gates on his recorded words. Later gates (a release's scope,
for one) can cite the same `Ruling` shape.

**No Casper call.** Acting on his words is already the rule for answering questions. That is a Casper
gate in ADR 0001 §5, and a `questions` holder records his conversation answers with `record_answer`
(§7), which he accepted. This design gives a gated criterion the same trust and the same evidence.
Casper put BOB-253 in R4 (Q-26), and the item says what he wants: "A PO or admin should be able to drop the
gate or the criterion when the record shows his ruling, with his words as evidence". The design
narrows "PO or admin" to "PO". Admin is a right over the grants, so an admin such as poe can still
grant itself `criteria` if it has to act, and that grant is an event.

## 5. Build: one session, six tasks

| # | Task | Draft done line |
|---|---|---|
| 1 | Protocol: the `Ruling` shape; `gate`, `drop`, `move`; `ruling?` on `check` and `uncheck`; the optional `CriterionRecord` fields | `BoardOp` parses all five ruling-bearing actions and refuses a ruling that has both or neither form; `CriterionRecord` has `dropped`, `moved_from` and `rulings`, all optional; protocol tests pass. |
| 2 | Migration 10: the `criteria` columns, `criterion_rulings` with its triggers; `data-model.dbml` follows | A board migrated from 9 has the columns and the table; updating or deleting a ruling aborts; `check-library.mjs` reports 0 problems. |
| 3 | Store: rights and rulings for `check`, `uncheck` and `gate` | A non-owner with `criteria` checks a gated criterion with an answered Q-ref; without a ruling, `forbidden` names both ways; words without `questions` are `forbidden`; an open Q-ref is `invalid`; each act writes one `criterion_rulings` row and the event's `ruling` change. |
| 4 | Store: `drop` and `move` | Moving LAND-232-like AC 7 to another item keeps its text, gate, state and evidence, points both ways and writes one event on each item; a dropped criterion refuses every later action (`conflict`); a move to another project, an archived item or a Done target with an open criterion is refused; a bug's last live AC is refused. |
| 5 | Reads: live-only counts; `CriterionRecord` with the new fields; export and import | Progress, Waits' `review_gate`, the bug Done gate and overview counts ignore dropped criteria (a test: an In Review item whose only gated open AC moved leaves Waits); an export with a moved, ruled criterion re-imports equal. |
| 6 | Dashboard and MCP text: the criteria card (dropped and moved lines, ruling line, live-only "met"), the Done-not-ticked list skips dropped; the `board_write` description | On a feature page, a moved criterion shows "moved to <ref> AC n" linked and the target "from <ref> AC n"; a ruled one shows the words or Q-ref and who acted; it reads well at phone width; the tool description names the new actions and the ruling. |

**After the release** (Mario's, poe's restart; not a build task): Riker moves LAND-232 AC7 to
LAND-258 with `ruling: {words: <his 19:56 words>, where, when: "2026-11-28 19:56"}`, and LAND-232
leaves Waits. Peach can make that BOB-253's acceptance criterion.

## Not in this build

- **`edit` of a gated criterion's text** still needs only `criteria`. A PO can reword what Casper
  accepts without his words. That gap was there before BOB-253, and this build doesn't make it worse. Closing it
  (owner or ruling for an edit of a gated criterion) is one line in task 3. I left it out because a typo fix would
  then need his words. It is captured as BOB-255 for Peach to rule on.
- There is no undo of an act done on his words. The owner can re-add a gated criterion or re-gate one
  (`gate` true needs nothing more), and the ruling row stays.
