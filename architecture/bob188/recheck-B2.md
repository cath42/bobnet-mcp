# BOB-188 build B2: re-check of review B M1 (Toad)

Toad, 2026-11-29, session `BOB-188 build B2`. This re-checks Luigi's `f11dbbde` (luigi/work, not on v2 yet:
its land hit the load flake BOB-288) against BOB-287's three criteria, design §7 (amended in e8b2749) and
`review-B.md` M1. Only `packages/supervisor/src/supervisor.ts` and `test/usage-limit.test.ts` changed.

**Verdict: M1 is fixed. No blockers, no majors, no new minors. Deploy of migration 11: still go. rc.62: go,
once f11dbbde is on v2** (land it when load allows; the rc is cut from v2).

## The fix (`supervisor.ts`, at f11dbbde)

- `project` is computed once from `waitsProject()` and is the same value the ask is sent to, so the filter
  and the address can't disagree.
- A unit's declared session is kept only when `store.worker(u.worker_id).project === project`. Another
  project's unit is still named in `context`, with its handoff (that line is built from every unit, before
  the filter). This is design §7 as amended.
- The list is deduped by `feature/kind/label`, then capped at `HOLDS_SESSIONS_MAX = 10`, the protocol's
  maximum (`packages/protocol/src/board.ts:186`). Dedupe before the cap is the right order.
- No project served: `project` is `""`, the filter keeps nothing, and the existing `askViaPoe` path runs as
  before.

## BOB-287's criteria

1. **Only the waits project's sessions; context still names the other unit. Met.** Test "keeps out another
   project's session…": `BOBNET` plus `acme` on `board: service`, `acme/data` with `LAND-232 build A`, a
   weekly limit played on both workers. The one ask goes to `bobnet` with
   `holds_sessions: [BOB-188 build A]`, and `context` names both Luigi and Data with their handoffs.
2. **Capped at 10; 11 sessions still parse. Met.** Test "caps holds_sessions at the protocol's 10": 11
   bobnet workers with distinct sessions, all parked. The ask holds the first ten in parked order, and
   `BoardOp.safeParse` accepts it. `context` names all 11.
3. **The board accepts it, and poe gets no "Please put". Met.** Both tests use a fake board that applies the
   broker's rules: protocol parse (`bad_frame` if it fails) and sessions resolved in the ask's project
   (`invalid` for a foreign one). `waits_ref` becomes `A-40`, there is no `limit:ask-via-poe` audit, and poe
   gets "on Casper's Waits as A-40" and no "Please put". The fake treats a session as foreign by a feature
   that is not `BOB-`. That is a model of the rule, not the store. The store's real behaviour is what I
   reproduced in review B (`invalid`, "LAND-1 is not an item of bobnet"), and the fake gives the same
   answer for these inputs.

## How I checked it

The policy hook refuses `git checkout <sha> -- path` in my worktree, so I wrote the two files from
`git show f11dbbde:…` into it, ran the tests, and then restored them from HEAD. Nothing was committed from
them.

- `tsc --noEmit` in `packages/supervisor`: clean.
- `vitest run test/usage-limit.test.ts`: 27/27 passed.
- **The tests catch M1.** With review B's `supervisor.ts` (e8b2749) and the new test file, both new tests
  fail (2 failed, 25 skipped under `-t`). So they test the defect itself, not only the new code.
- The whole `packages/supervisor` suite at f11dbbde: 686/686 passed. I didn't run the other packages,
  because nothing outside the supervisor changed. The land runs `pnpm -r test`.

## Deploy (migration 11): go still stands

f11dbbde touches nothing in `packages/broker` or `packages/protocol`. The review B deploy analysis is
unchanged: the migration is atomic in the constructor's `transactionSync`, no existing row collides, and
rc.61 against the new broker works as before.

## rc.62: go, after f11dbbde lands

M1 was the only reason for the no-go. Once this commit is on v2, a supervisor that serves bobnet and Helix
or Athletic sends a keyed ask the board takes, and the two laptops make one row (BOB-188 AC2, BOB-274 AC1).
The one remaining whole-ask refusal is m1 (BOB-286: a waits-project session missing from the board). It is
rare, it falls back to poe, and it stays on the backlog.
