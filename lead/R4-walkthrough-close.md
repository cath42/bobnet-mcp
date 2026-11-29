# R4 walkthrough close (Mario, 2026-11-29)

Session: bobnet design R4-walkthrough. The walkthrough itself is Peach's [product/R4-walkthrough.md](../product/R4-walkthrough.md)
(v2 0a5d605). **Casper said go (board Q-26, key a: "Also go on all the others").** R4 starts with BOB-239.

## Decided

- **R3.1 approved, R9 closed.** Casper's words are recorded as Q-24 (key a). Peach closed R9 and made BOB-239 a feature in R4.
- **Casper's answers on choices 1 to 4** are recorded word for word as Q-25:
  - **BOB-188:** resume only after a **5-hour** limit resets. **Never resume after a weekly limit.** A weekly limit is
    handled like the monthly one: it goes to Casper's Waits once, and nothing retries.
  - **BOB-190:** spread lands by load across the machines that have room, not a fixed machine per job or project.
    ubu1 and the coming ubu2 are both Linux, not Mac, so a project must say whether its land can run on Linux. Size
    grows to design, two builds and review; Toad sizes it in design. My recommendation: keep it to lands and checks
    in R4; putting agents' own work where there is room is later.
  - **BOB-158 (his question):** the op restarts the **supervisor service**, not the machine. The laptop stays on and
    logged in, and no login is needed. If the supervisor doesn't come back, the backup is put back automatically. So
    choice 3 stands as recommended: restart when idle, "now" only when poe asks for it.
  - **BOB-239 goes first.**

## Go (Q-26)

- **Go**, on this order: **BOB-239, BOB-253, BOB-188, BOB-190, BOB-158**.
  - BOB-253 (a criterion his own ruling moved can't be cleared) was added at poe's ask. I recommend it second, since
    it's small and Helix needs it before LAND-58 closes.
  - Choice 5 (add or drop): I recommend adding nothing. BOB-245 to 252 stay in the backlog.

## Asked after the go

- Casper asked whether the weekly cleanup and tuning routine was ever slotted. It is R5 "Routine upkeep": BOB-123
  (disk cleanup, Done 2026-11-22) and BOB-120 (weekly and monthly tuning, Draft, discovery first). I offered to move
  BOB-120 into R4; he hadn't answered at close.

## Next

- Peach (w_df17aa8a, running at close) writes Q-25 into BOB-188's and BOB-190's descriptions, puts BOB-253 in R4 and orders R4 as agreed.
  Then poe starts BOB-239's session (Toad writes the library).
