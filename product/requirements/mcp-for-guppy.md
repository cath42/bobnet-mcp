# 13. MCP for Guppy

**Who needs it:** Casper, by voice through Guppy (project guppy, lead Finn). Release R11, feature
BOB-365; its criteria are on the board and only there.

## What it must do

Through MCP tools BobNet exposes:

1. Guppy reads each project's state: releases and features with progress, what runs now, what
   happened lately, what waits on Casper.
2. Guppy records his answer to a board question, or an action done, marked "by voice". It counts
   as his acceptance, on gated criteria too, from a locked phone too (Q-44). He can undo it from
   the dashboard for 24 hours. In the same conversation he can correct it ("No, I meant B") or take
   it back ("Forget it"): Guppy replaces or takes back an answer or done mark it recorded itself,
   through the same tools name, while that one is still the last word and at most 24 hours old
   (BOB-458). A replacement withdraws the old one and records the new one together or not at all; a
   take-back does what Undo on the dashboard does. Whoever was told hears what holds now. Never
   anybody else's answer, and no other board write by voice.
3. A right that allows only that, per project, which can be taken away.
4. For a question or request about a project that no other tool fits, Guppy sends poe his words,
   and brings back poe's reply, also a late one (Q-43). Only to poe.
5. It is a conversation: he says it, Guppy does it and says that it did, and it asks only when it
   can't tell what he means. No read-back and no confirm step, in the tool texts too.

**To go (BOB-470):** the 24-hour window above. Casper (Q-50, 2026-12-31): "Keep it simple, its questions and
answers, voice answers do not change anything". Until that chore lands, the above is what runs.

## How it is met (ADR 0023, accepted)

- The tools are a program that BobNet installs with its release and Guppy starts over stdio, like any
  MCP server. Nothing new is reachable from outside the Mac, and it takes a supervisor release.
  It uses this Mac's credential (Q-45).
- Guppy has two names. `guppy-tools` reads, answers and asks poe, and takes only poe's replies to
  its own requests; the broker refuses it everything else. `guppy` keeps heads-ups and can still
  message an agent, but can't answer. A project given to Guppy is a rule for each.
- The right to answer is yes or no for each project. It doesn't cover asking poe: the recipient is a
  setting in the broker, and stopping it takes a deploy, or taking the entry out of Guppy.
- Eight tools: five read, `record_answer`, `ask_poe` and `poe_replies`. Finn hasn't agreed the last
  two yet (2026-12-28).
- Tasks and where the design falls short: `product/bob365-tasks.md`.

## Not in this release

An instruct level; messages to any agent but poe; what poe does with a spoken request (settled
between poe and Casper, before going live); approving permission requests (BOB-399); any other board
write; heads-ups as MCP notifications (Guppy's present connection carries them); other systems' MCP
servers; other outside agents; anything built in Guppy (GUP-3). Later: BOB-380 (ask, instruct),
BOB-440 (approvals and heads-ups over MCP).

## Settled with Casper

- 2026-12-24, guppy Q-3: "3. B no restrictions" (then: decisions by voice with a read-back;
  the read-back was replaced on 2026-12-29, below).
- 2026-12-25 08:43 CST, to poe: "first version should allow me to ask questions about the state of
  projects in bobnet, progress, activity, pending questions etc. And yes allow me to answer
  questions too."
- 2026-12-25 ~09:57 CST, to poe, on voice answers as rulings on his gates: "if Gubby has proper
  authoritzation then then answer would be yes".
- 2026-12-27, to poe: Guppy talks to systems only through MCP tools they expose (verbatim in BOB-440).
- 2026-12-28 15:01 CST, "Yes" to poe: MCP for Guppy is the next release, ahead of R12.

- 2026-12-28 15:33 CST, to poe, on Q-43 (the scope; option C): "the mcp exposes tools that guppy
  can use, if i ask a question or make a request related to a project but where no tool fits the
  question or request, guppy should determine to use a tool that message poe with the request".
- Same message, Q-44 (do voice answers count as his acceptance): "A always". Q-45 (this Mac's
  credential): "A".
- 2026-12-29 about 12:25 CST, typed to poe, on Guppy's design: "Huh, you are designing guppy to
  work in a way that it repeats what I said to me and then I have to say another command to send
  it? Absolutely not, it should be a conversation like it is now". No read-back, no confirm step.

The scope is **approved** (Q-43). The builds wait for Guppy's R2 to close and for Casper's approval
of Guppy's R2 and R4; BOB-365 and its tasks stay Draft until then.

## Must not break

- A question is answered once; an undo opens it again and tells whoever was told.
- With no read-back, what still holds: his words as transcribed, never the model's wording; code
  makes the call; one request id per answer or request; a changed question is refused; 24 hours of
  undo for answers (a request to poe has none); the rights.
- A request to poe reaches poe alone, and a retry doesn't send it twice.
- Answering on the dashboard and in a project's conversation works as before.
- Protocol version 1 and how the client finds its settings: Guppy's heads-ups depend on them
  (BOB-364, BOB-398).
