---
status: proposed
date: 2026-12-31
decision-makers: [Toad]
feature: BOB-456
---
# One live poe on any machine: the broker keeps which, the supervisor there runs it, and every machine takes the live one as its own

- **Status:** proposed (Toad), for BOB-456 (session `BOB-456 design 1`). It becomes accepted when Mario has ruled on the cuts in
  `architecture/bob456/design.md`, which also has the criteria and their tests, the hand work and the slices. The screen:
  `architecture/bob456/for-the-screen.md`.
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
- Each supervisor gets the record in its `register` reply and at each change, on the same socket and before any message that follows. So it is never behind a message that it judges.

### 2. poe is a lead that the supervisor starts

- On each machine: a project `portfolio` with the role `poe`, `lead: true`. That exists (Mario runs so). The lead whose name is the laptop's `orchestrator`
  gets the orchestrator's full tools, also `ORCHESTRATOR_ONLY` (`mcp.ts:267`); never on itself.
- `poe` may register only over the socket of the live machine's supervisor. Anyone else gets `forbidden` with the reason: "poe is live on ubu2 since …; flip it on the dashboard". So a start by hand is refused, by old clients too.
- Casper talks to poe over Remote Control, on every machine alike. **There is no poe in a terminal window any more.**

### 3. A flip: check, stop, start

1. **Check.** The tap goes to the new machine as a dashboard action with Casper's token, as today's do (`broker.ts`, `forwardAction`). Its supervisor verifies it (ADR 0003), checks that it can
   run poe, and keeps the verified tap. If anything fails, nothing was stopped.
2. **Stop.** The broker tells the old machine that it is over there. Its poe gets one last turn to commit and push, 2 minutes at most, and ends. The supervisor reports whether everything was pushed. If the machine can't be reached, §4.
3. **Start.** The record moves, with the messages that wait. The new supervisor brings poe's checkout up to date (only forward; anything of its own there is left and named to poe), and starts poe
   fresh, with a brief: the term, how the old one ended, how old the newest pushed state is, which machines are off and what runs only there. poe's first checkpoint is what makes it `up`.

- **A start needs his verified tap; a stop follows the broker's record.** That is the change to ADR 0003 §1. A machine that comes back after hours must stop its poe without a tap, and
  a broker that wanted to silence poe could do so already by dropping its messages.
- **5 minutes from the tap,** else `failed` with a reason. Nothing is retried or flipped back by itself.
- The broker runs it with its alarm, so the phone may be locked. A second tap for the same machine is the same flip; one for the other machine is refused until the flip has ended.

### 4. A machine that is cut off: poe loses its hands after 2 minutes

- The supervisor lets poe act only while it is the live one **and** the last ping that the broker answered was sent less than 2 minutes ago, by the wall clock, so that a Mac that wakes from sleep is
  covered at its first call. Past that it interrupts poe's turn and refuses every tool but `Read`, `Grep` and `Glob`: "cut off from BobNet since 14:02". The check sits in the hook that sees every call (`supervisor.ts:3164`), so Bash, commits and messages are all under it.
- The broker waits, before it names another, until 2 minutes 30 s after it last answered that machine or saw its socket end. So two poes never act at once, without either machine having to be told.
- Back on BobNet, the supervisor learns that poe is live elsewhere, ends its poe with no last turn, and drops what that poe hadn't taken. If poe is still live there, it goes on.
- **The price:** while BobNet itself is down, poe stands still everywhere. Workers go on.

### 5. poe's address: the name, on any laptop

- Every message to the name `poe`, at whatever laptop, goes to the live one: `poe@mbp-1`, the bare `poe` of a lead on ubu1, Guppy's setting, unchanged. During a flip they wait.
- **poe's messages are acked when a turn has taken them,** not when they are stored. What the old poe hadn't taken is still the broker's, and moves with the record. The broker moves them before it removes the old name, since a `deregister` drops them (`broker.ts`, `deregister`).
- Guppy's program takes poe's reply from the live poe, also when the request had gone to it elsewhere (`checkToolsRecipient`).
- **Casper's answers go from the broker to poe itself,** as they and the board's notices reach it today through the project's supervisor, which may be off. The text is the supervisor's, moved to `protocol`;
  that supervisor then tells only the project's own orchestrator.
