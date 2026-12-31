---
status: accepted
date: 2026-12-31
decision-makers: [Mario, Toad]
feature: BOB-456
---
# One live poe on any machine: the broker keeps which, the supervisor there runs it, and every machine takes the live one as its own

- **Status:** accepted (Mario, 2026-12-31), for BOB-456 (session `BOB-456 design 1`), after Luigi's and poe's reviews. The criteria and their tests, the cuts, the
  hand work and the slices: `architecture/bob456/design.md`. The screen: `architecture/bob456/for-the-screen.md`.
- **Settled by Casper, not reopened:** the scope (Q-46 A); poe's rights go with poe, whatever machine it runs on (Q-47); no automatic flip, no cloud,
  no file reads between machines (Q-7).
- **Amends** ADR 0003 §1 (a stop may follow the broker), 0007 §8 (no takeover) and §3 (no remote leads), 0008 rulings 1 and 7, 0009 §4 (who tells poe),
  0021 (one more key, one more file) and 0023 §9 (the recipient's machine). Line numbers at `4a84899`, paths under `packages/`.

## Context

Casper wants to move poe between mbp-1 and ubu2 from his phone, also with mbp-1 off. What stands in the way:

- **poe is a session started by hand.** Its start shows a dialog that a person must accept, and its supervisor entry was added by hand
  (`poe-facts-for-456.md`). No program can start or stop it.
- **poe's place is written into many things.** Messages go to `poe@mbp-1`; a bare `poe` means the sender's own laptop (`protocol/src/address.ts`); the
  board's admin rule names the laptop (`broker/src/board/rules.ts:51`); Guppy's setting names it (`broker/wrangler.jsonc`).
- **Rights hang on an address.** Another supervisor's entry in `remote` grants by project and role (`supervisor.ts:2440`), a worker answers only to
  the address that started it (`:2442`), and a lead can't be started from afar (`protocol/src/remote.ts`, `spawn`). So a poe elsewhere can do less, and nothing with earlier work.
- **A message is acked when the supervisor has stored it,** before a turn takes it (`supervisor.ts:1582`). If the machine dies then, it is lost to a poe elsewhere.
- **A cut-off machine can't be told anything.**
- **The device keys of ADR 0003 §2 were never built.** A dashboard action is proved by Casper's Access token, which the supervisor verifies (`owner.ts`).

## Options

1. **poe keeps its terminal session; a flip only moves the address.** Nothing can start it on ubu2 or stop it on mbp-1. Rejected.
2. **The machines agree among themselves who is live.** Two machines can't outvote each other, and the case that matters is the one where one is off. Rejected.
3. **Extend ADR 0007's remote operations** until a remote poe has everything: `"*"`, leads, foreign workers, slots, holds, and copies that move with a flip. Every
   tool twice, and a second rule set to keep equal to the first. Rejected for option 5.
4. **Casper's phone signs which poe is live, and every machine checks the signature.** Then a broker that was taken over couldn't name a live poe. But it could still forge
   any message between supervisors, whose sender it stamps, and it serves the page that would sign. It costs device keys and an enrolment per phone and machine, for little
   as long as messages aren't signed too. Not now.
5. **The broker keeps who is live; the supervisor runs poe as a lead; the live poe is every machine's own orchestrator.** Chosen.

## Decision

### 1. The broker keeps which poe is live

- One row in the `Broker` object: the machine, a **term** that goes up with each flip, since when. One object handles every frame in turn, so there are never two. A second table keeps the flips.
- A setting, `POE = { name: "poe", laptops: ["mbp-1", "ubu2"] }`, says whose record it is and which machines may ever have it. Before the first flip there is no record, and all is as today.
- Each supervisor gets the record as a frame of its own, before the `ok` of its `register` and at each change, and handles it in the same place as messages. So it is never behind a message that it judges. (In the `ok` itself it
  could be: a message in the same packet is handled first, `client/src/connection.ts:286`.)
- **A supervisor says in its `register` that it can run poe only when all of this ADR is in it** (slices 2 to 5). The broker refuses a flip to one that doesn't say so, so a half-built release does no harm.

### 2. poe is a lead that the supervisor starts

- On each machine: a project `portfolio` with the role `poe`, `lead: true`. That exists (Mario runs so). The lead whose name is the laptop's `orchestrator`
  gets the orchestrator's full tools, also `ORCHESTRATOR_ONLY` (`mcp.ts:267`); never on itself. It gets the board tools too, for every project and with none as default, though `portfolio` isn't on the board service (`supervisor.ts:3051` gives them only there today).
- Once there is a record, `poe` may register only over the socket of the live machine's supervisor. Anyone else gets `forbidden` with the reason: "poe is live on ubu2 since …; flip it on the dashboard". So a start by hand is refused, by old clients too.
- **The supervisor registers `poe` only as part of starting it, and forgets the name when it ends.** A `forbidden` for that name is never fatal and never tried again. Otherwise a supervisor with the role in its config couldn't start while
  poe is live elsewhere (`:912`, `:4755`), and all teams there would be down.
- **One check in `launch` (`:2996`): poe starts only by a flip or by §7.** So an answer to an old request, a reset, a wake after a limit or a lead's spawn can't start a second one.
- **No policy rule binds poe but the built-in guards** (`policy.ts:360`; it holds for a lead in `portfolio`, as that project names no orchestrator of its own, `config.ts:544`). So it pushes as today, with auto mode's own check. What needs a person
  goes to Casper's dashboard and waits there without a time limit (`router.ts:99`); poe is refused when it answers a request of its own.
- **A hold at a percentage (`usage_hold_at`) doesn't count for poe,** as it doesn't today: poe is the one who clears it. Casper's tap starts poe during a real limit too; if the limit still holds, the start fails with that as its reason. `live.why` names a limit that stops a running poe.
- Casper talks to poe over Remote Control, on every machine alike. **There is no poe in a terminal window any more.**

### 3. A flip: check, stop, start

1. **Check.** The tap goes to the new machine as a dashboard action with Casper's token, as today's do (`broker.ts`, `forwardAction`). Its supervisor verifies it (ADR 0003), checks that it can
   run poe, and keeps the verified tap. If anything fails, nothing was stopped.
2. **Stop.** The record says `ending` from here on, and a supervisor that reads that ends poe whatever its pings say, also one that comes back in the middle. It confirms within 10 s and then guarantees the end 2 min 10 s later, by the wall clock. In that time what poe runs is
   interrupted, and it gets one last turn to commit and push, 2 minutes at most. The supervisor reports whether everything was pushed. Without the confirmation the broker closes that machine's socket and waits as in §4, once. So this stage ends 3 minutes after the tap at the latest.
3. **Start.** The record moves, with the messages that wait. The new supervisor brings poe's checkout up to date (only forward; anything of its own there is left and named to poe), and starts poe
   fresh, with a brief: the term, how the old one ended, how old the newest pushed state is, which machines are off and what runs only there. poe's first checkpoint is what makes it `up`.

- **A start needs his verified tap; a stop follows the broker's record.** That is the change to ADR 0003 §1. A machine that comes back after hours must stop its poe without a tap, and
  a broker that wanted to silence poe could do so already by dropping its messages.
- **5 minutes from the tap,** so at least 2 for the start, else `failed` with a reason. Nothing is retried or flipped back by itself.
- The broker runs it with its alarm, so the phone may be locked. A second tap for the same machine is the same flip; one for the other machine is refused until the flip has ended.

### 4. A machine that is cut off: poe loses its hands after 2 minutes

- The supervisor lets poe act only while it is the live one **and** the last ping that the broker answered was sent less than 2 minutes ago. It counts the larger of wall-clock and monotonic time, and a clock that was set back as cut off, so a Mac that wakes from sleep is
  covered at its first call. Past that it refuses every tool but `Read`, `Grep` and `Glob`: "cut off from BobNet since 14:02". The check sits in the hook that sees every call (`supervisor.ts:3164`), so Bash, commits and messages are all under it. A call that waits
  inside the supervisor (a spawn, up to 60 s for the board) is asked again before it acts.
- **The broker waits 2 minutes 30 s before it names another:** from when it closed the machine's socket itself (§3), or, if there was no socket, from the end that it recorded with the live machine's row. With no recorded end it counts from now, and never from
  `last_seen`, which can be hours old. So a restart of the broker can't shorten the wait, and two poes never start a call at the same time.
- Back on BobNet, the supervisor learns that poe is `ending` or live elsewhere, ends its poe with no last turn, and deletes what that poe hadn't taken. If poe is still live there, it goes on by itself, and is told how long it was cut off and which calls were refused.
- **The price:** while BobNet itself is down, poe stands still everywhere. Workers go on.

### 5. poe's address: the name, on any laptop

- Every message to the name `poe`, at whatever laptop, goes to the live one, once if two of its addresses are named: `poe@mbp-1`, the bare `poe` of a lead on ubu1, Guppy's setting, unchanged. During a flip, or while poe isn't registered, they wait for the live address; a send never fails for that.
- **poe's messages are acked when a turn has taken them,** not when they are stored. What the old poe hadn't taken is still the broker's, and moves with the record. The broker moves them before it removes the old name, since a `deregister` drops them (`broker.ts`, `deregister`).
  From the start of a stop nothing more is acked, and when poe ends the supervisor deletes its untaken rows, so that they can come back there after a later flip (`store.ts`, `addInbox`, refuses an id that it has).
- Guppy's program takes poe's reply from the live poe, also when the request had gone to it elsewhere (`checkToolsRecipient`).
- **Casper's answers go from the broker to poe itself,** as they and the board's notices reach it today through the project's supervisor, which may be off. The text is the supervisor's, moved to `protocol`.
  The broker marks the supervisor's copy when it has told poe, and the supervisor skips poe only on that mark. So poe hears it once, whatever the order of deploy, release and first tap.
- **The board's rule becomes `poe` on any laptop (`*`).** No code: §2 lets only the live one have the name.

### 6. The live poe is every machine's own orchestrator

- **One new operation between supervisors,** `{ v: 2, op: "tool", term, tool, args }`: the target runs the orchestrator's tool of that name as if its own poe had called it, and returns the text, cut with a note if it is long. Every tool takes `laptop`.
- **A call without a reply:** the target runs each request id once, and drops one that is older than 30 s. The caller waits as long as each tool does today, then says "it may have run: look with list_workers before you repeat it". A real cleanup answers "started", and its end comes as a notice.
- **Who may:** a machine whose `supervisor.yaml` says `follow_poe: true` takes it from the supervisor that the record names, with the record's term, and from nobody else. The key is of the class `hand` (ADR 0021): no operation can set it. Each call is audited there, a refusal with its reason.
- **So takeover needs nothing.** What poe starts on a machine is that machine's own work, and its notices go to `poe`, wherever that is. It can see, answer and stop all of it, and start leads.
- **The same rights from either machine by construction:** the same function with the same limits, the class table's and Casper's rulings included.
- ADR 0007's operations stay for lands (`room`, `land`) and for an older release. Its `spawn` and its copies have no user left after this, and can go in a later release.
- On a machine that follows, the tools over http (`mcp.ts`, `serveMcp`) only read **once there is a record**: poe then acts through its own session. Before the first flip they work as today, since the poe in the terminal has nothing else.

### 7. When poe's own supervisor restarts

- **If the record still names this machine and the tap of this term was verified here, the supervisor starts poe again by itself,** resuming its session, after an upgrade, a crash or a reboot. That isn't a flip: the same machine, the same tap. Three times in an hour at most, then `down` with the reason.
  Its first message says why the supervisor restarted, whether a change was applied or rolled back, and which workers ended.
- poe never counts as work that a restart `when_idle` waits for. A restart that poe asks for waits until poe's turn has ended, 2 minutes at most.
- `change_supervisor_config` takes `policy.yaml` too, always with Casper's ruling, since a poe under the guard can't edit it by hand as today's does.
- **A restart without a change** is `upgrade_supervisor` to the release that already runs (`upgrade.ts:319` leaves `previous` alone then). **The log** poe reads as a file on its own machine: it is outside the guarded folders. For another machine there is `audit_log`; the log itself isn't offered there.

### 8. After a reboot

- **mbp-1:** its supervisor is a LaunchAgent (`launchd.ts`), so it starts when Casper signs in there, not before. Automatic sign-in is off. Until then the answer is a flip to ubu2, and the screen says so.
- **ubu2:** a systemd user service with lingering on starts at boot with nobody signed in, unless the disk asks for a passphrase.

## Consequences

- **What a broken-into ubu2 can do.** While poe is live elsewhere: what any laptop's credential can today, and use the logins that lie on it; it can't make itself the live one. **While poe is live on it: all that poe can, on every
  machine,** and also say that Casper decided when he didn't, as poe's supervisor can today. That follows from Q-47. The way out is a flip away, which ends it on all machines at once, and then revoking its credentials (`design.md`, "If ubu2 is stolen").
- **What a broken-into broker can do grows.** It could name a live poe and speak as its supervisor to every machine that follows; today it could do so only within the `remote` entries. It is trusted with the sender of every message already (option 4).
- Casper's Access token reaches ubu2 with a tap that goes there, as it reaches ubu1 today. ADR 0003's device keys would end that. They are worth more now, and are not part of this.
- **What can still go wrong with "once":** a message that the old poe's turn had taken when its machine died isn't sent again; one that the last turn read, or whose ack got lost in that moment, comes twice, with the same id.
- **Quiet broadcasts that poe hasn't been shown yet are lost at a flip:** they are acked at once and kept in memory (`supervisor.ts:1575`), as for every lead.
- A command that already ran when the 2 minutes ended isn't interrupted and can finish, also after the new poe has started. Nothing new starts. A late `git push` is refused by git once the branch has moved on.
- What poe did on the Mac by its own shell it can't do there from ubu2. No operation gives a shell on another machine; the design proposes to leave it so.
- One migration in the `Broker` object (two tables), additive. New frames: an older broker answers `unsupported`, an older client ignores them. A machine whose supervisor is older can't have poe, and says so.
- To go back: end poe on the dashboard, take `POE` out of the setting, deploy, and start poe by hand. **To go back to an older supervisor release, the role `poe` comes out of that machine's config first:** an older one registers every role at start.
