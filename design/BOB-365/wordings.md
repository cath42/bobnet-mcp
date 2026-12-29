# BOB-446 and BOB-262: what the dashboard says about a voice answer

Daisy, 2026-12-29, for Luigi. Not a spec: the words, and where each goes. Read from `packages/broker/public/app.js`,
`agents.js`, `style.css` and `components.css` as they are on `v2` (495de2d); no browser was used. Sources: ADR 0023 §2
and §4, `architecture/bob365/tool-contract.md` (`answer.via`, `through`, `undo_until`), BOB-446, BOB-262 AC 1.

**No new component and no new class.** Everything below is a string, or one more element of a class that is there.
All of it wraps as its row does today, so 390, 1024 and 1440 need nothing of their own; where a width matters it is said.

"Guppy" is always the answer's `through` (the broker's `tools_for`), never taken from the name `guppy-tools`.
Examples use Q-412, helix, lead Bob.

## 1. "by voice, through Guppy"

One wording everywhere, in lower case inside a line: **`by voice, through Guppy`**. It stands where "from the
dashboard" stands today.

| Where | In the code | Reads |
|---|---|---|
| Needs you, the answered list | `answeredItem`, `li.answered > .meta`, its second `span` (today "from the dashboard") | `by voice, through Guppy`. A dashboard answer keeps `from the dashboard` |
| The same row, his words | `.said > blockquote` | `as heard: “The tour, but keep it short.”` (as `decidedItem` writes `your note: “…”`). A dashboard answer's quote stays bare. "You picked …" stays as it is, for both |
| The same row, a done mark | `ui.badge("done")` in `.top`, as today | The badge says done; `.meta` says `by voice, through Guppy` just the same |
| The item's card | `namedAsk`, `section.card.waits.named-ask`: one more line after the `blockquote`, `h("p", { class: "muted" }, …)` | `Answered by voice, through Guppy` / `Marked done by voice, through Guppy`. For the other two: `Answered from the dashboard`, `Answered in the project's conversation` (and `Marked done …`). The quote on this card is `as heard: “…”` for a voice answer too |
| History | `historySection`, `.ev-who` | `Casper · by voice, through Guppy`, not `guppy-tools`: it is his answer (§6). The address goes in that span's `title` |
| History, what | `changeLines` | One line: `answered Q-412` or `marked A-7 done`. The changes `answered_via` and the one for `through` get no line of their own (today's fallback would print "answered via none → voice") |
| History, the undo | `changeLines`, `e.op === "undo"`, as today | `Casper took back his change of 28 Dec 21:14`; the answer's line is `li.undone`, as today |

The answered list's first `.meta` span stays `Bob, helix's lead, got a message` for both.

## 2. The list's title

`ui.section("Answered today", { id: "needs-answered", … })`, in place of "Answered from here today". It still holds the
permission decisions (`decidedItem`), unchanged.

A row that stays past midnight because its undo is still open (open question 1) reads `yesterday 21:14` in `.age`
where today's reads `today 21:14`. The title stays.

The page's note (`p.note` at the end of `viewNeeds`): "Answer here or in the project's conversation" becomes
**"Answer here, by voice or in the project's conversation"**. The rest of the sentence stays.

## 3. Undo

**One control for both kinds of answer:** `undoButton` as it is (`.answer-btn`, the `undo` icon, label **`Undo`**), last
in `li.answered > .meta`. No second button and no other label. What differs is only how long the broker lets it stay.

- **From the broker's word.** The row shows the button while `x.undo` is there and `Date.now() < Date.parse(x.undo.until)`,
  with `x.undo.seq`. The local `undoable` map no longer decides for the row, so it is there on any device and after a
  reload. The toast of a dashboard answer keeps its own Undo, as today (AC 3).
- **How long, said before the button:** one more `span` in `.meta`, just before the button:
  **`can be undone until 21:16`**, and when `until` is on the next day **`can be undone until tomorrow 21:14`**. The
  time is `clock(until)`; "tomorrow" is the dashboard's, by Casper's own midnight (`midnight()`), as the row's "today"
  is. Not `stClock`: it names no day for a time ahead. The same line for a dashboard answer (two minutes) and a voice answer (up to 24
  hours): never "24 hours" or "two minutes" in words, only the broker's `until`.
- **Order in `.meta`:** `Bob, helix's lead, got a message` · `by voice, through Guppy` · `can be undone until tomorrow 21:14`
  · [Undo]. `.meta` wraps (`flex-wrap`), so at 390 the button drops to a line of its own, 44px high as it is; at 1024
  and 1440 all are on one line.
