# 14. Flip poe between machines (BOB-456)

**State:** Draft, approved. Release R13 "R4.3 Flip poe between machines": Casper approved its scope and
place on 2026-12-28 (Q-46, below). Nothing starts before the design session is opened. The criteria live
on the board (BOB-456).

## Casper's answers (2026-12-28, about 22:30 CST, to poe; recorded verbatim on the board by Mario)

- **Q-46, scope and place, option A:** "46 yes appeoved". This scope, in a release of its own after MCP for
  Guppy (R11). If R11 isn't finished by Friday 8 January, R11 pauses and this goes first, so that the
  trip is covered.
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
| This scope; one live poe; R11 pauses on 8 January if it isn't finished | Casper, Q-46 (A), 2026-12-28 |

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

## Open points for the design (Toad; Daisy for the screen)

1. **Which poe is live, and who keeps that.** A mbp-1 that runs but is cut off from BobNet can't be told.
   What may its poe still do there?
2. **Security: how the other machines know** that it is poe, and the live one, whatever machine it runs
   on, and what a stolen or broken-into ubu2 could do. Whether poe on ubu2 has poe's rights is settled
   (Q-47): it has. The design brings Casper only a real security choice, never rights per machine.
3. **poe's address.** Leads write to `poe@mbp-1`; poe's admin rule on the board is bound to mbp-1; and
   Guppy's requests go to `poe@mbp-1` by a broker setting that changes only with a deploy (ADR 0023 §9).
4. **Work the old poe started.** ADR 0007 §8 has no takeover: a worker answers only to the supervisor that
   started it. The new poe needs it (part of BOB-334).
5. **Starting a lead remotely** in the present request form (BOB-349).
6. **Hand edits.** The rights to change config and to upgrade can be granted only by hand on each machine
   (ADR 0021). List Casper's edits early, so that they are done before the rehearsal.
7. **How poe starts.** On mbp-1 today poe is a session started by hand, not by the supervisor. What
   happens to poe when its own supervisor restarts or is upgraded?
8. **After a reboot of mbp-1,** does its supervisor start before someone signs in? (Not checked.) If not,
   the answer is a flip to ubu2, and the screen should say so.
9. **The tap's proof on ubu2:** its supervisor must accept Casper's dashboard actions (ADR 0003).
10. **What poe keeps only on mbp-1** today (handoffs, its own memory, scratch), and where each goes.

BOB-334, BOB-349 and BOB-354 (tell poe after a crash) touch this; the design says which it takes in.

## Dates

| By | What | Who |
|---|---|---|
| Fri 8 January | ubu2 set up: logins, its BobNet credential, a supervisor that is online; it stays on and online at home | Casper |
| Fri 8 January | The design starts, at the latest; better Mon 4 January | Mario |
| Thu 14 January | Built and reviewed | Mario |
| Fri 15 January | Live on all three machines, with Casper's hand edits | poe, Casper |
| Sat 16 January | First rehearsal, mbp-1 really off | Casper, poe |
| Wed 20 January | Fixes and the second rehearsal done | all |
| Fri 22 January | He travels | |

**Why 8 January.** BOB-44, the nearest in kind, took from 17 to 22 November from design to its last build,
with four rounds of fixes on its first part. So six days for design, build and review. What has cost
weeks is the live part: BOB-190's builds ended on 30 November and its real checks on 25 December, after
ubu1 was set up; BOB-158's real use came 20 days after its build. So the live part gets five days here, with
room for one failed rehearsal. A start on Monday 4 January would leave room for a second one.

**The risk, and his ruling.** R11 can't close before Guppy's side is built, since its criteria ask for
spoken checks through Guppy. If it is still open on 8 January, R11 pauses and this release goes first
(Q-46, A).
