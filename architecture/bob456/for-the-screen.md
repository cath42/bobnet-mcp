# Flip poe: what the screen has to show (for Daisy, BOB-456)

Toad. The states are firm, the wording is yours. Why it is so: ADR 0024. "Machine" here is what the code calls a laptop.

## The idea in five lines

- BobNet's broker keeps one record: **which machine poe is live on**. Never two. It is there also when every machine is off.
- Casper picks a machine and confirms. It is one action for everything: flip, flip back, start poe again after a crash.
- The new machine is **checked first**. If it can't take poe, nothing is stopped and poe stays where it is.
- Then the old poe saves and stops; if its machine can't be reached, BobNet waits until that poe has lost its hands (at most 2 min 30 s).
- Then the new poe starts, and says itself that it is live. The whole takes 5 minutes at most; after that it has failed, with a reason.

## Where poe is (`live`): one of these, always

| `live.is` | Means | What he can do |
|---|---|---|
| (`live` is null) | Never flipped yet: poe is still the session that he started by hand | Start poe on a machine |
| `up` | Running, its machine connected. `why` is null, or names a usage limit that it waits for | Flip, or start again on the same machine (it saves first) |
| `starting` | A flip is starting it | Wait |
| `returning` | Its supervisor restarted (an upgrade, a reboot) and is bringing the same poe back by itself | Wait, or flip |
| `down` | Its machine is connected, poe isn't running. `why`: it crashed, was stopped on the dashboard, or didn't start | Start again there, or flip |
| `unreachable` | Its machine isn't connected, since `since_contact`: off, asleep or cut off. That poe can do nothing after 2 minutes | Flip. Or wait: when the machine is back, so is poe |

## The flip that runs, or the last one (`flip`)

| `flip.stage` | What happens | Longest | Extra fields |
|---|---|---|---|
| `checking` | The new machine checks his sign-in and whether it can run poe. The old poe works on | 20 s | |
| `saving` | The old poe commits, pushes and stops. Messages to poe wait from here on | 2 min 30 s | |
| `waiting` | Instead of `saving`, or 10 s after it began: the old machine can't be reached or doesn't answer. BobNet waits until its poe can do nothing any more. It stays `waiting` if that machine comes back meanwhile | 2 min 30 s; less, down to 0, only if BobNet saw it leave. Count to `waits_until` | `waits_until` |
| `starting` | The new poe starts and reads its state | to `ends_by` | `old`, `state_at` when known |
| `done` | poe said that it is live | | `line`, its own words |
| `failed` | See below | | `code`, `reason`, `poe_left` |

`old` says how the old poe ended: `saved` (all pushed), `not_saved` (stopped, but something wasn't pushed; `old_note` says what), `not_stopped`
(its machine couldn't be reached), `was_down` (none was running). `state_at` is the time of the newest state that the new poe read from git. With `not_stopped`
**both must be visible**: "The poe on mbp-1 couldn't be stopped" and "It starts from the state of 14:02, 3 hours ago" (criterion 2). `state_at` null: not read.

## Failures

`reason` is a finished sentence from BobNet; show it as it is. `poe_left` says what is left: **`true`: nothing was stopped**, the old poe goes on. **`false`: no
poe is up.** That second one is the loud one (criterion 6).

| `code` | `poe_left` | For example |
|---|---|---|
| `offline` | true | ubu2's supervisor isn't connected, last seen 09:12 |
| `no_answer` | true | ubu2 didn't answer in 20 s |
| `not_verified` | true | Your sign-in couldn't be verified on ubu2: reload the page |
| `cannot_run` | true | ubu2 has no poe role; its folder is missing; its BobNet release is too old; its supervisor is restarting |
| `by_hand` | true | A poe that was started by hand still runs on mbp-1: end it there first (only before the first flip) |
| `start_failed` | false | poe ended while starting: not signed in to Claude on ubu2; a usage limit holds until 15:00 |
| `not_up` | false | poe didn't say that it is live within 5 minutes; ubu2 went offline while poe was starting. It may still come; if it does, the flip becomes `done` |

With `poe_left` true because the old machine was off all along, `live.is` still says `unreachable`: then nothing was stopped, but no poe is up either. **So take the
loudness from `live.is`, not from `poe_left` alone.**

After every failure: try again, or pick the other machine. BobNet does neither by itself.

## Reads

The owner's `dashboard` reply gets a field `poe`, and a frame `{ t: "poe", poe }` comes at each change. The same shape both times. Absent: the broker is older.

```ts
poe: {
  now: string                        // the broker's clock; count from this one, not the phone's
  term: number                       // goes up with each flip; send it back with the tap
  live: null | { laptop, is, since, since_contact: string | null, why: string | null, state_at: string | null, remote_url: string | null }
  flip: null | { id, from: string | null, to, stage, asked_at, stage_at, ends_by, waits_until: string | null, old: … | null, old_note: string | null,
                 state_at: string | null, line: string | null, code: … | null, reason: string | null, poe_left: boolean | null }
  machines: Array<{ laptop, online: boolean, last_seen: string | null, can: boolean, why: string | null, projects: string[] }>
}
```

- `live` stays as it was through `checking`, `saving` and `waiting`, and moves to the new machine at `starting`. So before that, it tells whether there is an old poe to stop.
- `live.is` is `starting` only while a flip runs. After `start_failed` and `not_up` it is `down`, or `unreachable` if that machine is offline; back after a restart is `returning`.
- `live.why` is a finished sentence, as `flip.reason` is.
- `live.state_at` is the time of poe's newest pushed state, as its supervisor last reported it. It stays while the machine is `unreachable`, for the confirmation; null if never reported. `flip.state_at` is what the new poe really read, and may be a little newer.
- `machines` are the ones that may ever have poe: mbp-1 and ubu2. ubu1 isn't in it. `can` says whether poe is set up there, as last known, and `online`
  whether it is connected: they are apart, and either one false means no tap. `why` is a finished sentence for what stands in the way, setup first; null when nothing does.
- `machines[].projects` are the board projects that run there. While that machine is off they stand still, wherever poe is. Worth a line in the confirmation.
- `remote_url` opens poe's session in the Claude app. A new poe is a new session, so the old link is dead after a flip.
- mbp-1 offline: it may be asleep or off. **After a restart it is back only once somebody signs in on it** (its supervisor starts at sign-in). The broker puts that sentence into `machines[].why` of a Mac that is offline, by the
  platform its supervisor reported, so the page needs no machine's name.

## Write

One, owner only: `{ t: "flip_poe", id, to, term }`. `id` is a UUID made at the confirmation; `term` is the one on the screen. The reply is the `poe` above.

- Sent twice with the same `id`, or tapped twice for the same machine: the same flip, no second one.
- Refused as `conflict`, with a sentence: another flip is running to the other machine, or the page is older than the last flip (`term` differs). Show the new state.
- No cancel. A flip takes 5 minutes at most, and the way back is another flip.
- `to` may be the machine that poe is live on: that is "start poe again here". If it is up, it saves and stops first.

A flip runs in the broker, not on the page: he may lock the phone after the tap, and every device sees the same.
