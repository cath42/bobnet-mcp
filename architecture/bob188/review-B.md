# BOB-188 build B review (Toad)

Toad, 2026-11-29, session `BOB-188 review B` (R4). This reviews v2 `75e9c73..00e0b75` (Luigi; BOB-271..275,
ADR 0019 `supervisor_ask`). I checked it against ADR 0019, `architecture/bob188/design-A.md` §7, §11 and §12,
the criteria of BOB-271..275 and BOB-188 (board, 2026-11-30), and Mario's close (`lead/bob188/build-B-close.md`).
Line numbers are at 00e0b75.

As Casper set it: a finding is major only if it breaks an accepted criterion of BOB-271..275 or BOB-188.
Everything else is minor and goes to the backlog.

**No blockers, one major, three minors.** The broker and the protocol are right. The major is in the
supervisor, and it started in my design: the ask names every parked unit's session, and the broker refuses the
whole ask when one of them is another project's. I reproduced it with two scratch tests against the landed
code, one in `packages/supervisor` and one in `packages/broker`. They were not committed; both scenarios are
under M1. The fix is small and touches only the supervisor.

**Deploy (migration 11): go.** **rc.62: no-go until M1's fix lands and I re-check it.**

## Major

### M1. A parked unit of another project makes the broker refuse the ask, so Waits gets it through poe and the key is lost (BOB-188 AC2, BOB-274 AC1)

- **Where.** `packages/supervisor/src/supervisor.ts:3283-3291`. `holds_sessions` collects the declared session of
  every parked unit, whatever its project. `:3295` then sends the ask to `waitsProject()`, which is `bobnet`
  wherever bobnet is served (`:3303-3306`). The broker resolves each session in the ask's project
  (`packages/broker/src/board/store.ts:3648-3652`, through `item()` at `:3703-3707`). Another project's
  feature fails with `invalid` ("LAND-1 is not an item of bobnet: links stay in one project"), and the whole
  ask is refused. `invalid` is final (`supervisor.ts:158`), so `:3982` sends poe the fall-back instead.
