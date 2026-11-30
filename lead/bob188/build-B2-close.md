# BOB-188 build B2: close

Mario, 2026-11-30. Session BOB-188 build B2 (R4), started by poe on the review B close (m_770f6153). Need: **none**.

## Done
- **BOB-287** (review B M1) is fixed in the supervisor only, by Luigi.
  - The usage-limit `supervisor_ask` keeps in `holds_sessions` only sessions of the ask's project, at most 10.
    Context still names every parked unit.
  - The fix is `f11dbbde` (on v2 as `7a63f00`). His tests are in `usage-limit.test.ts`, describe "the Waits ask's
    sessions (BOB-188 review B M1, BOB-287)".
  - The 11-session test raced under load in my first land: the ask was built before the 11th worker parked,
    because the test's fake sleep returns at once. Luigi made it deterministic in `429f0f2` (on v2 as `3b37ecc`),
    test only, and ran the suite 5x green.
- **Toad's re-check** is `architecture/bob188/recheck-B2.md` (on v2 as `69ae2b3`). M1 is fixed and BOB-287 AC1-3 are
  met, with 0 blockers, 0 majors and no new minors. The deploy is still go, and rc.62 is go.
- **The broker is deployed** (by me, 2026-11-30 ~01:08Z, version `ff946cf0`) with migration 11.
  - I deployed from a tree whose `packages/broker` and `packages/protocol` match origin/v2 `3db8283`, the code Toad
    reviewed, except one test-ui script that isn't deployed.
  - The board reads after the migration (`board_get`), and both supervisors (mbp-1, ubu1) and poe are online.
- **BOB-275 AC2** is passed by Daisy in `design/BOB-188/bob275-ac2-check.md` (on v2 as `ba095e4`).
  - The shots are `design/BOB-188/shots-b2/*` at 390 and 1440.
  - Production is behind Cloudflare Access, so the shots are of the deployed dashboard code against a fake broker
    that serves the row exactly as `supervisor_ask` writes it (the BOB-44 pattern).
  - I looked at `needs-you-390` and `needs-you-open-1440`. The row reads "from supervisor", shows what it holds up
    and has Mark done. Its context opens.
- **Peach** checked BOB-287 AC1-3, BOB-274 AC1 and BOB-275 AC2. BOB-287, 274 and 275 are **Done**, and every task of
  build B is Done. BOB-188's own criteria are Casper's, so she left them unchecked.
- **rc.62:** the versions are in `17d2bcd`. The tag `v2.0.0-rc.62` goes on that commit as landed on v2, and poe rolls
  it to both laptops.

## Noted
- The broker tests time out at 5 s under load (BOB-288, captured by Luigi). They failed two of my lands, Daisy's and
  Luigi's, and each one cost a re-land. That item is in the backlog for Peach to order.

## Next
- poe rolls rc.62 to mbp-1 and ubu1. Once it runs there, a weekly limit lands on Waits as one keyed row.
- After that comes R4: BOB-190, then BOB-158. BOB-253 AC4 is still open (Riker's LAND-232 AC7 move).
