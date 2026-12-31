# 14. Flip poe between machines (BOB-456)

**State:** Ready, approved, designed. Release R13 "R4.3 Flip poe between machines": Casper approved its
scope and place on 2026-12-28 (Q-46, below) and said to continue on 2026-12-31 (Q-50). The criteria live
on the board (BOB-456). Design: ADR 0024, `architecture/bob456/design.md` and `design/BOB-456/spec.md`.
Tasks: BOB-471 to BOB-476 (slices 1 to 6, Ready), BOB-477 (dashboard, Draft until Casper's verdict on the
prototype), BOB-478 (going live), BOB-479 (rehearsal, needs ubu2).

## Casper's answers (2026-12-28, about 22:30 CST, to poe; recorded verbatim on the board by Mario)

- **Q-46, scope and place, option A:** "46 yes appeoved". This scope, in a release of its own after MCP for
  Guppy (R11).
- **Q-50, 2026-12-31, on the dashboard:** "Yes you can continue on the flip machines feature, the date is
  irrelevant, its just prioritization dont start using dates to plan work, they will most certainly change".
- **Q-47, what poe on ubu2 may do, no option taken; he rejected the question:** "47 the question makes no
  sense, its Poe his access and authorization is the same no matter what machine he runs on".
  poe's reading, passed on with it: poe's rights go with poe, not with the machine, as a standing rule.
  That only one poe is live at a time is already in Q-46's approved scope.
  **Don't ask him about rights per machine again.** Only a real security choice that the design finds
  goes to him.

**Who needs it:** Casper, on 2026-12-28 at 22:20 CST, to poe:

> "Ok so not cloud, but then I need bobnet the supervisor to be able to spin up a poe on at least mbp1
> and ubu2 once its up. Im thinking travel or a crash or restart and im out. In Jan 22-25 I am traveling
> to Ohio and I will bring my Mac with me. I need the ability to quickly flip poe over to ubu2"

**Outcome:** from his phone, Casper moves poe between mbp-1 and ubu2 within minutes, also when mbp-1 is
off. One poe is live at a time, and nothing sent to poe or waiting on Casper is lost.

## Scope

**In:** the supervisor starts poe on mbp-1 or ubu2; a flip on the dashboard; one live poe; messages,
answers and running work carry over; poe on ubu2 works on the other machines; the flip back; a rehearsal
on the real machines.

**Not in:**
- poe in the cloud (Casper's call).
- An automatic flip. Casper starts each one: a Mac that is only asleep would otherwise lose poe.
- Moving a project's team to ubu2. Helix, BobNet, Vitals and Guppy run on mbp-1, so they stand still
  while it is off, wherever poe is. Q-46 said so, and he approved it.
- Flipping by voice through Guppy, which itself runs on mbp-1.
- Setting up ubu2, which is Casper's (below).

## What is settled already, so not asked again

| Ruling | Source |
|---|---|
| Not the cloud; mbp-1 and ubu2 | Casper, 2026-12-28 (above) |
| One poe, for every machine | Casper, 2026-11-20 (poe's `portfolio.yaml`, `one_poe`) |
| poe may start any agent on ubu1, not a named list | Casper, 2026-11-20 (BOB-334) |
| poe may start a lead on another machine without Casper's hands | Casper, 2026-12-13: "You can spawn a supervisor on ubu1 without me doing it for you" (BOB-349) |
| `supervisor.yaml` is poe's, but for the keys that touch security | Casper, 2026-11-22; ADR 0021 |
| No file reads between machines: poe talks to the agents there | Casper, Q-7, 2026-11-16 |
| poe's access and authorization are the same on whatever machine it runs | Casper, Q-47, 2026-12-28 |
| This scope; one live poe | Casper, Q-46 (A), 2026-12-28 |

The earlier rulings were given for poe on mbp-1. By Q-47 they hold for poe on ubu2 as well, with the same
limits.

## What the December stand-in on ubu1 showed (13 and 14 December, poe's log)

- It worked for a day: poe ran on ubu1 from git alone, with Athletic and Dash.
- It was set up in the 15 minutes before the Mac went off, by poe on mbp-1. With mbp-1 already off,
  nobody could have done it.
- The newer remote request refused to start a lead; the older one took it (BOB-349).
- poe on ubu1 couldn't change ubu1's config, and a restart of ubu1's supervisor would have ended poe too.
- When mbp-1 came back there were two poes until Casper had one closed.
- Bob's handoff was copied into git by hand first.

## With mbp-1 off, poe must still be able to

- read where each project stood, from git and the board (closed sessions keep their handoff's text there);
- see what waits on Casper, and get his answers;
- start, follow, answer and stop work on ubu1 and ubu2;
- say which projects stand still, and start nothing for them;
- say how old its state is, if mbp-1 went down before it had saved.

## The open points, as ADR 0024 answers them

1. **Which poe is live:** the broker keeps one record (§1); a poe cut off for 2 minutes can only read, and
   the broker waits 2 minutes 30 s before it names another (§4).
2. **Security:** a machine with `follow_poe: true` takes orders only from the supervisor the record names,
   with its term (§6); a broken-into ubu2 has all poe's rights only while poe is live on it, and a flip
   away ends that (Consequences).
3. **poe's address:** every message to the name `poe`, at any machine, reaches the live one, and the board's
   rule becomes `poe` on any laptop (§5).
4. **Work the old poe started:** the live poe is every machine's own orchestrator, so no takeover is needed
   (§6); work started the old way before the first flip is let end first.
5. **Starting a lead remotely:** the same operation between supervisors starts leads (§6).
6. **Hand edits:** `follow_poe` is set only by hand (§6); Casper's list is in `design.md`, "By hand: Casper".
7. **How poe starts:** the supervisor runs it as a lead and starts it again after its own restart (§2, §7).
8. **After a reboot of mbp-1:** its supervisor starts only when Casper signs in; until then, flip to ubu2,
   and the screen says so (§8).
9. **The tap's proof on ubu2:** its supervisor verifies the tap before anything stops (§3).
10. **What poe kept only on mbp-1:** its memory moves into git and it works from git and the board (`design.md`,
    "By hand: poe"; §6 for another machine's work).

Taken in: BOB-334 and BOB-349, whole (BOB-475). BOB-354 was already built.

## What comes before what

1. ubu2 set up: logins, its BobNet credential, a supervisor that is online; it stays on and online at home
   (Casper).
2. The flip built, reviewed and live on all three machines, with Casper's hand edits on each (poe, Casper).
3. The rehearsal with Casper on the real machines, mbp-1 really off in it; what fails is fixed and run again.
