# BOB-365 review 1, lens 4: the dashboard page

Diff `625c109..feb51c9 -- packages/broker/public`. No browser and no test suite was run. "Proven" below: the page's own functions
evaluated in node with stubs. "Read": from the code only. 0 blockers, 1 major, 4 minors.

## Findings

### 1. MAJOR: "You picked ..." can show an option text he did not pick (proven)
`packages/broker/public/app.js:2217` (`answeredItem`), cache at `app.js:1751` (`loadQuestion`).
The row gets only the option's key, and looks up its text in `questions`, which is read once per page and never again for this row
(`!questions.has(...)`). Options of an open question can be edited under the same key (`store.ts`, `question_edited`).
1. Page open; he answers Q-1 by voice with option a, "Ship it on Monday". The row reads and caches the record.
2. He takes it back (Undo or by voice). The lead changes the text of a to "Don't ship before January".
3. He answers a again by voice. The row says "You picked Ship it on Monday" until the page is reloaded.
Opening the answer form once before the edit fills the cache as well, so no take-back is needed. An option added after the read
shows as its bare key. Before this feature a new answer on the same page went through the form (but for one given on another device), which reads the record again after
an edit; a voice answer doesn't. The named card (`loadAsk`) reads it anew and is right, so the two can contradict each other.
Smallest fix: read the record again when the cached one isn't of this answer (`q.answer?.at !== x.at`), once per `at`, so that an
error doesn't loop; until it is there, don't show the cached text. Or send the option's text in `waits.answered`.

### 2. minor: more than 50 answers in 24 hours, and the oldest voice answers lose their Undo (read)
`packages/broker/src/board/store.ts:713` (`LIMIT ANSWERED_MAX`, 50 at :85). The limit is over all projects and counts dashboard
answers whose two minutes are over. The 51st newest leaves the list while the broker would still undo it, and the card (`namedAsk`)
has no Undo, so there is none on the page. Unlikely at his pace, hence minor.
Fix: exempt from the limit the voice answers of the last 24 hours.

### 3. minor: the keyboard's place is lost on Undo, and every Undo has the same name (read)
`app.js:2201` and `app.js:1855`. The tap redraws at once with the button disabled; `focusKey` can't focus a disabled button, so the
focus falls to the page. On a refusal the button comes back live without focus; on success the row is gone and the focus isn't
moved. The loss existed for two minutes after a dashboard answer; now several rows have Undo for a day, each named only "Undo".
Fix: `aria-disabled` instead of `disabled` (`undoing` already stops the second tap), and `aria-label` "Undo the answer to Q-412".

### 4. minor: a long unbroken word in his words can push the named card wider than a phone (read; browser step 1)
`packages/broker/public/style.css:320`. `.named-ask .q` has `overflow-wrap: anywhere`; the card's `blockquote` and "You picked" line
don't, and neither `.card` nor `body` gives it. The rule is older, but this card is where a voice answer is read back.
Fix: put `overflow-wrap: anywhere` on `.named-ask` itself.

### 5. minor: "today", "yesterday" and "tomorrow" go by the device's clock (read)
`app.js:1475` (`midnight`), used by the new words at `app.js:2213` (`untilWords`) and `app.js:2221`. Undo itself goes by the broker's
clock. On a device a day ahead (the case `needs.test.ts:296` sets up) an answer of half an hour ago reads "yesterday", and its
"until" loses "tomorrow". With a few minutes' error it is wrong only around midnight.
Fix: `new Date(brokerNow())` in `midnight`.

## Needs a browser

1. 375 px, `#needs/Q-n?project=<key>` of a voice answer whose words are one 300-character word without spaces. Failure: the page
   scrolls sideways, or the text leaves the card.
2. 375 and 1440 px, voice answer of 4,000 characters with `<b>x</b>`, `"` and `&` in it, in "Answered today" and on its card.
   Failure: bold text, missing characters, or meta and Undo overlapping the text.
3. Keyboard: Tab to an Undo, press Enter, let the board refuse (conflict). Failure: the next Tab starts at the top of the page.
4. VoiceOver on the phone: tap Undo. Failure: the "Undone: ..." toast isn't spoken (the live region is `hidden` until it is filled).

## Checked and holds (read, unless said)

- Undo is shown by the broker's clock and its `until`, on any device and after a reload: `app.js:1851`; the clock's offset is asked
  for before the first read of the answers (`app.js:4234`). It goes within a second of the time passing: `app.js:4187`.
- The page's bound is the broker's: `store.ts:3263` (`undoOf`) and `undo` use the same event time and the same 24 h.
- Double tap: one write, `undoing` at `app.js:1857`. A drop in between resends under the same key.
- Undone or corrected elsewhere: a push reads the list again; a tap that crosses it gets "already taken back, or answered again
  since", as in wordings.md. There is no confirm step to go stale. If the row went before the tap (the toast's own Undo), or its time
  ran out while an answer form held the redraw, the broker's own sentence shows instead: true, in other words.
- A correction reads as two history lines, his, with the first answer muted; a take-back has his words: `app.js:2339`. Every event
  the store writes on a question has its word there.
- Ruling lines: undone, and given again, with times, link and the done mark without a quote: `app.js:830`, `store.ts:2410`. An open
  feature page reads itself again on any change of its project: `app.js:4320`.
- Wordings are as wordings.md and its "As built". Dashboard answers keep their quote, "from the dashboard" and two minutes; they now
  also say until when, as specified.
- His words are always text nodes (`h`, `app.js:107`). Times are local (`clock`, `stamp`, `stClock`).
- Overview shows no answers, so nothing there changes. Agents and Laptops show the purpose only for a peer with `tools_for`.
- Shots looked at: `answered-390`, `history-1440`: no overlap.
- Not worth a fix: on the night the clocks go forward, "yesterday" or "tomorrow" can be a day off for answers given after 23:00.

## The browser run (Mario, 2026-12-30 01:39, headless Chromium, in Bob's window)

- `test-ui/shots-bob365.mjs` as it is, at 390 and 1440 px: OK. The new shots match wordings.md.
- The same with words of 4,000 characters with markup, quotes and a 400-letter word in them:
  - Step 2 passes: "Answered today" escapes and wraps them, and Undo stays below the text, at both widths.
  - Step 1 fails: the question's card scrolls sideways at both widths (finding 4 is now proven).
- Step 3 (focus after a refused Undo) wasn't run; finding 3 stands as read. Step 4 (VoiceOver on a phone) can't be run here.
