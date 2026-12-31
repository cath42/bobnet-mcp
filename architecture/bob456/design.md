# Flip poe: how the criteria are met, the hand work and the slices (BOB-456)

Toad. The decision and its reasons are ADR 0024; the screen is `for-the-screen.md`. This is the rest: what each criterion rests on, what I propose to cut, who does what by hand, and the build in slices.

**In three lines.** The broker keeps one record of which machine poe is live on. The supervisor there runs poe as a lead, as Mario runs. Every machine that follows takes the live poe as its own orchestrator, so poe can
do the same from either one.

**Reused:** leads, dashboard actions with Casper's verified sign-in, the request and reply path between supervisors, Remote Control, session resume, the config operation. **New:** one record with its flip, one operation (`tool`), one rule for a cut-off machine.

## The cuts

Mario ruled on 2026-12-31: all of these yes, criterion 3 read narrowly, and both additions below stay. poe needs no connector (cut 4).

| # | Cut | What it would cost | Why |
|---|---|---|---|
| 1 | **Criterion 9, "clears scratch":** poe on ubu2 clears mbp-1 and ubu1 with the `cleanup` tool, or by a worker it starts there. Not with commands of its own, as it does on the Mac today (`rm`, `du`, `kill`) | About 3 h, and a shell on every machine for whoever holds poe's | The one place where "everything it does today" can't be had without something that is worse than the gap. What `cleanup` doesn't cover can be added to its list |
| 2 | **Work that was started on ubu1 the old way before the first flip** is seen, answered and stopped by the new poe, but its end is told to mbp-1's supervisor | About 2 h, used once | Let that work end before the first flip |
| 3 | **No cancel** of a running flip | About 2 h and more states | It ends within 5 minutes, and the way back is a flip |
| 4 | **claude.ai's connectors and artifacts in poe's session.** A session that the supervisor starts gets only the servers that its role names | Not known | No criterion names them, and poe needs none |
| 5 | **Long answers in parts, and interrupting a poe that is cut off** | 40 min | A long answer comes cut, with a note: ask for less. Refusing a cut-off poe's calls is enough |

**Criterion 3, read narrowly:** a start by hand is refused *as poe*: no name on BobNet, no tools that act. Nobody can stop Casper from opening `claude` in that folder, and that is as it should be.

**Added, though no criterion asks for it:** poe comes back by itself after a restart of its own supervisor. Without it each upgrade (11 in the last week) would end poe until Casper taps. And `policy.yaml` through the config tool, as poe edits it by hand today and a supervised session may not.

## BOB-334, BOB-349, BOB-354

- **BOB-334: whole.** `follow_poe: true` stands in place of a list, so a new role needs no edit, and poe sees and stops work that another started.
- **BOB-349: whole.** A lead on another machine is `spawn_worker` with `as: "lead"` and `laptop`. poe itself is moved by the flip.
- **BOB-354: nothing left of it.** For Peach, to close it: built in rc.69 (79409f3, f60419a, 4f4a3e5), `crashNotice` in `supervisor.ts`, tested in `supervisor.test.ts`, "an unplanned restart's notice (BOB-354)". What is new: its notice reaches the live poe on any machine.

## The criteria

"Local" is one of slice 6's four tests (planned, killed, silenced, returned): this checkout's broker on this Mac (`broker/tools/local-broker.mjs`), and two real supervisor processes with folders, ports and identities of their own, behind a network that the test
can cut or silence (`client/test/local-broker.ts` has that already). The model is played by a stand-in, so it costs no tokens. "Fake" is the supervisor's `FakeNetwork`, with a clock of its own; it carries the rest.

