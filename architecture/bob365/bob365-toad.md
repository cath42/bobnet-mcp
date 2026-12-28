# BOB-365 design 1: what Toad hands to Mario

2026-12-28. Design only. Nothing in `packages/` changed, nothing is landed.

| File | What |
| --- | --- |
| `library/decisions/0023-mcp-tools-for-a-voice-agent.md` | The ADR, `proposed` |
| `architecture/bob365/tool-contract.md` | The tools, for Finn. Reads on its own |
| `architecture/bob365/bob365-toad.md` | This file |

All three are in one commit on `toad/work`, the branch's newest.

## The design in five lines

- **No way in from the internet.** Guppy's one MCP client is its brain on mbp-1, also when Casper talks on the phone. Finn is right;
  file and line are in the ADR's Context.
- The tools are BobNet's own module, run inside Guppy's brain on the connection it has. Five read, one writes.
- The right is a new value on a project's rule, `answers: record`. An admin gives it and takes it away with `board_grants`.
- An answer is written only if the question is as it was read back, and a retry with the same id writes nothing twice.
- It needs a broker deploy (migration 14, two new columns), a release tag for Guppy's copy of the client, and a supervisor
  restart only so that poe's message says "by voice".

## Casper's calls

| # | Question | Options | I recommend |
| --- | --- | --- | --- |
| 1 | **Which credential does Guppy answer with?** Any program running as him that has this Mac's credential can call itself Guppy while Guppy isn't running | **1.** The Mac's, as now. No cost. **2.** One of Guppy's own: he makes a token in Cloudflare, and there is a small task on each side. It stops only the name `guppy` from being taken. **3.** One for every name that may speak for him: a release of its own | **1**, and 3 in the backlog. The same program can already pass as poe while poe isn't connected, and poe is admin everywhere |
| 2 | **Does a voice answer count as his acceptance on a gated criterion?** (AC 5) | **A.** Always. **B.** Only on projects where he gives Guppy that level. **C.** Never | **B**, given once Guppy can't take a decision on a locked phone. Until then his answers are recorded but don't tick a gate |
| 3 | **How long can he undo a voice answer?** | Two minutes, as his own (Peach's scope text). Or 24 hours: BOB-262 then comes into the release | **24 hours**: he speaks away from the dashboard. If he keeps two minutes, nothing else changes |

Call 3 changes a sentence in Peach's question for him ("Undo lasts two minutes"), so settle it before that goes out.

## For Peach

- **AC 3, "or message an agent":** the tools can't, and that can be tested. The broker lets every agent on BobNet send messages and
  capture into triage lists, so it would not refuse Guppy. Finn's "ask poe" relies on it. The criterion should say "through the tools".
- **AC 6, "never a private connection":** each read and answer is an MCP call to BobNet's server, but that server runs in Guppy's brain
  and uses the connection it has for heads-ups. If that isn't good enough, the alternative is a separate program with a second
  name beside `guppy` (option B in the ADR).
- **Permission requests** aren't on the board; they are in each laptop's report, which only the owner's dashboard gets. Listing them
  would be more than a new tool. They are out, and the tool's description says so.
- **Reviews and bugs that wait for him** are counted in `waiting`, not listed. Otherwise "nothing is waiting" could be wrong.
- **Taking the right away** is for poe or another admin, on his word. There is no switch for it on the dashboard, which has only the rules
  that hold for every project. A switch would be one more small task, not in the list below.

## The build: tasks in landing order

Sizes: S is a part of a session, M is most of one.

| # | Task | Done when | Size |
| --- | --- | --- | --- |
| 1 | The right and the answer in the broker: migration 14, `answers` on a rule, `answer_by_voice`, export and import | ADR tests 1 to 5 and 9 pass. A `grant` without `answers` leaves it alone | M |
| 2 | Undo of a voice answer, and what counts as a ruling | Tests 6 and 7 pass. With 24 hours: BOB-262 too, and the undo's notice names the criteria ticked on the answer | S (M with BOB-262) |
| 3 | What the reads lack: `version`, `running` on the overview, voice answers with `via` and `undo` in `waits.answered` | Each has a test; an older reader still parses the replies | S |
| 4 | The tools: `voice-tools.ts`, the key on `boardOp`, example results as JSON | Each tool matches the contract with a right of `record`, against a local broker; tests 4, 8 and 10; the time of each read is written down | M |
| 5 | "By voice" on the dashboard, with Undo that survives a reload | Screenshots on phone and desktop; an answer from the dashboard works as before | S |
| 6 | The supervisor's line to poe says "by voice"; `board_grants` describes `answers` | Test on the text; an older notice still reads the same | S |
| 7 | Library: `data-model.dbml`, Guppy in the `.c4` model, use case 0003; README's Security | The library check finds nothing | S (Toad) |
| 8 | Live: deploy, tag, Finn's new copy, the right on `bobnet` first, the spoken checks | AC 1, 2 and 4 with real evidence. Needs GUP-3 | S, waits for Guppy |

**Sessions:**

- **Build A:** 1, 2, 3 and 6 (Luigi). If BOB-262 is in, 6 moves to B.
- **Build B:** 4 and 5 (Luigi), and 7 beside it (Toad).
- **Review:** the whole, by an agent that didn't build it, with the refusals and the retry tried against a local broker.
- **Live:** 8.

Finn can start at once against the contract with a pretend server. Daisy: "by voice, through Guppy" and "Answered today" are
two wordings in a list that exists. A look is enough, no spec.

## What I doubt

1. **Speed.** "Under 1 s" is an aim. I measured nothing. `waits` and `overview` do many small queries for each project, and `progress`
   without a project uses both. If the live board is slower, a leaner read is an extra task.
2. **The Keychain.** I didn't check whether a sandboxed worker can reach it, nor which programs macOS lets read BobNet's items without
   asking. It bears on call 1. Bender or Casper can look; I didn't want to touch a credential for it.
3. **Q-13 itself.** I may not read guppy's board. What I say about it comes from Guppy's files and from you.
4. **`running` can be stale** for a laptop that went off, and it doesn't know poe or other sessions started by hand.
5. **The MCP SDK twice.** If npm puts two copies in Guppy's brain, types and `instanceof` may clash. Finn's build shows it at once.
6. **Citing his words as text** (ADR 0018) can get around level B of call 2. Only the refusal's wording speaks against it.
7. **The specification** was read through a helper that quoted it. The part on hints came to me partly as a summary.
8. The line numbers are from `1e1716c` and Guppy's `e2e3d69`.

## Next

Mario: agree the contract with Finn, put the three calls to Casper, give Peach the points above. When the calls are made, I put them in the
ADR and set it to `accepted`.
