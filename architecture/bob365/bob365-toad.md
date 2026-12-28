# BOB-365 design 1: what Toad hands to Mario

2026-12-28, draft 3, after Casper's answers (`lead/bob365/rulings-2.md`) and Finn's needs for asking poe (`finn-needs-poe.md`). Design only.
Nothing in `packages/` changed, nothing is landed, and nothing here was run: the claims about the queue come from the broker's code and its tests.

| File | What |
| --- | --- |
| `library/decisions/0023-mcp-tools-for-a-voice-agent.md` | The ADR, **accepted**. New: §9, asking poe |
| `architecture/bob365/tool-contract.md` | The tools, for Finn. What changed, and what isn't agreed yet, is at its top |
| `architecture/bob365/bob365-toad.md` | This file |

## What differs from draft 2

| | Draft 2 | Now |
| --- | --- | --- |
| Tools | Six | Eight: `ask_poe` sends his words to poe, `poe_replies` gives the replies |
| The right to answer | `none`, `record` or `rule` | Yes or no, for each project |
| A voice answer as his acceptance | By level, never from a locked phone | Always. The authorisation of AC 5 is the right itself: without it the answer is refused |
| `record_only`, `counts`, `questions.voice` | There | Gone. The ruling check needs no change at all |
| Undo | His call | 24 hours, BOB-262 in |
| What the broker takes from `guppy-tools` | Reads and voice answers | Those, a request to poe, and acks. In: poe's replies to those requests only |
| Credential | His call | This Mac's |
| Tasks | 11 | 13. Still 5 sessions, one deploy, one release, and no migration for asking poe |

## Asking poe, in short

- **The recipient** is a setting in the broker, `guppy-tools@mbp-1` → `poe@mbp-1`. Nobody who calls can name another.
- **Finn's eight needs are met**, with one difference: a reply's text is never cut, so there is no mark for it.
- **Need 5 needs no table.** The broker keeps a message until it is acked, and delivers it again at each connection. The program acks only when Guppy says
  that the reply was told. Two limits: 30 days, and a told reply can come once more if the program dies in that moment.
- **The retry needs no table either:** the message's id is made from Guppy's `request_id`, so the same request can't be stored twice.
- **A new message instead of a reply** is refused, and the refusal tells poe how to do it right. If poe writes to `guppy@mbp-1`, it is a heads-up as today.
- **poe's client needs no change.** Its instructions do.
- **No right per agent.** Any name can message poe today, so a right would stop nobody. The setting holds this one name to one recipient.

**What to know:**