| AC | Met by (ADR 0024) | Shown without ubu2 | Only on the real ubu2 |
|---|---|---|---|
| 1 planned flip | §3 | Broker test of each stage and its time limit; local: old ends, then new starts, never both; screenshots | The time with a real Claude start and a real push |
| 2 mbp-1 off | §3, §4 | Local: the first supervisor killed, and silenced; the wait, `not_stopped`, `state_at` | mbp-1 really off, from the phone |
| 3 the old one returns | §2, §4 | Local: it returns, no last turn; fake: a restart, a client that registers as poe, no call gets past the hook, a return in each stage | A Mac waking from sleep (mbp-1, not ubu2) |
| 4 at most one | §1 | Broker test: two taps for one machine, one for each, a stale page, a repeated id; screenshots | |
| 5 start again | §3, `to` the same machine | Fake: poe crashed; supervisor restarted | Once on each machine; ubu2 after a reboot with nobody signed in |
| 6 no silent end | §3 | Broker test of each failure code; fake: offline, a start that fails, one that never says it is up, one that comes late; phone screenshot | Not signed in to Claude there |
| 7 messages once | §5 | Broker test: before, during and after, to each old address, from a lead, a supervisor and `tools_ask` with its reply; an answer during the flip with its project's supervisor off; fake: taken, stored and not taken, waiting when the last turn begins, ack lost, there and back | One of each in the rehearsal |
| 8 running work | §6 | Fake with three supervisors: started, flipped, asked, answered, ended, stopped | A worker on ubu1 across a real flip |
| 9 all from ubu2 | §6, cut 1 | Fake: every tool of the list once with `laptop` | Each once on mbp-1 and ubu1 |
| 10 with mbp-1 off | poe's list below; the brief names what is off and what runs only there | The brief's content; a tool to a machine that is off refuses at once | poe's answers against the board |
| 11 same rights | §6 | One table of calls and refusals, run twice, with poe on the first and on the second supervisor: same results, same audit lines | |
| 12 flip back | the same path | Fake: there and back, with work and messages from both sides | In the rehearsal |
| 13 rehearsal | | Slice 6's script, run through locally first | All of it |

**What ubu2 alone can show, in short:** Linux with its own Claude, GitHub and BobNet logins; a start at boot; Remote Control from there; real times. Nothing in slices 1 to 6 waits for it.

## By hand: Casper

**ubu2** (its setup is his; this is what BobNet needs of it)

1. Ubuntu, with the disk as he decides (Q-51). poe says that it may be installed already; a disk that the laptop's chip unlocks would then mean installing again. No sleep, also with the lid closed. No automatic restart for updates.
2. One user, and `sudo loginctl enable-linger <user>`, so that its services run with nobody signed in.
3. Node, pnpm and git, as on ubu1.
4. Sign in: `claude` with his subscription, and `gh auth login` as cath42, with git's name and mail.
5. BobNet's credential for ubu2: a service token of its own in Cloudflare Access; its two values into the supervisor's environment file there (mode 0600); its id into the broker as the secret `LAPTOP_TOKENS_UBU2`. Never through a message.
6. `config.json`, `supervisor.yaml` and `policy.yaml` in BobNet's config folder there, from texts that poe prepares. `config.json` needs the `access` part, else ubu2 refuses his taps. `supervisor.yaml` needs `follow_poe: true`, `upgrade:` and the project `portfolio`. **Only together with point 7:** an older release can't have the role `poe`.
7. The first release by hand, with `install-systemd` (ADR 0008 §7). Later ones come through poe.
8. Clones of poe's repo and of BobNet's (the latter only for `upgrade.repo`).

**ubu1:** one line in `supervisor.yaml`, `follow_poe: true`.

**mbp-1:** the same line, and his word for the role `poe` in its config (poe puts it in, step 5 of "Going live"). For the first tap he ends the poe in the terminal, and taps "start poe on mbp-1". After a restart of the Mac he has to sign in before poe can run there.

The line can go in as soon as he likes: today's release ignores a key it doesn't know, and nothing follows from it before the first tap. These two edits stay his because the key hands over a machine.

**What the build needs from ubu2: nothing.** The rehearsal needs points 1 to 8.

## By hand: poe

Any time: 1, 2, 5. Once slice 3 has the brief and the config keys: 3, 4, 7. After the first tap: 6.

