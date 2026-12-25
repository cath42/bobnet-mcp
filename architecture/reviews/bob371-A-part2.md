# BOB-371 part 2: live readings and the agents' tools

Toad, 2026-12-25. 5d1fbf3 (BOB-368) and ea43c04 (BOB-369), against ADR 0022 §2, §3 and §7. Part 1 is
`bob371-A-part1.md`. Line numbers are at ea43c04.

| Asked | Verdict |
|---|---|
| Broker deploy at ea43c04 | **Yes** |
| Supervisor release 2.0.0-rc.72, ubu1 first, mbp-1 later | **Yes, after that deploy** |

No blocker, no major, three minors. None holds either step.

## Findings

**m1 (minor): the change to `idle` has no test of what it is for.** `supervisor/src/worker.ts:447`. The new test
(`supervisor/test/lead.test.ts:199`) reads `idle` in the snapshot. Nothing tests that a stop and a usage hold interrupt a
turn that a background command's end began. I tested both in a throwaway file: they pass at ea43c04 and fail with line
447 taken out. Add the two tests.

**m2 (minor): "idle, waits for a message" is wrong for a worker waiting on its own build.** `worker.ts:483`,
`design/BOB-359/spec.md:90`. For BOB-375, see "What the agent's line says" below.

**m3 (minor, older): a session's total can start over within a run, and the run then shows too few tokens.**
`worker.ts:607` takes each result's total as it comes. In `w_53f18c69` (a lead, 2026-12-12) it went from 34.8M or more
to 11.2M, below its baseline of 26.4M, so its row nets to 0; its log adds up to 27.5M. The SDK's types say `/clear`
does this, and that a crash's result may carry zeros. It is 1 of 315 resumed runs on mbp-1. The heavy flag can miss such
a run; it can't flag one falsely. Leave it.

## The baseline: every reader of the row

`launch` stores `{ cum: baseline, base: baseline }` (`supervisor.ts:3100`).

| Reader | With the change |
|---|---|
| Live tokens and the day's usage (`ownUsage`, `:4789`) | the run's own from its first call; 0 before it |
| Exit (`:4236`) | overwrites the row with the run's own total and the same base |
| The board's `run_end` (`:4245`) | net, as before |
| Tokens by model (`ownModels`, `:4802`) | a resumed run that ends before a result nets to none by model, so it sends none and is weighed by its declared model, as before |
| A run lost to a restart (`:872`) | nets to 0 here; the board gets `lost` with zeros, as before |
| The next resume (`resumeBaseline`, `:4779`) | starts from the session's total, no longer from 0 |

The run works on a copy of the baseline (`worker.ts:234`), so it can't change the one it is netted against.

**The premise holds on real runs.** On mbp-1, 315 runs were resumes and 299 had a baseline. The run's total ended at or
above it in all but three: m3's, one lost run, and one still running under rc.71.

## The two things known and left

**A lost run's tokens come with the next resume's first result: right for the flag.** The role did spend them. The flag
compares the role's total in the session, the board counts the lost run as 0, and `usual` leaves out sessions with a lost
run. So they are counted once. Seven resumes on mbp-1 followed a lost run.

**Rows from an older supervisor: doesn't matter in practice.** The overcount is real: `w_63b8729d` (2026-12-21) was
stored as 17.2M, where its own log adds up to 1.6M. Under this code it would have been 7.6M, its own and the lost run's.
But it takes a *resumed* run, lost under the older version, whose session is resumed again. No such row waits on mbp-1
today. I couldn't look at ubu1. An upgrade in order ends its runs properly, so it leaves none. No code for it.

## `idle`, and the change of behaviour

**Right, and safe.** Over all 1,071 run logs on mbp-1:

- 195 of 2,062 lead turns that followed an idle spell were begun by background work, 198 minutes in all. In each, a stop
  or a hold would have passed the lead by. A stop was worse than late: the handoff request was queued, and the running
  turn's own result ended the session before it was read.
- **The danger would be an answer with no result after it,** which would leave the lead "working" for good. It never
  happened: each of 2,113 main-thread answers that followed a result got a result of its own.
- A subagent's answer doesn't end `idle`, which is right, and tested.
- Until a woken turn's first answer the lead still reads idle, so a hold in those seconds waits for the next reading. That
  is as before (`supervisor.ts:3653`).

**What the agent's line says (BOB-375).** A worker that isn't a lead is idle only while its own background work runs, or
for the 2 minutes its wake may take. On mbp-1 32 workers did this 51 times, 244 minutes in all.

- **The rule:** `idle`, and the agent isn't its project's lead: **"waits for its background work"**. A lead keeps "idle,
  waits for a message", which is true even when a build of its own may wake it sooner.
- The dashboard knows each project's lead, so no field is added and the release needn't wait. The words are Daisy's to
  settle in the spec.

## The rest of BOB-368

- **`fitReport` drops `ctx_at` first: right.** It is the one thing the page can do without, since it then draws call by
  call as for an older supervisor. An ask is what Casper acts on. The sum of bytes is right, and the snapshot it was given
  isn't changed.
- **The week.** Loading a kept reading opens no hold, tested across a restart with a threshold it is already at. A reading
  whose reset has passed is still sent after a restart, and the page has to drop it, as ADR 0022 §2 says.
- **Growth** passes over a call that carried nothing. The ADR didn't say so and now does.
- **`stalled`** is the supervisor's own finding, never a lead's, and its end is reported.
- **`checkpoint_at`** is null once a run has ended, as the protocol says.

## BOB-369

Both texts match ADR 0022 §7, `plan_sessions` word for word. `urgent?` and `holds_releases?` are in `ask` and in `edit`.
`final` has no default, so a plan without it is refused before it is sent. The supervisor serves the same texts, tested.

## Order, and older versions

1. **Broker deploy first.** Between 578a0bc and ea43c04 the broker's own source and `public` are unchanged. The one change
   it carries is `protocol/src/frames.ts`: six optional fields. The running broker already has migration 13 (BOB-359
   reads with a `track`), so there is no data step.
2. **Then rc.72 on ubu1, then mbp-1.** The other way round nothing breaks, but the broker drops the new fields.

| Pair | Evidence |
|---|---|
| Older supervisor, new broker | `broker.test.ts` "keeps the week's reading … and an older supervisor's snapshot without them"; `protocol.test.ts` "are absent from an older supervisor's snapshot, which still reads" |
| New supervisor, older broker | the older schema leaves unknown fields out of a report (read, not run) |
| Older client, new broker | no tool or op it uses changed; `board-plan.test.ts` and `board.test.ts` pass |
| Back to rc.71 | it ignores the new table, `usage_readings`, and reads the new rows as its own (read, not run) |

**After the deploy:** both laptops are back within a minute or two, and the Overview opens.

**After rc.72 on a laptop:** its snapshot has `weekly` after the first run's first reading; a running worker has `ctx_at`,
`idle` and `stalled`; a resumed worker shows tokens of its own before its first result.

**Rollback:** the broker to the version running before; the supervisor to rc.71. No data step for either.

## Tests

Here at ea43c04: typecheck clean; protocol 241, client 43, supervisor 841 and broker 328 plus 328 passed, 4 skipped.
The log and store figures come from read-only scripts run on mbp-1 on 2026-12-25.
