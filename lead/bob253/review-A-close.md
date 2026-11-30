# BOB-253 review A: close

Mario, 2026-11-30. Need: **none**. BOB-253 is Done.

- **The fix for AC4:** a criteria move that cites Casper's ruling needs the `criteria` right on the source
  item only (Toad, consult c_7c5f1afc; `architecture/bob253/design-A.md` §1). Luigi's commit is d4231e7 on v2,
  in `store.ts` with a test. I read it, and it is sound: the ruling is checked by `cited()` before the move.
- **Broker deployed** by me as version fec4bebd, from a tree matching d4231e7.
- **Riker's retry worked:** LAND-232 AC7 moved to LAND-258 ac #1 (seq 17249). LAND-232 is Done at 7 of 7 and
  has left Waits. The evidence is in `lead/bob253/ac4-evidence.md`. Peach can't read helix's board, so I read
  it for her.
- **Peach** checked AC4 (seq 17261), and BOB-253 is Done.
- **Open:** none. No questions to Casper.
