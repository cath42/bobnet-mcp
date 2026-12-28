# BOB-365 design 1: what Toad hands to Mario

2026-12-28, draft 2, after Finn's reply and your rulings (`lead/bob365/rulings-1.md`). Design only. Nothing in `packages/` changed,
nothing is landed.

| File | What |
| --- | --- |
| `library/decisions/0023-mcp-tools-for-a-voice-agent.md` | The ADR, `proposed` |
| `architecture/bob365/tool-contract.md` | The tools, for Finn. Reads on its own; what changed is at its top |
| `architecture/bob365/bob365-toad.md` | This file |

## What differs from draft 1

| | Draft 1 | Now |
| --- | --- | --- |
| Where the tools run | A module inside Guppy's brain | A program in BobNet's release, `packages/client/src/tools.ts`. Guppy starts it over stdio through `current` |
| Name | `guppy@mbp-1` | `guppy-tools@mbp-1` reads and answers. `guppy@mbp-1` keeps heads-ups, "ask poe" and `read` |
| Upgrade | Finn takes a new copy | The program ends when `current` moves, Guppy starts it again |
| Messages to and from the name | Open, as for any agent | The broker refuses both, and takes nothing from the name but reads and voice answers |
| Unknown project | `no_right` | `unknown_project`, with the ones Guppy may read |
| Locked phone | `rule` only once a decision couldn't start there | It may start there; `record_only` keeps the answer from counting |
| **Supervisor release** | Not needed for it to work | **Needed**, with mbp-1's upgrade and restart |
| Build sessions | 2 | 3 |

I agree with option B. It costs a name and a process, but it gives something draft 1 couldn't: the broker can hold the name that answers
to answering alone.

**The broker does change for the second name:** one optional field at `register`, `tools_for`. Without it a message to `guppy-tools` would
be reported as delivered, and nobody would read it. The same field is where "through Guppy" comes from. We need a broker deploy anyway.

**The retry survives in full.** The id is kept on the board for 24 hours under the program's name, so restarting the program changes nothing.
Over a restart of the brain, it works if Guppy wrote the id down first.

## Casper's calls