- **When the time passes with the page open:** the span and the button go on the next tick (the check at `app.js:4132`,
  now over the rows' `until`). No toast. The row stays, with `by voice, through Guppy`.

**After an undo** (`undoAnswer`, as today): the row leaves the list, the question is back in its group on Needs you
with its age from when it was asked, and the toast reads as today: **`Undone: Q-412 waits on you again; sent to Bob.`**
(`sentTo`). If the result names criteria that were ticked on the answer (BOB-262 AC 2), the toast goes on:
**` 2 criteria were ticked on it and stay ticked: LAND-258 AC 3, LAND-258 AC 4.`** (`critRef`'s form; one: "1 criterion
was ticked on it and stays ticked: …"). Without that in the result, nothing more.

**Refused or too late** (the button is disabled from the tap, as today; `toast(text, false)`; then `loadOverview()`, so
the row shows what the broker says now):

| What happened | Toast |
|---|---|
| Too late: the broker refuses and `until` has passed | `Too late to undo Q-412: it could be undone until 21:14. Ask Bob to open it again.` (Bob: `leadName`; the time is `stClock(until)`, which names the day once it is past: "Tue 21:14") |
| Undone already, or answered again since (a conflict before `until`) | `Q-412 was already taken back, or answered again since. Nothing changed.` |
| Anything else the broker says | its message, as today (`err.message`) |
| Not sent: the page is cut off | as today's failed write; the button is live again on the next draw, while `until` holds |

The broker's own message for too late says "Undo lasts two minutes" today (`store.ts:3122`); for a voice answer it must
not. The dashboard's line above doesn't depend on it.

## 4. Agents: the purpose of `guppy-tools`

The peer's purpose as the broker sends it, whole, never built from the name:
**`BobNet's tools for Guppy; takes only poe's replies`**. Only a peer with `tools_for` gets this line.

- **Laptops and rules, "On BobNet"** (`table#agents`, `td.wide`): `h("div", { class: "team" }, purpose)`, under the
  address, where a team's name stands for the others. It wraps in its cell; at 390 the cell is the row's first line.
- **Agents, "Everyone else"** (`ul.ag-others`, in `agents.js`), if the name is listed there: in `.ag-w`, in place of
  "not run by a supervisor". Its `.ag-on` stays empty rather than say a project.

## 5. A ruling whose cited answer changed (BOB-262 AC 1)

`rulingLine`, `span.crit-sub.ruling`. The line as it is, with the words as they were when acted on, then one more part
at its end. Today: `checked on your words: Q-43 “A always” · by Peach`.

| The cited answer | Added at the end |
|---|---|
| Stands | nothing |
| Undone, the question open again | ` · `**`you took this answer back 29 Dec 09:12`** |
| Undone and given again | ` · `**`you took this answer back and gave another 29 Dec 09:40`** |

- The added part is a `b` (`.crit-sub b`: the text's ink, 600), so it reads out of the muted line. Times are `stamp()`.
- In those two states the ref (`Q-43`, a `b` today) is a link, `a[href=needsHref(key, ref)]` (`.crit-sub a`, which has
  its tap area), to the card of §1 that shows the answer as it is now. With the answer standing it stays a `b`.
- The criterion's disc doesn't change: it stays ticked until somebody unticks it.
- It is part of the same `span`, so it wraps with the line at 390 and is cut by nothing.

## As built (Mario, 2026-12-29)

- History (§1): it is the question's own, a fold on its card, not the feature's History, which has no question events. The words are those of §1.
- An undone done mark without a note (§5) reads `checked on your done mark: A-7`, with no quote: the broker sends "done" as its words.
- The toast after an undo (§3) ends at `sent to Bob.`: the undo's result doesn't name the ticked criteria.
- Open question 1 is settled without a broker change: the page asks for a day back and keeps a row of yesterday while it can be undone. Question 2: as Daisy
  ruled, "Casper", with the recorded actor in the title.

## Open questions

1. **A voice answer after midnight.** The list is of today, the undo lasts up to 24 hours. An answer spoken at 21:14
   is gone from "Answered today" at 00:00 with 21 hours of undo left, and then the only Undo is nowhere. Recommended:
   `waits.answered` keeps a row while its `undo.until` is ahead, whatever the day (the broker's query, BOB-443/444; Toad
   or Luigi to say). The row then reads `yesterday 21:14`, as in §2. If that isn't wanted, the card of §1 (`namedAsk`)
   needs the same span and button, which needs `seq` on the question's read.
2. **History's `.ev-who` as "Casper"** for an event whose actor is `guppy-tools@mbp-1` is my ruling from §6 of the ADR
   (his words, his acceptance). If Toad wants the actor shown as recorded, the line is
   `guppy-tools · by voice, through Guppy`; the rest of §1 holds.