1. **There is no undo for a request.** poe has it at once, and poe is an admin on every project. What a voice near the microphone can cause is decided by poe's
   instructions alone. Casper has settled them since (2026-12-28; the ADR's §9); without them poe's client says that a message from an agent isn't an instruction.
2. **Taking Guppy off every project doesn't stop it from asking poe.** That takes a change of the setting and a deploy, or taking the entry out of Guppy.
3. `poe_connected: true` means that poe's session is connected, not that poe has read it.
4. If poe calls `deregister`, requests that wait for it are lost, like any message today.

## For Peach: the tasks

Sizes: S is a part of a session, M is most of one. In landing order. The test numbers are the ADR's §7; 1 to 13 kept their numbers.

| # | Task | What changes on the board | Size | Session |
| --- | --- | --- | --- | --- |
| 1 | BOB-441, a name that only runs tools | Title and AC 2: "no messages in or out" but for asking poe (new A). AC 3: the purpose is "BobNet's tools for <name>; takes only poe's replies". Also refused: `deregister` | S | A |
| 2 | BOB-442, the right and the answer | `answers` is yes or no; no `record_only`. AC 1: "with the right" for "with record". Notes: Q-44 is A | M, a little less | A |
| 3 | BOB-443, undo | Title loses "and what counts as a ruling". AC 1: 24 hours. AC 2 becomes ADR test 7: a gated criterion is ticked with a voice answer, and stays so after the right is taken away | S | A |
| 4 | **New A: asking poe in the broker** (`tools_ask`, the setting, poe's replies let through) | New. ADR tests 14 to 16 and 18. Depends on 441 | S | A |
| 5 | BOB-444, what the reads lack | Nothing | S | B |
| 6 | BOB-445, the program | "Its six tools": the title and AC 1 stay right for the six. AC 4: "on every tool that looks into a board". Notes: Q-45 is A | M | B |
| 7 | **New B: `ask_poe` and `poe_replies` in the program**, with example results | New. ADR test 17, and 15 from a new process; the contract's "Asking poe". Depends on 445 and new A | S | B |
| 8 | BOB-416 | Nothing | S | B |
| 9 | BOB-446, the dashboard | AC 1 loses "says so when it doesn't count as his acceptance" | S | C |
| 10 | BOB-447, the texts | AC 2: what the right to answer allows, with no levels | S | C |
| 11 | BOB-262 | In for certain; its note about Q-43 can go | S | C |
| 12 | BOB-448, library | Also: asking poe in use case 0003 and in README's Security | S (Toad) | beside C |
| 13 | BOB-449, live | AC 1: "the right to answer" for "its answers level". New criterion: poe's instructions are settled, one spoken request reaches poe, and a late reply is spoken. Depends on new A, new B and BOB-262 too | S | Live |

**The release:** 13 tasks, two M and eleven S, in the same 5 sessions: Build A, B, C, a review, live. Asking poe adds the two new tasks and no migration, session or
deploy. The simpler right gives a little back in Build A. **Build B is now the fullest** (M and three S); if it runs over, new B can move to C.

On BOB-365 itself:

- **AC 3:** `guppy-tools` may also send a request to poe, to nobody else, and get poe's replies to it. "The right can be taken away" is about answering and
  reading; asking poe isn't under it.
- **AC 5:** the level and the locked phone go. With the right a voice answer counts, from a locked phone too; without it, it is refused and not recorded.
- **New AC 7**, asking poe: a request that no other tool fits reaches poe with his words, marked as by voice and not verified; poe's reply comes back, also late and after a
  restart; a retry doesn't send it twice.
- "Not in scope" loses "messages to poe". Other agents stay out.
- `product/requirements/mcp-for-guppy.md` still has the scope as not approved, and Q-44 as open.
- **BOB-440:** asking poe moves here; approvals and heads-ups over MCP stay. **BOB-380** stays as it is: its "ask" is about raising questions on a board.

## Live, in order

1. The broker's deploy, with the setting.
2. The release tag, and mbp-1's upgrade with its restart. 1 and 2 can swap.
3. The rule for `guppy-tools@mbp-1` on `bobnet`.
4. poe's instructions for a spoken request, settled between poe and Casper.
5. Guppy's entry and the spoken checks, then the other projects.

## What I doubt

1. **Whether poe replies as asked** every time. The message says how, and the broker refuses a wrong one to `guppy-tools`. A reply to `guppy@mbp-1` instead
   comes as a heads-up, and Guppy goes on saying that there is no reply. The live check should try both a quick and a late reply.
2. **Speed.** "Under 1 s" for a read is an aim; nothing is measured.
3. **The Keychain:** whether macOS asks once for the new program, and whether a sandboxed worker can reach the items, isn't checked.
4. **Where releases live:** the path in the contract is the default. Please confirm it before Finn builds on it.
5. `running` can be stale for a laptop that went off, and it doesn't know poe or other sessions started by hand.
6. I haven't read guppy's board; Q-13 comes from Guppy's files and from you.

## Next

Mario: take "Asking poe" and the shorter `record_answer` to Finn, give Peach the table, and tell poe that its instructions for spoken requests are needed before live.
If Finn wants a change, only the contract and §9 of the ADR change.
