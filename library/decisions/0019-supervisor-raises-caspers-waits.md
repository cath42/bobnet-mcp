---
status: proposed
date: 2026-11-29
decision-makers: [Toad]
feature: BOB-188
---
# The supervisor puts a usage limit on Casper's Waits itself, once, by key

- **Status:** proposed (Toad, 2026-11-29), for BOB-188 (session `BOB-188 design A`). Casper accepts
  or declines it. Extends ADR 0001 §7 (questions and actions) and the supervisor's own ops (§6, §9,
  §10). The build is in `architecture/bob188/design-A.md` §7 and its build B. Line numbers are at
  3269f6d.

## Context

- **The need.** Casper ruled (Q-25, 2026-11-29) that two cases go to his Waits once, and that
  nothing retries after them: a weekly or monthly usage limit, and a 5-hour limit that is still
  hit after two resumes. The supervisor is the one that sees both, and it sees them at night,
  when no agent is awake to ask.
- **What exists.** Only an agent can write to Waits: `ask`, which needs the caller's `questions`
  grant (`packages/broker/src/board/store.ts:2540-2542`). Grants are per agent per laptop
  (`product/bobnet-grants.json`). `ask` also has no key, so each call makes a new Q-n or A-n
  (`:2553-2556`).
- **Why that falls short.** The supervisor sends board writes through an outbox that replays until
  the broker answers (`packages/supervisor/src/supervisor.ts:3460`). A reply lost after the broker
  committed would make a second row. And both laptops meet the same account limit within minutes
  of each other.
- **The precedent.** The supervisor's own ops are authorised by its connection and idempotent by
  key (`packages/protocol/src/board.ts:467-468`, `SUPERVISOR_OPS` at `:591`).

## Options

1. **`ask` as a role the supervisor runs** (Mario has `questions` on bobnet), deduped locally. This
   changes no protocol. But it works on one laptop only (ubu1 runs no Mario), and it can still
   double-post on a lost reply or when the two laptops race.
2. **Tell poe, and poe asks.** No change. But it needs poe up and spends poe's tokens, and Waits
   gets nothing while poe sleeps, which is exactly when limits hit.
3. **A supervisor op, `supervisor_ask`, idempotent by a key.** Writing to Waits stays the agents'
   (`ask`). The supervisor gets a narrow op for questions and actions it raises itself.

## Decision

Option 3.

1. **The op.** `supervisor_ask { project, key, kind: "action" | "question" (default action),
   text, context?, holds?, holds_sessions? }` is added to `BoardOp` and `SUPERVISOR_OPS`. `key` is
   1-200 characters. The other fields are `ask`'s, with the same limits.
2. **Who.**
   - Only a supervisor connection, for a project it serves (as for `ci_run`).
   - `asked_by` is the supervisor's address (`supervisor@ubu1`), so Waits shows which laptop asked.
   - The row is an ordinary question or action: Casper answers it or marks it done as any other,
     and its history is the same.
3. **Once.** One question per `(project, key)`, ever.
   - A repeated key writes nothing and returns `{ ref, existing: true }`, whatever the first
     row's state.
   - The broker keeps the key in `questions.ask_key` (migration 11, TEXT NULL), with a unique index
     on `(project, ask_key)` where it is not null.
   - `data-model.dbml` follows the migration. Board export and import carry `ask_key`, and an older
     document has none.
4. **The keys BOB-188 uses** (design §7):
   - `usage-limit:<kind>:<resets_at>`: shared by the laptops, because the limit is the account's.
   - `usage-limit-exhausted:<laptop>:<resets_at>`: each laptop's own stuck agents.
5. **Additive.**
   - A new supervisor with an old broker gets `invalid`. It falls back to messaging the laptop's
     orchestrator the text to ask.
   - An old supervisor never sends the op.
   - `ask` is unchanged.

## Consequences

- One weekly limit makes one row on Waits, however many laptops and retries.
- The supervisor can write one kind of board record, Casper's questions, outside an agent's
  grant. The op is narrow: it can't answer, edit or close a question. Each row names the laptop
  that asked it.
- The pattern is available for other things only the supervisor sees (for example, a sandbox that
  can't run). Each new use needs its own key scheme, named in its design.
- Build B of BOB-188 waits on this acceptance, and so does a broker deploy. Build A works without
  it, through the poe fall-back.
