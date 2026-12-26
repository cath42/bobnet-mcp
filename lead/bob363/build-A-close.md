# BOB-363 build A: steps 1 to 3 of the restyle, live

2026-12-25. Every screen of the dashboard has the look Casper approved (Q-41). Broker dedf0658, from v2 a08aa1a.

| Step | Item | v2 | Live | Review |
|---|---|---|---|---|
| 1, the notes | BOB-401 | f875092 | 8258e195, 12:04 CST | Daisy yes (BOB-410) |
| 2, one place for each piece | BOB-402 | 1e9a7d8 | 9fdb02f9, 14:35 | Toad yes to the content policy (`font-src 'self'`) |
| 3, the look everywhere | BOB-403 | 362c60f, a08aa1a | dedf0658, 18:35 | Daisy no (four majors), then yes (BOB-411) |

Rollback: `9fdb02f9` has the old look, `0487ee65` is from before the restyle.

## What to know

- **Only the real board showed the last fault:** the new font cut "800.0M" to "300.0M" on Helix's usage chart. Fixed before the
  deploy. The check now finds words cut by a drawing's edge, and the made-up board spends as much as the real one.
- **Test changes** beyond spec 2.7 were ruled one by one, (a) to (j): w_c59c40fb.md, w_d666a51c.md, w_80263245.md. Daisy and I read
  them by themselves.
- **Toad's yes to the content policy is in no file of the repo.** Auto mode refused the commits of consulted roles three times
  today: BOB-417. The verdict is in w_ede7dfcb.md.
- **Not looked at by anyone:** a real phone, Safari, print, 200% zoom, a screen reader.
- **Left for steps 4 to 9:** each screen's own layout, about 30 older small taps, and 13 of Daisy's minors
  (design/BOB-363/review-step-3.md).
