# BOB-365: scope of R11 "R4.2 MCP for Guppy" (Peach, 2026-12-28)

## Against the plan: same scope. Four things Toad's design must cover

1. **Undo lasts two minutes today** and takes back only the owner's own dashboard act
   (`packages/broker/src/board/store.ts`, `undo`). A voice answer is an agent's `record_answer`, so
   "an undo he already has for his own" needs building. AC 4 says "as his own (today: two minutes)";
   a longer time would be Casper's call.
2. AC 3 is stricter than the plan's text: per project, no messaging an agent, and a call after the
   right is taken away is refused.
3. New AC 6: reads and answers only through the MCP tools. **Heads-ups stay on Guppy's present
   connection**, which is an exception to Casper's "only via MCP" (27 Dec); the question below says so.
4. "What waits on Casper" means questions and actions. Permission requests are not in the reads
   (the criteria never named them). If Toad's tools could list them read-only, say so; adding it is
   a scope change.

## Scope

In: MCP tools for Guppy to read each project's state (releases, features, progress, running now,
lately, what waits on Casper); to record his answer or an action done, "by voice", with undo on the
dashboard; under a per-project right that can be taken away.

Not in: instruct level; messages to poe or an agent; approvals (BOB-399); other board writes;
heads-ups over MCP; other systems' MCP servers; other outside agents; Guppy's own side (GUP-3).

## Question for Casper (ready to paste)

Kind: question, holds BOB-365, needed before release R11.

**Text:**

MCP for Guppy: is this the scope?

You'll be able to ask Guppy how your projects stand (progress, what's running, what happened lately,
what's waiting on you), answer a board question or mark an action done by voice, and undo that from
the dashboard. It works only on the projects you give Guppy, and you can take that away.

You won't yet be able to: give orders through Guppy, have it message poe or another agent, approve
permission requests by voice, or change anything else on a board. Guppy's heads-ups keep coming the
way they do now, not through MCP, although you said Guppy should talk to systems only through MCP.
Undo lasts two minutes, as for your own answers today.

Nothing is built until you approve this, Guppy's R2 closes and you approve Guppy's R2 and R4. You
can't speak to it until Guppy's side is built too.

**Options:**

- **A (recommended):** Yes, this scope: hear, answer, undo. Smallest, and the rest can follow.
- **B:** A, and Guppy can also send poe a message and read you the reply. A bigger release, and it
  raises what poe may do on a spoken request.
- **C:** A, and heads-ups move to MCP too, so MCP is Guppy's only way into BobNet. More work, and
  you'd notice no difference.

## Doubts

- AC 1 and 2 ask for real spoken checks "through Guppy". They need Guppy's side (GUP-3), so R11
  can't close before it. I kept them; closing on a plain MCP client would be an edit to the evidence.
- "By voice" rests on Guppy's word: BobNet can't tell that Casper spoke. The read-back is Guppy's
  guarantee (spec draft). It belongs in the authorisation question Casper is being asked.
  **Replaced 2026-12-29:** there is no read-back. Casper, typed to poe about 12:25 CST: "Huh, you are
  designing guppy to work in a way that it repeats what I said to me and then I have to say another
  command to send it? Absolutely not, it should be a conversation like it is now". He can correct an
  answer in the conversation, or take it back (BOB-458).
- Release numbers: R11 is now "R4.2" and routine upkeep (R12) was renamed to "R4.3", so the order
  and the numbers agree. R12's goal and hold are unchanged.

## Backlog that touches this (none added)

| Item | What |
|---|---|
| BOB-262 | a cited ruling shows the answer as it is now; a voice answer undone and answered again changes what a ruling shows. Small; worth a look in the design |
| BOB-364, BOB-398 | Guppy depends on protocol v1 and the client's source: tell Finn before changing either (the heads-ups stay on it). The two largely repeat each other; not archived |
| BOB-399 | approvals by voice: out |
| BOB-416 | client never gives up on a silent broker; Guppy works around it: out |
| BOB-380, BOB-440 | narrowed to what is left; neither archived, they don't repeat each other |
