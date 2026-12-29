# BOB-365 "MCP for Guppy", build C: plan

Opened 2026-12-29 ~09:55 CST by Mario (w_1ef5df9f). v2 is at 495de2d; nothing of A or B is deployed, and build C deploys nothing.

## Scope

| Task | What | Who | Order |
|---|---|---|---|
| BOB-447 | the supervisor's line to poe says "by voice, through Guppy" and names an undo's ticked criteria; `board_grants` describes the right to answer | Luigi | run 1 |
| BOB-262 | a ruling says when its cited answer was undone or given again; the undo's notice names the criteria ticked on it | Luigi | run 1 |
| BOB-446 | "by voice, through Guppy", "Answered today", Undo from the broker's word after a reload | Luigi, Daisy looks at the wordings first (no spec) | run 2 |
| BOB-448 | library and README Security | Toad | beside, after his view on BOB-457 |
| BOB-457 | the program's memory, 134 to 156 MB against an aim of 100: decided, not built here unless small | Toad's view, then Peach decides, Finn told | beside |

Not in: the review of A, B and C, go-live (BOB-449), any deploy, any right for guppy-tools, BOB-438, BOB-456, R12, Guppy's repo.

## Steps

1. Peach moves BOB-446, 447, 262 and 448 to Ready. Toad writes what a built file or a smaller protocol import costs a release (BOB-457).
2. Luigi run 1: BOB-447 and BOB-262 (supervisor and broker, no page). Daisy: the wordings for BOB-446, as a note in design/.
3. Peach decides BOB-457 on Toad's view; Mario tells Finn. If it means code, it is planned before go-live.
4. Luigi run 2: BOB-446. Screenshots on phone and desktop come from the test browser of the UI suite; a browser on the Mac only when Bob says that helix is between runs.
5. Toad: BOB-448, once run 1 is on v2.
6. Mario reads each land's diff on origin/v2. Peach accepts the four against their criteria.
7. Close: lead/bob365/build-C-close.md, the handoff with the review's brief as its Next step, the closed event to poe.

## Rules for every worker here

- Every worker runs on claude-fable-5-2 until poe says that Casper has reset the limit. Weekly usage was 93% at 09:46; the supervisor holds at 97%.
  Commit and write the handoff at each slice; start no long run above about 96%.
- Helix first on both laptops and for the run slot: ask Bob before each land and before a browser on the Mac.
- End a program only by its exact pid, never pkill or killall.
- One job per brief; stop at 150 to 200k of context with a handoff.
- Release gate: R11 ends with Casper; nothing of a next release starts before his approval. No manual test is asked of him for a feature.
- The Mac will be restarted once for a Guppy test; poe agrees the moment with Mario.

## For run 2 (BOB-446), settled on 2026-12-29

Daisy's note: design/BOB-365/wordings.md (daisy/work fc85f47; Mario lands it with the build). Its two open questions, as Toad
answered them (consult c_eeba75dd; a ruling once his lines in ADR 0023 §4 and §6 are on v2, with his BOB-457 commit):

1. **Undo after midnight: no broker change, no contract change.** The page asks `waits` with `since` = now minus 24 hours and shows
   a row when it is of today or its `undo.until` is ahead. Only voice answers that can still be undone stay, as "yesterday 21:14".
   The list is the newest 50 (ANSWERED_MAX); accepted. No button on the card, no `seq` on the question's read.
2. **History's who: "Casper · by voice, through Guppy"**, the recorded actor in the title. Decided from the event (`answered_via: voice`
   and `through`), never from the actor's name; any other event by a tools name shows the actor as recorded. The stored event stays.

Also from the note: the broker's refusal of a late undo says "Undo lasts two minutes" (store.ts:3122), which is wrong for a voice answer.
