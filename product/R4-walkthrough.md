# R4 "Runs without you": walkthrough for Casper

Peach, 2026-11-28. You approved R3.1 (Q-24) and asked for a walk through R4 before it starts.
**Nothing in R4 has started.** It starts when you say go. One feature at a time.

## The aim

BobNet should keep working while you sleep, and stop failing for silly reasons.

- Work **picks up again by itself** after a usage limit (the 1am stall you noticed).
- A land **fails only when the code is wrong**, not because the laptop was busy.
- poe can **change another laptop's settings** without your hands.
- BobNet's **own library** shows up in its own dashboard.

## My recommended order

1. **BOB-188** Resume after a usage limit
2. **BOB-190** Lands fail only for real
3. **BOB-158** poe edits a laptop's config
4. **BOB-239** BobNet's own library

Why this order: 188 is the thing you asked for in your own words, and it has the biggest payoff. 190
comes second because every later session lands code, so flakes cost us every time. 158 is small and
unblocks one waiting job (BOB-127). 239 is a docs job with no risk, so it goes last, or earlier if you
want to see the library sooner (see choice 4).

---

## 1. BOB-188: resume work after a usage limit

**What.** When an agent hits the 5-hour or weekly limit, the supervisor notes when it resets. It holds
new work until then. After the reset it wakes each agent that was stopped with "continue from where you
stopped", and starts again any worker that ended, from its handoff. It tells poe "paused until 8:30"
and "resumed". The supervisor does this itself, so it costs no tokens while waiting.

**Why.** Your words: "at 1am we hit the 5-hour limit and then it just sits there until morning." The
logs show 46 such hits, one at 00:13 on 2026-11-21. Today everything waits for a person.

**Size.** Design (Toad), build A (Luigi, supervisor), review. About 3 sessions. Medium. The design
session is the big one, because "resume" has edge cases.

**Risks.**
- Waking an agent into half-done work. It must only continue, never redo or double-land.
- A monthly spend limit is different: it is not a reset. It goes to your Waits once and nothing
  retries. Getting this wrong would burn money or loop.
- Several agents resuming at once could hit the limit again straight away.

**Depends on.** Nothing. It touches the supervisor only.

## 2. BOB-190: lands fail only for real

**What.** A project's land check can run on another laptop (ubu1 has the room) instead of the busy
Mac. Plus six small fixes to tests that fail only under load (BOB-165, 112, 124, 88, 114, 160).

**Why.** In R3.1 three lands failed on a supervisor test timing out under load. I fixed it each time
by giving tests more time (30 s). Before that, Helix's browser tests failed two rounds on an unchanged
main (LAND-110), and BobNet's own D9 failed 4 lands. Each flake costs a session's time and tokens.

**Size.** Two parts. The six test fixes are about 1 build session. The remote land needs design
(Toad), build A (Luigi), review. About 3 to 4 sessions in all. Medium.

**Risks.**
- Running a check on ubu1 means ubu1 needs the same code and tools, and a land that waits on a
  second laptop can fail when ubu1 is off or slow.
- Helix's land runs there under its own network rules (git is blocked on ubu1 for helix).
- Moving a land to ubu1 can hide a real difference between the two machines.

**Depends on.** Nothing, but it is easier to build once 188 is out, because 188's own sessions will
land often.

## 3. BOB-158: poe changes a laptop's config remotely

**What.** One supervisor operation, for poe only: back up `supervisor.yaml` on a laptop, apply a patch
or a whole new file, run the same check the supervisor runs at start, put the old file back if
anything fails, then restart when idle (or now). Workers stay blocked from the file as today.
First real use: setting Helix's rebase line on ubu1 (BOB-127). The small task BOB-77 (allow "*" in
remote spawn) rides along.

**Why.** You said "the supervisor.yaml is yours buddy". But a worker on ubu1 is rightly stopped from
touching `~/.config/bobnet`, so poe has no allowed route to it there. Today it takes your hands.

**Size.** Design (Toad), build A (Luigi: protocol and supervisor), review. About 3 sessions.
Small to medium.

**Risks.**
- A bad config can lock out a laptop. The backup, the check and the roll-back are the whole point.
- It widens what poe can do. The guard against workers must stay real, and we test that.
- It needs a release and a restart on every laptop to be reachable.

**Depends on.** Uses the remote-ops path built in BOB-44, already done.

## 4. BOB-239: BobNet's own library

**What.** Write BobNet's architecture, data model, decisions and use cases in the new library format
(ADR 0017), so the Library tab on BobNet's own page shows BobNet, not "not written yet". Toad owns it.

**Why.** R3.1 built the library view, but no real project has one. Right now you only see a sample.
This is also the first real test of the standard, so it may turn up gaps in it.

**Size.** One session (Toad), plus my check. Small. No code unless the standard needs a fix.

**Risks.** Low. It may show that the standard needs changes, which would be a separate item.

**Depends on.** BOB-212, which is Done. Helix's and Vitals' libraries (BOB-237, 238) stay outside R4.

---

## Choices for you

**1. Where does the remote land run (BOB-190)?**
- a. Always on ubu1 for projects that ask for it, with a fall-back to the Mac if ubu1 is down.
- b. Only on ubu1, no fall-back (a land waits or fails if ubu1 is down).
- c. Skip it: fix the six flaky tests and stop there.

Recommend **a**. It removes the load problem without making ubu1 a single point of failure. Choose c
if you would rather not rely on a second laptop. The flakes would then be fixed one by one.

**2. How does BOB-188 decide it is safe to resume?**
- a. Resume everything that was interrupted, after the reset, with a few seconds between each.
- b. Resume leads only, and tell poe about stopped workers so poe decides.
- c. Resume only what you marked as "continue overnight".

Recommend **a**, with a safeguard: an agent resumes at most twice for one limit, then goes to your
Waits. It matches what you asked for ("continue once the limit is reset"). I would add c only if you
have work you do not want to run unattended.

**3. Does BOB-158 restart a laptop without asking?**
- a. Yes, when idle (waits for running work to end). "Now" only when poe asks for it by name.
- b. Always ask you before any restart.

Recommend **a**. It is the same rule as upgrading the supervisor today, and a restart only comes
after the check passed and a backup exists.

**4. Where does BOB-239 go in the order?**
- a. Last (my order).
- b. First, so you see a real library early and the standard is tested before more work lands on it.

Recommend **a**, because 188 and 190 matter more to you and 239 is small whenever it lands. Pick b if
you want something to look at soon.

**5. Add or drop anything?** I would add nothing. Not in R4: the eight small leftovers from R3.1
(BOB-245 to 252) and Helix's and Vitals' libraries (BOB-237, 238). They stay in the backlog until you
say. If you want the leftovers cleared, I can put them in a short "R4.1".

---

*Reasons and sizes are my estimates. Toad's design sessions will firm them up before any build starts.*
