# BOB-253 build A close (Mario, 2026-11-29)

## Built and reviewed

- **Built:** Luigi, BOB-256..261, v2 `fda765c..1b7ac43`. Peach checked all 17 task criteria with the commits as
  evidence, and all six tasks are In Review.
- **Reviewed:** Toad, [architecture/bob253/review-A.md](../../architecture/bob253/review-A.md) (landed in `8eeffcb`),
  covering conformance and rights. Mario read the store code for the rights, the rulings and drop/move. Deploy-ready:
  yes. No blockers and no majors. All five of Luigi's deviations were accepted.
- **Minors:** m1 (a ruling cited by Q-ref shows the answer as it reads now) is BOB-262. m2 (a test for a move refused
  on the target's right) and m3 (import doesn't check that move pointers point back) go with the next change to
  `criteria()`. m4 needs no action.
- **Flaky test:** `test-ui/usage.test.ts:458` timed out on Toad's land and passed on Mario's. That's BOB-263.

## Waits on Casper

**Q-27:** accept ADR 0018 (Casper's call; recommended a). It holds only the deploy and the rc. The build is reviewed
and ready to deploy.

## Next, once Q-27 is a

Broker deploy (in a window from poe), then rc.N on both laptops (poe rolls it). Tell Bob@mbp-1 it's live, so that
Riker moves LAND-232 AC7 to LAND-258 citing Casper's 19:56 words. That's BOB-253's last criterion. Then Peach accepts
BOB-253. If he answers b or c: BOB-253 goes back to design (b drops the words form).