- **Why it happens in practice.** The limit belongs to the account, so it stops every team on the laptop at
  once. Helix and Athletic boards are on the service (BOB-9 and BOB-47 are done), a laptop that runs bobnet
  runs their teams too, and their workers declare sessions (Riker's LAND-232, for example). So the first real weekly limit with a Helix or Athletic
  worker parked goes to poe. When both laptops hit it, poe gets two unkeyed requests. That is build A's path,
  which build B was meant to replace.
- **The same failure, from the length cap.** `:3291` keeps up to 20 sessions (design §7 said 20; that was my
  error). The protocol allows 10 (`packages/protocol/src/board.ts:186`). With 11 or more distinct sessions,
  `BoardOp.safeParse` fails at `:3969`, the code is `bad_row`, and the ask goes to poe.
- **Criteria broken.**
  - BOB-188 AC2: "the Waits row (one row even if both laptops hit it, with build B)".
  - BOB-274 AC1: "stops sending poe the fall-back once the op succeeds; an old broker still gets the
    fall-back". Here a new broker refuses, and poe is asked anyway.
- **Reproduced.**
  - Supervisor: `testConfig` with `BOBNET` plus a second project `acme` on `board: service`. Spawn
    `acme`/`data` with session `LAND-232 build A`, then play `limit("seven-day", WEEKLY_RESET)`. The one
    `supervisor_ask` in the board outbox has `project: "bobnet"` and
    `holds_sessions: [{ feature: "LAND-232", kind: "build", label: "A" }]`. Passed, so the defect is confirmed.
  - Broker: `bobnet()` plus `create_project acme` (prefix LAND) and a feature in it. Send `supervisor_ask` to
    bobnet with `holds_sessions` of `LAND-1 build A`. The result is
    `{ ok: false, code: "invalid", message: "LAND-1 is not an item of bobnet: links stay in one project" }`,
    and no row is written. A bobnet session that isn't on the board fails the same way: "No session BOB-1
    review Z in bobnet" (see m1).
- **Fix (supervisor only).** At `:3285`, keep a unit's session only when its worker's `project` is the
  ask's project. At `:3291`, cap the list at 10, the protocol's maximum. `context` still names every
  parked unit and its handoff, so no information is lost. Add a test with two projects: the ask carries
  only the waits project's sessions, the board accepts it, and poe gets no "Please put".
- **Design and ADR.** I amended design §7 in this commit: holds_sessions comes from the waits project, up
  to 10. ADR 0019 lists none of that, so it needs no change.

## Minors

- **m1 (BOB-286).** A new broker also refuses the whole ask when a session in the waits project isn't on its
  board, for example a declared session whose `session_join` was refused. The supervisor could resend once
  without `holds_sessions` before it falls back to poe. This is rare once M1 is fixed. Captured.
- **m2 (fixed here).** Design §7 and ADR 0019 §5 say an old broker answers `invalid`. It actually answers
  `bad_frame`: the frame parse rejects the unknown op before the Board sees it. Luigi's test uses
  `bad_frame` (`usage-limit.test.ts`, the fall-back test). Both codes are final, so the behaviour is
  right. Design §7 now says `bad_frame`. ADR 0019 is accepted and I left it as it is; this note records the
  difference.
- **m3 (no action).** `store.ts:2561` returns the literal `seq: 0` for a repeated key, and `write()` replaces
  it (ruling 1). Ten other no-op paths in the store do the same, so I left it alone.

## Rulings on Mario's two points

1. **A repeated key: `seq: 0` or "last seq"? Luigi's handoff is right, and either would be acceptable.**
   `supervisorAsk` returns `seq: 0` internally. `BoardStore.write()` (`store.ts:1579`) then answers any
   write that made no event with `seq: this.lastSeq()`, so the wire carries the board's last seq. My scratch
   test checked it: first ask seq 4, a later `ask` seq 5, the repeat from ubu1 answered 5 = `max(events.seq)`.
   Every idempotent repeat behaves this way (capture duplicate, push, run_start, criteria no-ops), and
   `BoardWritten.seq` ("the last event the write made") is used that way throughout. ADR 0019 §3 promises only
   `{ ref, existing: true }`, and the supervisor never reads `seq`. Nothing needs to change.
2. **The poe fall-back runs only on an old broker's refusal or an unparseable row: right in kind, but the
   set is wider than that.** It runs on every final code (`FINAL_BOARD_ERRORS`, `:158`: `invalid`,
   `forbidden`, `conflict`, `frame_too_large`, `secret_detected`, `bad_frame`) and on `bad_row`. It also
   runs when the board answers without a ref (`:3314`) and when no project is served (`:3296`). Codes that
   may clear (`not_connected`, a timeout) leave the ask waiting in the outbox, and it is retried. That is
   the right rule: a row the board will never take reaches Casper through poe rather than not at all, and
   one that may still be taken waits. But "only an old broker" is not what happens today. A new broker
   refuses with `invalid` in M1's cases, and that is why M1 is a major and not a minor. Once M1 is fixed,
   the remaining final refusals from a new broker are rare: m1, `forbidden` if the projects the supervisor
   registered and its config differ, which `:736` rules out, and a context over 16 KB. The fall-back is
   right for those.

## Deploy: migration 11 on the live broker: go

- **Applied atomically, before any request.** `Board`'s constructor runs `migrate` inside
  `ctx.storage.transactionSync` (`packages/broker/src/board/board.ts:24`). The ALTER and the CREATE INDEX
  commit together with `schema_version` 11, or neither does. The deploy restarts the DO, as every deploy
  does: connections drop, and clients reconnect and replay from their outboxes. Keyed writes are once per
  key (§12), so a write in flight across the restart is not doubled.
- **No existing row can collide.** `ADD COLUMN ask_key TEXT CHECK (length(ask_key) BETWEEN 1 AND 200)`
  leaves every existing row NULL. `length(NULL)` is NULL, which passes a CHECK. The unique index is partial
  (`WHERE ask_key IS NOT NULL`), so it covers no existing row. Luigi's migration test runs 11 over a board
  at 10 that already has questions (`supervisor-ask.test.ts`, "takes a board at 10 …").
- **rc.61 against the new broker.** Nothing it sends is refused. The broker range changes the protocol only
  by adding things: a new `BoardOp` member, a new entry in `SUPERVISOR_OPS`, and an optional export field.
  rc.61 already sends `supervisor_ask`, unchecked, in the same shape (`{ op, project, key, kind: "action",
  text, context, holds_sessions? }`). The new broker accepts it, and rc.61 keeps the returned ref
  (`askedOnWaits`). So the deploy alone gives rc.61 the direct, keyed row, except in M1's cases, which go to
  poe exactly as they do today. A new supervisor against the old broker gets `bad_frame` and falls back.
- **Agents.** `ask` is unchanged. An agent can't send `supervisor_ask`; it is refused with `forbidden`
  (tested).
- **Which migrations the deploy runs.** It runs every migration the live broker hasn't run yet. If BOB-253's
  migration 10 isn't live yet, it runs 10 and then 11 in the same transaction. I reviewed 10 as deploy-safe
  (8eeffcb). No other broker change is in `75e9c73..00e0b75`.
- **M1 doesn't hold up the deploy.** It is supervisor-only, and the broker's strict check on holds is right.

## rc.62: no-go until M1

- An rc built from 00e0b75 would be no worse than rc.61, because rc.61 has the same M1 path. But build B
  exists to deliver AC2's "one row even if both laptops hit it", and a laptop that serves more than one project hits M1. Fix M1
  (the filter, the cap of 10 and a test), then I re-check it, then cut the rc.
- Deploying the broker first is fine and needs no rc. BOB-275 AC2's screenshots can be taken after the
  deploy: from the first real ask, or from a supervisor ask made from the supervisor's connection.
