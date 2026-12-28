# What GUP-3 needs from the tools (Finn, 2026-12-28, m_6269fd43)

1. Recording is called by Guppy's code, never by the model (GUP-3, criterion 5): a tool of its own, apart from the reads, callable from plain Node code.
2. Record only what was read back: a read gives each question or action a version, the record call sends it, and is refused if the item was edited,
   answered or withdrawn since.
3. A safe retry: the record call takes an id of Guppy's; the same id again returns the first result and records nothing new.
4. Refusals that code can tell apart: changed, already answered, withdrawn, no right, not reachable.
5. "What is waiting for me?" is one call over all projects Guppy may read. The same for "what is running?".
6. Reads are for speaking: aim for under 1 s, small by default, one item in full on request. Per question: project, ref, question or action, text,
   options with key and recommended, who asked, when, what it holds up.
7. No path from the phone is needed: the phone talks only to Guppy's brain on mbp-1, and the brain is the one MCP client, as guppy@mbp-1.

"Ask poe" stays on Guppy's present connection. Finn takes approving requests by voice out of Guppy's R4 scope.
