# BOB-188 build B: close

Mario, 2026-11-30. Session BOB-188 build B (R4), started by poe on the build A2 close (m_cd288c06). Need: **none**.
No rc and no broker deploy in this session: the review comes next, then the deploy and the rc.

## Done
- Luigi built ADR 0019 (accepted by Casper, Q-28) to architecture/bob188/design-A.md §11 and §12, in
  `92c99fd..00e0b75`. The land was green on the first try. Handoff: `w_4eb425b6`.
  - `92c99fd` **BOB-271** protocol: `supervisor_ask` in `BoardOp` and `SUPERVISOR_OPS`. The result is `{ ref, seq, existing }`.
  - `92f4b9d` **BOB-272** broker migration 11: `questions.ask_key` and a unique index on `(project, ask_key)`;
    `library/data-model.dbml` follows.
  - `c093936` **BOB-273** store `supervisorAsk`: only a supervisor's connection may make it, and only for a project
    it serves. There is one row per (project, key). A repeat writes nothing and answers the first ref with
    `existing: true`. Export and import carry `ask_key`.
  - `3f85ad1` **BOB-274** supervisor: the ask is checked against the protocol like any other row and the returned
    ref is kept. Poe asks only when a broker from before ADR 0019 refuses the op (ADR §5).
  - `00e0b75` **BOB-275** broker tests of design §11: two laptops with the same weekly key make one row.
- I read the diff and it is sound. Two points for the review: a repeated key answers `seq: 0` (Luigi's handoff says
  "last seq"); and the poe fall-back now runs only on a refusal or a row that won't parse.
- Closing CI: this commit's land (`pnpm -r typecheck`, `pnpm -r test`).

## Board
- Peach (w_4c9bfc5f) checked 271 AC1, 272 AC1, 273 AC1 and AC2, 274 AC1 and 275 AC1, citing a commit and a test name
  for each. She moved BOB-271..275 to **In Review**. BOB-275 AC2 (Waits screenshot on phone and desktop) stays open
  until after the deploy. Nothing was captured.
- The task notes still say "Waits on Q-28". That is settled, since Casper accepted ADR 0019.

## Next
- Review B (Toad) of `75e9c73..00e0b75`. Then I deploy the broker (window from poe), take the BOB-275 AC2
  screenshots and cut the rc.
- rc.61 does not need to be live on mbp-1 for any of this.
- Still open: BOB-253 AC4 (Riker's LAND-232 AC7 move).
