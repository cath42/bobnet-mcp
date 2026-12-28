# BOB-365 design 1: Mario's rulings after Finn's reply (2026-12-28, m_84da19c2)

Finn agrees to the contract: the six tools, the statuses, `version` and `request_id`.

1. **Where the server runs: B**, a program that BobNet installs and Guppy starts over stdio. Why: Casper's rule of 27 December makes Guppy a plain
   MCP client of every system, with many more to come; GUP-5 comes before GUP-3 and makes a server a config entry, and BobNet should be its
   first entry, not a special case; Guppy then takes no copy of our code for each change to the tools. Finn prefers it too. The cost is a process
   and a second name.
   - One client is enough: the brain holds the only one. It hands the model the reads, and only its code calls `record_answer`.
   - From Finn, for the design: one long-lived process, its memory measured in the build; it ends when stdin closes; the second name can't be messaged
     and gets no broadcasts; notices and the dashboard still say "by voice, through Guppy".
2. **An unknown project, or one Guppy may not read:** a status of its own on every tool that takes a project, with the projects Guppy may read (key and
   name), since he says "land" and speech to text gets names wrong.
3. **An answer that doesn't count as a ruling, by the caller's choice:** `record_answer` takes an optional field that lowers this one answer to
   `record` though the right is `rule`. Never the other way. Guppy sends it for a locked phone.
   So call 2's recommendation becomes: B, `rule` where Casper grants it, and an answer from a locked phone is recorded but doesn't count.
   That replaces "given once a decision can't start on a locked phone": he uses it with the screen off and praised that today.
4. **Risks to state in the ADR and to Casper:** from Guppy 0.9 he can go on for 20 s without the wake word, so the "yes, send it" may be heard from anyone in the
   room, still matched in code to that one read-back. A phone kept unlocked by Smart Lock counts as unlocked. The desk has no lock.
5. **Undo:** Finn supports 24 hours for voice answers too. It goes to Casper with that recommendation.
