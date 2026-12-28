# BOB-365 design 1: Casper's answers, and what they change (2026-12-28)

Given to poe on 2026-12-28 15:33 CST, passed on in m_c6e4832b, recorded on the board.

| Question | His words | Means |
|---|---|---|
| Q-43 | "the mcp exposes tools that guppy can use, if i ask a question or make a request related to a project but where no tool fits the question or request, guppy should determine to use a tool that message poe with the request" | Option C: the scope as asked, 24 hours of undo, and one more tool that sends poe a message and brings back poe's reply |
| Q-44 | "A always" | A voice answer counts as his acceptance on every project where Guppy may answer, from a locked phone too |
| Q-45 | "A" | The program uses this Mac's credential |

## The tool that asks poe

1. For a question or request about a project that no other tool fits. The model may decide that it is needed; Guppy's code reads the request back
   and sends it after his yes, as with every write (poe, m_c6e4832b).
2. It goes to poe@mbp-1 and nobody else. The recipient isn't an input.
3. poe sees that it is Casper's request by voice through Guppy, in his words as transcribed, and that nobody verified who spoke.
4. Guppy gets poe's reply to that request, also when it comes later than one call can wait (GUP-3, criterion 3: after 60 s Guppy says there is no
   reply yet, and speaks it when it comes). A retry doesn't send it twice.
5. It only delivers the request and returns the reply. What poe does with a spoken request is settled between poe and Casper, not here.
6. The program's name still can't message anyone else, nor get anything but poe's replies to its own requests.

## What Q-44 A takes out

The level `rule`, `record_only`, `counts` and the locked phone: every voice answer made with the right counts, so one value of the right is enough.
Finn's small addition for the locked phone isn't needed. Undo for 24 hours is the protection he has, so BOB-262 is in.
It replaces rulings-1.md, point 3.