- **The board's rule becomes `poe` on any laptop (`*`).** No code: §2 lets only the live one have the name.

### 6. The live poe is every machine's own orchestrator

- **One new operation between supervisors,** `{ v: 2, op: "tool", term, tool, args }`: the target runs the orchestrator's tool of that name as if its own poe had called it, and returns the text, in parts if it is long. Every tool takes `laptop`.
- **Who may:** a machine whose `supervisor.yaml` says `follow_poe: true` takes it from the supervisor that the record names, with the record's term, and from nobody else. The key is of the class `hand` (ADR 0021): no operation can set it. Each call is audited there, a refusal with its reason.
- **So takeover needs nothing.** What poe starts on a machine is that machine's own work, and its notices go to `poe`, wherever that is. It can see, answer and stop all of it, and start leads.
- **The same rights from either machine by construction:** the same function with the same limits, the class table's and Casper's rulings included.
- ADR 0007's operations stay for lands (`room`, `land`) and for an older release. Its `spawn` and its copies have no user left after this, and can go in a later release.
- On a machine that follows, the tools over http (`mcp.ts`, `serveMcp`) only read: poe acts through its own session.

### 7. When poe's own supervisor restarts

- **If the record still names this machine and the tap of this term was verified here, the supervisor starts poe again by itself,** resuming its session, after an upgrade, a crash or a reboot. That isn't a flip: the same machine, the same tap. Three times in an hour at most, then `down` with the reason.
- poe never counts as work that a restart `when_idle` waits for. A restart that poe asks for waits until poe's turn has ended, 2 minutes at most.
- `change_supervisor_config` takes `policy.yaml` too, always with Casper's ruling, since a poe under the guard can't edit it by hand as today's does.

### 8. After a reboot

- **mbp-1:** its supervisor is a LaunchAgent (`launchd.ts`), so it starts when Casper signs in there, not before. Automatic sign-in is off. Until then the answer is a flip to ubu2, and the screen says so.
- **ubu2:** a systemd user service with lingering on starts at boot with nobody signed in, unless the disk asks for a passphrase.

## Consequences

- **What a broken-into ubu2 can do.** While poe is live elsewhere: what any laptop's credential can today, and use the logins that lie on it; it can't make itself the live one. **While poe is live on it: all that poe can, on every
  machine,** and also say that Casper decided when he didn't, as poe's supervisor can today. That follows from Q-47. The way out is a flip away, which ends it on all machines at once, and then revoking its credentials (`design.md`, "If ubu2 is stolen").
- **What a broken-into broker can do grows.** It could name a live poe and speak as its supervisor to every machine that follows; today it could do so only within the `remote` entries. It is trusted with the sender of every message already (option 4).
- Casper's Access token reaches ubu2 with a tap that goes there, as it reaches ubu1 today. ADR 0003's device keys would end that. They are worth more now, and are not part of this.
- **What can still go wrong with "once":** a message that the old poe's turn had taken when its machine died isn't sent again; one whose ack got lost in that moment comes twice, with the same id.
- A command that was already running when the 2 minutes ended, in a Mac that fell asleep, can finish when it wakes. A late `git push` is refused by git, as the branch has moved on.
- What poe did on the Mac by its own shell it can't do there from ubu2. No operation gives a shell on another machine; the design proposes to leave it so.
- One migration in the `Broker` object (two tables), additive. New frames: an older broker answers `unsupported`, an older client ignores them. A machine whose supervisor is older can't have poe, and says so.
- To go back: end poe on the dashboard, take `POE` out of the setting, deploy, and start poe by hand.
