# Flip poe: how the criteria are met, the hand work and the slices (BOB-456)

Toad. The decision and its reasons are ADR 0024; the screen is `for-the-screen.md`. This is the rest: what each criterion rests on, what I propose to cut, who does what by hand, and the build in slices.

**In three lines.** The broker keeps one record of which machine poe is live on. The supervisor there runs poe as a lead, as Mario runs. Every machine that follows takes the live poe as its own orchestrator, so poe can
do the same from either one.

**Reused:** leads, dashboard actions with Casper's verified sign-in, the request and reply path between supervisors, Remote Control, session resume, the config operation. **New:** one record with its flip, one operation (`tool`), one rule for a cut-off machine.

## The cuts

Mario ruled on 2026-12-31: 1, 2 and 3 yes, and criterion 3 read narrowly; both additions stay. Cut 4 waits for poe's word on whether it needs a connector.

| # | Cut | What it would cost | Why |
|---|---|---|---|
| 1 | **Criterion 9, "clears scratch":** poe on ubu2 clears mbp-1 and ubu1 with the `cleanup` tool, or by a worker it starts there. Not with commands of its own, as it does on the Mac today (`rm`, `du`, `kill`) | About 3 h, and a shell on every machine for whoever holds poe's | The one place where "everything it does today" can't be had without something that is worse than the gap. What `cleanup` doesn't cover can be added to its list |
| 2 | **Work that was started on ubu1 the old way before the first flip** is seen, answered and stopped by the new poe, but its end is told to mbp-1's supervisor | About 2 h, used once | Let that work end before the first flip |
| 3 | **No cancel** of a running flip | About 2 h and more states | It ends within 5 minutes, and the way back is a flip |
| 4 | **claude.ai's connectors and artifacts in poe's session.** A session that the supervisor starts gets only the servers that its role names | Not known | No criterion names them. poe says whether it needs one |

**Criterion 3, read narrowly:** a start by hand is refused *as poe*: no name on BobNet, no tools that act. Nobody can stop Casper from opening `claude` in that folder, and that is as it should be.

**Added, though no criterion asks for it:** poe comes back by itself after a restart of its own supervisor. Without it each upgrade (11 in the last week) would end poe until Casper taps. And `policy.yaml` through the config tool, as poe edits it by hand today and a supervised session may not.

## BOB-334, BOB-349, BOB-354

- **BOB-334: whole.** `follow_poe: true` stands in place of a list, so a new role needs no edit, and poe sees and stops work that another started.
- **BOB-349: whole.** A lead on another machine is `spawn_worker` with `as: "lead"` and `laptop`. poe itself is moved by the flip.
- **BOB-354: nothing left of it.** It was built in rc.69 (79409f3, f60419a, 4f4a3e5), but its item is still Draft; Peach can close it. What is new: its notice reaches the live poe on any machine.

## The criteria

"Local" is the test that slice 6 builds: this checkout's broker on this Mac (`broker/tools/local-broker.mjs`), and two real supervisor processes with folders, ports and identities of their own, behind a network that the test
can cut or silence (`client/test/local-broker.ts` has that already). The model is played by a stand-in, so it costs no tokens. "Fake" is the supervisor's `FakeNetwork`, with a clock of its own.

| AC | Met by (ADR 0024) | Shown without ubu2 | Only on the real ubu2 |
|---|---|---|---|
| 1 planned flip | §3 | Broker test of each stage and its time limit; local: old ends, then new starts, never both; screenshots | The time with a real Claude start and a real push |
| 2 mbp-1 off | §3, §4 | Local: the first supervisor killed, and silenced; the wait, `not_stopped`, `state_at` | mbp-1 really off, from the phone |
| 3 the old one returns | §2, §4 | Local: reconnect, restart, a client that registers as poe; no call gets past the hook, no last turn | A Mac waking from sleep (mbp-1, not ubu2) |
| 4 at most one | §1 | Broker test: two taps for one machine, one for each, a stale page, a repeated id; screenshots | |
| 5 start again | §3, `to` the same machine | Local: poe crashed; supervisor restarted | Once on each machine; ubu2 after a reboot with nobody signed in |
| 6 no silent end | §3 | Broker test of each failure code; local: offline, a start that fails, one that never says it is up, one that comes late; phone screenshot | Not signed in to Claude there |
| 7 messages once | §5 | Broker test: before, during and after, to each old address, from a lead, a supervisor and `tools_ask` with its reply; an answer during the flip with its project's supervisor off; local: taken, stored and not taken, ack lost | One of each in the rehearsal |
| 8 running work | §6 | Fake with three supervisors: started, flipped, asked, answered, ended, stopped | A worker on ubu1 across a real flip |
| 9 all from ubu2 | §6, cut 1 | Fake: every tool of the list once with `laptop` | Each once on mbp-1 and ubu1 |
| 10 with mbp-1 off | poe's list below; the brief names what is off and what runs only there | The brief's content; a tool to a machine that is off refuses at once | poe's answers against the board |
| 11 same rights | §6 | One table of calls and refusals, run twice, with poe on the first and on the second supervisor: same results, same audit lines | |
| 12 flip back | the same path | Local: there and back, with work and messages from both sides | In the rehearsal |
| 13 rehearsal | | Slice 6's script, run through locally first | All of it |

