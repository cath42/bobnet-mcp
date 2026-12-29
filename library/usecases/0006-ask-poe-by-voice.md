---
status: built
actor: Casper
date: 2026-12-29
feature: BOB-365
---
# Ask poe by voice

## Goal

Casper says a question or a request that no board tool fits, and poe gets it in his words and answers him
through Guppy.

## Preconditions

- Guppy runs BobNet's tools program, which is connected as `guppy-tools@mbp-1`.
- The broker's setting `TOOLS_ASK` names poe as the one whom that name may ask (ADR 0023 §9). No rule on a
  board gives or takes this.

## Main scenario

1. Casper speaks his request to Guppy.
2. Guppy's code sends it at once with `ask_poe`, under a request id that it wrote down first, and says that it
   did. It asks him first only when it can't tell what he wants asked.
3. BobNet stores it once and delivers it to poe, marked as Casper's request by voice, through Guppy, with
   his words as transcribed and the note that nobody verified who spoke.
4. poe acts within its authority, as on his typed words, and replies to that message.
5. Guppy fetches the reply with `poe_replies`, says it to Casper, and names it as told.

## Extensions

- 2a. The same request id comes again: nothing is sent twice; other words under that id are refused.
- 2b. He corrects himself: a new request that names the first (`follows`). There is no undo, and poe may have
  acted on the first.
- 2c. The words look like a credential: refused, and nothing is stored.
- 3a. poe is offline: the request waits, for up to 30 days.
- 4a. A decision that is Casper's own: poe brings it back to him as a question (use case 0003).
- 4b. poe writes a new message instead of a reply, or adds a recipient: refused, with the reason.
- 5a. Guppy or the program restarts before he was told: the reply comes again, until it is named as told.
- 5b. The program was off for 30 days without a break: what waited for it is gone.

## Acceptance

- Given a request sent with `ask_poe`, when poe replies to it, then `poe_replies` gives that reply until
  Guppy names it as told.
- Given any other agent, when it sends a message to `guppy-tools@mbp-1`, then it is refused.
- Given the tools name, when it tries to reach anyone but poe, then it can't: the recipient is the broker's
  setting alone.