| # | Question | Options | I recommend |
| --- | --- | --- | --- |
| 1 | The credential, below | | **A** |
| 2 | **Does a voice answer count as his acceptance on a gated criterion?** (AC 5) | **A.** Always. **B.** Only on projects where he gives Guppy that level, and never from a locked phone. **C.** Never | **B** |
| 3 | **How long can he undo a voice answer?** | Two minutes, as his own (Peach's scope text). Or 24 hours, with BOB-262 in the release | **24 hours**; Finn supports it |

Call 3 changes a sentence in Peach's question for him ("Undo lasts two minutes"), so settle it before that goes out.

### Call 1, as he could read it

> In Q-13 you let Guppy use this Mac's BobNet credential to listen. To record your answers, a second program, BobNet's own, would use the same
> credential under the name guppy-tools. Is that all right?
>
> **A. Yes, the same credential (recommended).** Nothing for you to do. While Guppy is off, any program running as you on this Mac could
> answer in your name. Such a program can already do more than that today, by posing as poe while poe is off. You see every voice answer
> on the dashboard, and can undo it.
>
> **B. A credential of its own.** You make a token in Cloudflare and store it on the Mac; a small task for us. If it expires, asking and
> answering by voice stop until you renew it. It helps little: a program running as you could still start ours, which reads the token.
>
> **C. Credentials for every name that may speak for you**, poe's too. It closes more, and is a release of its own. Until then, A.

### Risks he should hear with call 2

- From Guppy 0.9 he can go on for 20 s without the wake word, so anyone in the room can say the "yes, send it". It can confirm only the one
  answer that was just read back.
- A phone that Smart Lock keeps unlocked counts as unlocked. The desk has no lock.
- An answer from a locked phone doesn't count as acceptance, but **agents start work on it at once**, like on any answer.

## For Peach

- **AC 3** can now be shown at the broker, "or message an agent" too, for the name that answers. `guppy@mbp-1` can still message
  ("ask poe"), and can't answer.
- **AC 6** holds as written.
- **A project granted to Guppy is two rules**: `guppy` reads, `guppy-tools` reads and answers. Taking both away is what "take Guppy off this
  project" means.
- **AC 5** should name the locked phone, if Casper takes B.
- **BOB-416** comes into the release (task 6). BOB-262 too, with 24 hours.
- As before: permission requests are out. Reviews and bugs that wait for him are counted in `waiting`, not listed. Taking the right away is
  for poe or another admin, on his word; a switch on the dashboard would be one more small task, not in the list below.

## The build: tasks in landing order

Sizes: S is a part of a session, M is most of one.

| # | Task | Done when | Size | Session |
| --- | --- | --- | --- | --- |
| 1 | A name that only runs tools: `tools_for` at `register`, no messages in or out | ADR tests 2 (the messages) and 8 | S | A |
| 2 | The right and the answer in the broker: migration 14, `answers` on a rule, `answer_by_voice` with `record_only`, export and import | Tests 1 to 5 and 9. A `grant` without `answers` leaves it alone | M | A |
| 3 | Undo of a voice answer, and what counts as a ruling | Tests 6 and 7 | S | A |
| 4 | What the reads lack: `version`, `running` on the overview, voice answers with `via` and `undo` in `waits.answered` | Each has a test; an older reader still parses the replies | S | B |
| 5 | The program: `tools.ts`, `voice-tools.ts`, the key on `boardOp`, example results as JSON | Each tool matches the contract against a local broker; tests 4 and 10 to 12; the time of each read and the memory are written down | M | B |
| 6 | BOB-416: the client gives up a connection that went silent | A broker that goes silent without closing the socket, also during an attempt: connected again within 2 minutes of its return, without a restart of the program (ADR test 13) | S | B |
| 7 | "By voice" on the dashboard, with Undo that survives a reload | Screenshots on phone and desktop; an answer from the dashboard works as before | S | C |
| 8 | The supervisor's line to poe says "by voice, through Guppy"; `board_grants` describes `answers` | Test on the text; an older notice still reads the same | S | C |
| 9 | **Only with 24 hours:** BOB-262, and the undo's notice names the criteria ticked on the answer | A ruling whose answer was undone, or given again, says so | S | C |
| 10 | Library: `data-model.dbml`, Guppy in the `.c4` model, use case 0003; README's Security | The library check finds nothing | S (Toad) | beside C |
| 11 | Live: the four steps below | AC 1, 2 and 4 with real evidence; the memory after a day | S | Live, waits for Guppy |

Luigi builds A to C. The review comes after C, by an agent that didn't build it, with the refusals and the retry tried against a local broker.

**Size of the release:**

| | Tasks | Sessions |
| --- | --- | --- |
| **24 hours of undo** | 11: two M, nine S | 5: three builds, a review, live |
| Two minutes | 10: two M, eight S | 5, with a lighter Build C |

So 24 hours costs one small task, and no extra session, migration or deploy. Compared with draft 1, option B costs one more build session.

**Live, in order:** the broker's deploy; the release tag and mbp-1's upgrade, with its restart; the rule for `guppy-tools@mbp-1` on `bobnet`;
Guppy's entry and the spoken checks, then the other projects. The first two can swap.

Finn can start at once against the contract with a pretend server. Daisy: "by voice, through Guppy", "doesn't count as your acceptance" and
"Answered today" are wordings in a list that exists. A look is enough, no spec.

## What I tried, and what I doubt

Tried on this Mac with small scripts: a program notices that its link moved; it ends when its stdin closes or its parent is killed;
today's client with the MCP SDK, connected to nothing, takes 47 MB. The real program will take more.

1. **Speed.** "Under 1 s" is an aim. I measured nothing. `waits` and `overview` do many small queries for each project, and `progress`
   without a project uses both. If the live board is slower, a leaner read is an extra task.
2. **The Keychain.** I didn't check whether a sandboxed worker can reach it, nor which programs macOS lets read BobNet's items without
   asking. It bears on call 1. Bender or Casper can look; I didn't want to touch a credential for it.
3. **Q-13 itself.** I may not read guppy's board. What I say about it comes from Guppy's files and from you.
4. **`running` can be stale** for a laptop that went off, and it doesn't know poe or other sessions started by hand.
5. **Where releases live.** The path in the contract is the default; I may not look into that folder. If mbp-1's settings name another
   one, only the path in Guppy's entry changes. Please confirm it before Finn builds on it.
6. **Citing his words as text** (ADR 0018) can get around level B of call 2. Only the refusal's wording speaks against it.
7. **The specification** was read through a helper that quoted it. The part on hints came to me partly as a summary.
8. The line numbers are from `1e1716c` and Guppy's `e2e3d69`.

## Next

Mario: take the contract to Finn, put the three calls to Casper, give Peach the points above. When the calls are made, I put them in the
ADR and set it to `accepted`.