**What ubu2 alone can show, in short:** Linux with its own Claude, GitHub and BobNet logins; a start at boot; Remote Control from there; real times. Nothing in slices 1 to 6 waits for it.

## By hand: Casper

**ubu2** (its setup is his; this is what BobNet needs of it)

1. Ubuntu, with the disk as he decides (question below). No sleep, also with the lid closed. No automatic restart for updates.
2. One user, and `sudo loginctl enable-linger <user>`, so that its services run with nobody signed in.
3. Node, pnpm and git, as on ubu1.
4. Sign in: `claude` with his subscription, and `gh auth login` as cath42, with git's name and mail.
5. BobNet's credential for ubu2: a service token of its own in Cloudflare Access; its two values into the supervisor's environment file there (mode 0600); its id into the broker as the secret `LAPTOP_TOKENS_UBU2`. Never through a message.
6. `config.json`, `supervisor.yaml` and `policy.yaml` in BobNet's config folder there, from texts that poe prepares. `config.json` needs the `access` part, else ubu2 refuses his taps. `supervisor.yaml` needs `follow_poe: true`, `upgrade:` and the project `portfolio`.
7. The first release by hand, with `install-systemd` (ADR 0008 §7). Later ones come through poe.
8. Clones of poe's repo and of BobNet's (the latter only for `upgrade.repo`).

**ubu1:** one line in `supervisor.yaml`, `follow_poe: true`.

**mbp-1:** the same line. On the day of the first flip he ends the poe in the terminal, and taps "start poe on mbp-1". After a restart of the Mac he has to sign in before poe can run there.

The line can go in as soon as he likes: today's release ignores a key it doesn't know, and the next restart with the new release reads it. These two edits stay his because the key hands over a machine.

**The build needs nothing from ubu2.** The rehearsal needs points 1 to 8.

## By hand: poe

