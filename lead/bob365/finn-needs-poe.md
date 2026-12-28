# What GUP-3 needs from the tool that asks poe (Finn, 2026-12-28, m_a2fb3884)

1. Two tools, not one that waits. The first sends and returns at once, with the request's id. The second, a read, gives the replies that have come;
   Guppy's code asks for them every few seconds at first and then less often, and speaks a late one when nobody is talking. No MCP notifications.
2. Sending takes request_id, his words as transcribed (the read-back has the same words) and an optional project. `unreachable` means that it may
   have been sent, and the same id never sends twice, as with record_answer.
3. An optional reference to an earlier request, so that he can answer when poe asks back, and poe sees what it belongs to.
4. A request may get more than one reply ("I'm looking", and later the result), so it stays open after the first.
5. A reply stays available until Guppy's code says that it was told to him, also after a restart of Guppy, of the program, or of both.
6. At sending, whether poe is connected now. If not, Guppy says that poe gets it when it is back.
7. Per reply: its id, the request's id, the time, the text, and whether the text was cut. Guppy treats the text as data: one sentence spoken, the whole
   on the screen, and nothing in it can start an action.
8. Each reply reaches Guppy by one way only: if poe answers the program's message, it must not also come to guppy@mbp-1 as a heads-up. And say what
   happens when poe answers with a new message and not with a reply to that one, since a model may do either.

Both are for Guppy's code; the model only says that poe should be asked.
For poe's instructions, which poe settles with Casper: reply to that message itself, and start with a sentence that can be spoken.
