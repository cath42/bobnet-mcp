# BOB-365 "MCP for Guppy", build B: closed

2026-12-28. The program that Guppy starts is built, tested and on v2 at 31e1552, with all eight tools. **Nothing is deployed**: it goes live
with BOB-449, and the program reaches the Mac only with a release.

## What there is now

| Task | What it does | Commits |
|---|---|---|
| BOB-444 | The reads have what the tools need: `version` on a wait, what runs now on the overview, voice answers in the answered list with how to undo them | 8f776d7 |
| BOB-445 | The program, `packages/client/src/tools.ts`: an MCP server over stdio that joins as `guppy-tools`, with five reads and `record_answer`; 111 example results as JSON | e1aa908, cab8c10, ae706f1 |
| BOB-416 | The client gives up a connection that went silent, so the program is back within 2 minutes without a restart | 22afe33, a471dde, 31e1552 |
| BOB-452 | `ask_poe` and `poe_replies`: a request goes once, replies are kept until Guppy says that he was told | 473bc07, 44bd229 |

All suites passed on the Mac after the last fix (protocol 244, client 213, broker 382 and 657 of its UI, supervisor 868) and in the land on ubu1.
Mario read all the source: no findings. The first run found four failures: three were the log's wording or a test's own mistake, none changed behaviour
(Luigi's handoff w_75efa214.md has each). The review by an agent that didn't build comes after build C.

## The figures (BOB-445 AC 6)

- **A read takes 2 to 4 ms** against a local broker on the Mac (aim: under 1 s). Against the live broker the network adds its time; measured at go-live.
- **Memory is 134 to 156 MB; the aim was under 100 MB.** It is node and the loaded code, not what the program holds, and doesn't grow with the board.
  BOB-457 holds the decision, before go-live: ship the program as built JavaScript, or change the aim.

## Decided on the way

- The contract is at draft 4 (Toad): what Luigi asked while building is in it, and Finn has it.
- The Keychain is read by a child process, not a thread (Toad agreed; ADR 0023 §1 corrected).
- A dashboard answer carries `undo` for its two minutes too, so that the page can show the button after a reload.
- A reply's `request_id` is in lower case; right after a start `poe_replies` can be empty for a moment. Both are in the contract.

## For build C and go-live

- `app.js` shows a voice answer as "from the dashboard" until build C: give Guppy no right to answer before that is live.
- After the broker's deploy, a program that was already running can say `not_supported` for up to 10 minutes.
- BOB-447 should also name the `ticked` criteria of an undo to poe; BOB-262 also covers "done" shown as his words after an undo.
- Not tried in a test: the real Keychain path, and a real older broker (only a stand-in).
- The other dashboard tests still wait by the clock and can fail a land on a busy laptop.

## Also landed here

BOB-456, "Flip poe between machines", is release R13, approved by Casper (Q-46: "46 yes appeoved"; Q-47: poe's rights are the same on any machine).
Its design must start by Friday 8 January 2027; if R11 isn't finished then, R11 pauses and R13 goes first. Requirements: product/requirements/poe-flip.md.
From 2026-12-28 22:28 CST BobNet's workers run on claude-fable-5-2 (Casper, via poe).