1. **Memory into git:** the 47 notes and their index move into the repo, and the role's `memory_dir` points there on every machine.
2. **`portfolio.yaml` names no machine as poe's own.** What runs where stays in it, since that is what poe reads with mbp-1 off.
3. **CLAUDE.md:** a start on any machine from the supervisor's brief; first a checkpoint ("live on ubu2, …"), then the messages; the last turn: commit, push, open reminders written down. A worker's id is written down right after its start.
4. **The role** `portfolio/poe` for the two configs: lead, no sandbox, auto mode, the tools it uses beyond the standard ones (subagents, reminders, web). For ubu2 also one worker role, so that there is something to run there.
5. **What it reads on mbp-1 and where that is now** (criterion 10's list): closed sessions' handoffs, on the board; those of work on another machine, in `worker_summary`; a worker's context size, in `list_workers` (slice 5 fills it); another machine's files, by asking a worker there. Open sessions' handoffs on mbp-1 aren't readable while it is off, and that work stands still then anyway.
6. **The board's admin rule** from `poe` on mbp-1 to `poe` on any laptop, on every project: **after** slice 1 is deployed and poe was started on mbp-1 by the first tap, since only then is the name guarded, and **before** the first flip to ubu2.
7. **The old guide** `SETUP-ubu2.md` is replaced by the list above; `start.sh` goes.
8. Before the first flip: old-way work on ubu1 has ended (cut 2).

## The slices

Each lands and is reviewed alone. The sizes are hours of an agent's session, estimated from BOB-158, whose two builds took about 2 h 20 and 3 h 20 and whose review with its fixes added more than half again.

| # | Slice | Packages | Live by | Hours |
|---|---|---|---|---|
| 1 | **The record and the flip:** the `POE` setting, both tables, the frames, the stages with their limits on the alarm, who may register as poe | protocol, broker | Deploy, **migration** | 2.5 |
| 2 | **poe's address:** any laptop's `poe` to the live one, the queue moves with it, Guppy's reply, Casper's answers and the board's notices straight to poe | protocol, broker, supervisor (tells poe no second time) | Deploy, release | 2 |
| 3 | **The supervisor runs poe:** `follow_poe`, the full tools for that lead, the check, start and stop, the brief, `up` and `down`, back after a restart, acks once taken, left out of idle, the time of poe's newest pushed state in its reports | protocol, client, supervisor | Release | 4 |
| 4 | **Cut off:** the 2 minutes, the hook, the interrupt, the end on return | client, supervisor | Release | 1.5 |
| 5 | **The `tool` operation:** `laptop` on every tool, answers in parts, terms and audit, leads from afar, `policy.yaml`, context size, http only reads | protocol, supervisor | Release | 3.5 |
| 6 | **Two real supervisors on one Mac:** the local tests of the table, and the rehearsal's script | supervisor (tests) | | 2 |
| 7 | **The dashboard,** after Daisy's spec | broker (`public/`) | Deploy | 3 |

- **18.5 hours of building, about 11 for reviews and fixes.** Waiting for run slots isn't in it, nor is the rehearsal.
- **Order:** 1, then 2 and 3, then 4 and 5 (each needs 3), then 6. 7 needs only 1 and can run beside the rest. The migration comes with 1 alone.
- **Going live:** deploy 1 and 2 (nothing changes before the first tap); one release with 2 to 5 on all three machines; deploy 7; the first tap, poe on mbp-1; then poe's point 6; then the rehearsal. Each supervisor's restart ends its workers, as ever.
- **To check at the start of 3, before anything rests on it:** that a session started by the supervisor gets subagents and reminders when the role names them, and what `/clear` does over Remote Control. If it does nothing, "start poe again here" is the way to a fresh poe.
- The library's model and data model follow with slices 1 and 3; I write those.

## Security: one choice is Casper's

Not about rights. It is about what lies on ubu2's disk: the logins for Claude, GitHub and BobNet, on a machine that stays at home alone. **The question, for Mario to pass on. It holds up nothing but ubu2's setup, and is moot if he has decided already:**

> **ubu2 stays at home alone with your logins on its disk. What should happen when it restarts?**
> - **A. It starts by itself, the disk isn't encrypted.** Always reachable. Whoever takes the laptop can read the logins, and you have to revoke them.
> - **B. The disk is encrypted and asks for a passphrase at each start.** A thief gets nothing. After a crash or a long power cut it stays off until somebody types it, so while you travel there may be nothing to flip to.
> - **C. The disk is encrypted and the laptop's own chip unlocks it.** It starts by itself, and the disk is useless outside that laptop. Not every laptop can do it, it has to be chosen when Ubuntu is installed, and it must be tried with one restart.
>
> **Recommended: C if the installer offers it, else B.** ubu2 has a battery, so it should restart rarely, and a stolen login is worse than a poe that has to stay on mbp-1.

For C: Canonical announced it as ready in Ubuntu 26.04, while its desktop guide still calls it beta, and some users report that their hardware is refused ([Canonical](https://ubuntu.com/blog/ubuntu-26-04-lts-security-updates), [the guide](https://ubuntu.com/desktop/docs/en/latest/explanation/hardware-backed-disk-encryption/), [a report](https://discourse.ubuntu.com/t/installation-issue-with-hardware-encryption/80905)). I read this in search results, not on the pages themselves.

**Worth telling him, not asking:** FileVault is off on mbp-1, the Mac that travels. Turning it on costs this design nothing, since that Mac needs him to sign in after a restart anyway.

**If ubu2 is stolen or broken into:** flip poe to mbp-1 first, which ends its rights on every machine. Then delete ubu2's service token in Cloudflare Access and its secret in the broker, sign that device out of Claude, and revoke its GitHub login.