1. **Memory into git:** the 47 notes and their index move into the repo, and the role's `memory_dir` points there on every machine.
2. **`portfolio.yaml` names no machine as poe's own.** What runs where stays in it, since that is what poe reads with mbp-1 off.
3. **CLAUDE.md:** a start on any machine from the supervisor's brief; first a checkpoint ("live on ubu2, …"), then the messages; the last turn: commit, push, open reminders written down. A worker's id is written down right after its start.
4. **The role** `portfolio/poe` for the two configs: lead, no sandbox, auto mode, Remote Control, the tools it uses beyond the standard ones (subagents, reminders, web), and no `orchestrator` on `portfolio`. No allow rules in `policy.yaml`: none binds poe. **It goes into a config only
   once the new release runs there, and comes out before going back to an older one.** Its part of `~/.claude/settings.json` (auto mode's settings) goes to ubu2 too. For ubu2 also one worker role, so that there is something to run there.
5. **What it reads on mbp-1 and where that is now** (criterion 10's list): closed sessions' handoffs, on the board; those of work on another machine, in `worker_summary`; a worker's context size, in `list_workers` (slice 5 fills it); another machine's files, by asking a worker there. Open sessions' handoffs on mbp-1 aren't readable while it is off, and that work stands still then anyway.
6. **The board's admin rule** from `poe` on mbp-1 to `poe` on any laptop, on every project: **after** poe was started on mbp-1 by the first tap, since only then is the name guarded, and **before** the first flip to ubu2.
7. **The old guide** `SETUP-ubu2.md` is replaced by the list above; `start.sh` goes.
8. Before the first flip: old-way work on ubu1 has ended (cut 2).

## The slices

Each lands and is reviewed alone. **"Can run poe"** is what a supervisor says in its `register` (ADR §1). Only slice 5 turns it on, and only with 2, 3 and 4 in; until then the broker refuses every flip, so a release in between changes nothing.

| # | Slice | Packages | Live by | Hours |
|---|---|---|---|---|
| 1 | The record and the flip | protocol, broker | Deploy, **migration** | 1 to 1.5 |
| 2 | poe's address | protocol, broker, supervisor | Deploy, release | 1 to 1.5 |
| 3 | The supervisor runs poe | protocol, client, supervisor | Release | 1.5 to 2.5 |
| 4 | Cut off | client, supervisor | Release | 0.5 to 0.75 |
| 5 | The `tool` operation, and "can run poe" | protocol, supervisor | Release | 1 to 1.75 |
| 6 | Two real supervisors on one Mac | supervisor (tests) | | 0.5 |
| 7 | The dashboard, after Daisy's spec | broker (`public/`) | Deploy | 1 to 2 |

- **Building: 6.5 to 10.5 hours.** It rests on Luigi's own two builds of BOB-158, 2 h 08 and 1 h 19 for about 1,350 changed lines each with tests and land, and on Luigi's guess of 6,500 lines (7 to 11 h), plus 1 h for the reviews' fixes and less 1.5 h for the cuts. The split over the slices is mine.
- **Reviews and fixes: 4 to 6 hours.** Reviewing is about 2 h 45, from my review of BOB-158 (1 h 09, taken as covering both builds). The rest, for fixes and second looks, is a guess: nothing was measured.
- Neither has the waiting for run slots, or the rehearsal.
- **Order:** 1, then 2 and 3, then 4 and 5 (each needs 3), then 6. 7 needs only 1 and can run beside the rest.

**1. The record and the flip**
- The `POE` setting, both tables, the record's frame before the `ok`, "can run poe" read from `register`, the owner's `poe` field, `flip_poe`.
- The stages: check 20 s; `ending`, confirmed within 10 s, or the socket closed and 2 min 30 s from then. Confirmed, but no word of the end: on after 2 min 30 s from the start of the stage. All within 5 minutes.
- The live machine's socket end is kept with the record and cleared when it registers. `last_seen` is never used for the wait.
- One alarm: flip stages first, then set to the earliest of all times; the sweep runs only when it is due.
- *Tests:* each stage at its limit; the object restarted in each stage, with and without a socket end; the old machine back during `waiting`, and flapping; the sweep due mid-flip; two taps, a stale page, a repeated id; a flip to a machine without the flag; `forbidden` for anyone else; an old client gets the unknown frame.

**2. poe's address**
- Any laptop's `poe` to the live one, without doubles, stored for it when no `poe` is registered. The queue moves with the record, before the old name goes. Guppy's reply path.
- Answers and board notices from the broker to the live poe; the supervisor's copy marked, and poe skipped there only on the mark.
- *Tests:* criterion 7's; `poe` and `poe@mbp-1` in one `to`; no record, no flip yet: byte for byte as today; an answer with an old and a new supervisor, before and after the first tap: once each.

**3. The supervisor runs poe**
- `follow_poe`; the full tools and the board tools for that lead; `poe` registered only by a start; `forbidden` never fatal nor retried, also on a reconnect (`connection.ts:358`); the check in `launch`.
- The check, start and stop with the flip's id kept beside the verified tap; the last turn's length as a parameter (3 minutes today, `worker.ts:79`; 2 for poe), what runs being interrupted first, as `stop` does already.
- The brief; `up`, `down` and `why`; the time of poe's newest pushed state. Back after a restart, with its first message (applied or rolled back, who ended).
- Acked once taken, nothing from the start of a stop, untaken rows deleted. Left out of idle and of percentage holds.
- *Tests:* a start of the supervisor with the role in its config, in four cases: no record, poe live here, poe live elsewhere, the terminal poe holding the name; every way to a second start refused; a message that waits when the stop begins reaches the next poe, also there and back; a real limit at the tap, and during a run; its own request can't be answered by itself; `board_get` from `portfolio`; a restart to the release that already runs.
- *First, before anything rests on it:* does a supervised session get subagents and reminders when the role names them, and what does `/clear` do over Remote Control? If nothing, "start poe again here" is the way to a fresh poe.

**4. Cut off**
- The 2 minutes in the hook, on both clocks; a ping at the welcome, not 30 s later (`connection.ts:383`); a waiting call asked again; the end on `ending` or a new record; after a cut poe goes on by itself, told how long and what was refused.
- *Tests:* 1:59 and 2:01; a sleep; a clock set back; a reconnect with poe live here and elsewhere; a spawn that waits for the board across the limit; a subagent's call passes the hook too.

**5. The `tool` operation**
- `laptop` on every tool, long answers cut with a note, term and audit, leads from afar, `policy.yaml` through the config tool, a worker's context size, http only reads once there is a record.
- Each request id runs once and is dropped after 30 s; today's waits per tool; "it may have run"; a real cleanup answers "started".
- Turns on "can run poe".
- *Tests:* criteria 8, 9 and 11 with fakes; a lost reply and a repeat; http with and without a record; a wrong term, a wrong sender, no `follow_poe`.

**6. Two real supervisors:** four local tests: a planned flip, the old one killed, silenced, returned. Everything else is with fakes. And the rehearsal's script.

**7. The dashboard:** Daisy's spec on `for-the-screen.md`. *Tests:* each state drawn, phone and desktop screenshots.

The library's model and data model follow with slices 1 and 3; I write those.

## Going live, from today's poe in the terminal

| # | Step | Who | What holds after it | If it goes wrong |
|---|---|---|---|---|
| 1 | Deploy 1 and 2, with the migration | Mario | No record: nothing changes, and old supervisors ignore the frame | Deploy the version before; the empty tables harm nothing |
| 2 | One release with 2 to 5 on ubu1 and mbp-1, without the role `poe` | poe | The poe in the terminal has all its tools, and hears answers from the supervisor as today | Back to the release before |
| 3 | Deploy 7 | Mario | The screen shows "never flipped". A tap is refused: `cannot_run`, no role | As 1 |
| 4 | `follow_poe: true` on ubu1 and mbp-1, if not in yet | Casper | Still as today: no record | Take it out |
| 5 | The role `poe` into mbp-1's config, and a restart | poe, with Casper's ruling | The supervisor starts and doesn't register the name; poe in the terminal keeps it | The config change rolls back by itself. Before any older release: the role comes out first |
| 6 | Old-way work on ubu1 has ended (cut 2). Casper ends the poe in the terminal and taps "start poe on mbp-1" | Casper | The record exists; http only reads; the terminal can't be poe any more | Refused while checking: no record, so start poe in the terminal as before. Failed while starting: tap again, or "To go back" (ADR), a deploy that Mario makes: Mario's session doesn't need poe |
| 7 | The board's rule to `poe` on any laptop | poe | Only the live one has the name | Set it back |
| 8 | ubu2: its list above, with the same release and the role | Casper, poe | `can` turns true for ubu2 | Nothing else depends on it |
| 9 | The rehearsal (criterion 13) | Casper | | Flip back |

Each restart of a supervisor ends its workers, as ever. Steps 1 to 5 can be days apart, in this order.

## Security

**ubu2's disk is Casper's choice: Q-51.** It holds up only ubu2's setup. It is about what lies on that disk, the logins for Claude, GitHub and BobNet, on a machine that stays at home alone.

**Worth telling him, not asking:** FileVault is off on mbp-1, the Mac that travels. Turning it on costs this design nothing, since that Mac needs him to sign in after a restart anyway.

**If ubu2 is stolen or broken into:** flip poe to mbp-1 first, which ends its rights on every machine. Then delete ubu2's service token in Cloudflare Access and its secret in the broker, sign that device out of Claude, and revoke its GitHub login.
