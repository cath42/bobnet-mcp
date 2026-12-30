# BOB-365 review 1, lens 3: the program

2026-12-30, `packages/client/src` at c82da78 against the contract (draft 6) and ADR 0023 §1. No blocker, no major, 4 minors.

## Findings

### 1. Minor: moved while it starts, `current` is never seen to have moved (`tools.ts`, `const release = realpathSync(started)`). Proven by a probe
Node resolves the link first; the program reads it again only after all its imports, some tenths of a second later. When an upgrade (or a rollback) moves
`current` in between, `release` is the new path while the old code runs, so it never ends by itself: it stays on the old release until the next upgrade or
Guppy's restart. The contract says "within about a minute after BobNet was upgraded".
Probe (fast clock, six at once): moved 80 to 450 ms after the spawn, the old program still ran 14 s (over 4 of its minutes) later; moved after 5 s, it ended.
Fix: `const release = fileURLToPath(import.meta.url)`, the real path of the code that runs.

### 2. Minor: a take-back that was done can be answered `no_right` or `unknown_project` (`voice-tools.ts:306-308`). Proven with a pretend broker
After the broker's `taken_back`, the program reads the projects and the waits to fill `item`, and `project()` throws `Refused` when the project isn't readable any more.
The contract says for `no_right`: "The answer still stands". That is false here.
Steps: the take-back is written and its reply lost (`unreachable`); the read right on that project is revoked; the same `request_id` again. The broker answers a repeat before
it looks at rights (`store.ts` `writeOnce`), the program answers `no_right`. Rare: it needs the revocation within the 24 hours.
A read that fails or is late gives `unreachable`, "may have been taken back", which is right.
Fix: read the project and the waits before the write, or, once the outcome is `taken_back`, turn a `Refused` into `unreachable` with the "may have been" sentence.

### 3. Minor: a kept refusal shows an old answer with a later answer's `undo_until` (`voice-reads.ts:130-135`, `answerOf`). Proven with a pretend broker
On a repeat, `item` is the question as it was then, but the undo time comes from today's waits, matched by project and ref only. So `item.answer` can be one of 30 h ago with an
`undo_until` 23 h from now. The contract tells "too late" by `undo_until` being null, so Guppy could offer an undo that isn't there.
Needs: a refusal `already_answered`, then that answer undone and another given, then the same `request_id` again.
Fix: use the listed row only when its `at` is the answer's `at`; else the rule for one that isn't listed.

### 4. Minor: a question with long answer words passes 8 KB, which the contract doesn't allow (`voice-reads.ts:117-127`). Proven: 8,406 bytes
Text 3,900 characters, his words 4,000, no umlauts, context already down to "…". The contract names two exceptions, `recorded` and "a question's text and options"; an answer's `words` in `item` are neither.
`fitsSize` lets it pass, so nothing is logged. Fix: one clause in the contract ("and his words in `answer`"); cutting his words would be worse.

## Checked and holds (read, unless said)

- Writes: `disconnected`, `timeout`, `unavailable`, `internal`, `not_hosted` and the 7.5 s limit all give `unreachable` with "may have been ..." (`voice-tools.ts:383-407`). Nothing says
  recorded, taken_back or sent without the broker's outcome (`:274-285`, `:305-316`, `:337-346`).
- The key is the `request_id` in lower case, `replaces`, `takes_back` and `follows` too (`:269-270`, `:301`, `:332`). The tool isn't in the key; the broker compares op and content, so an answer's id on a
  take-back is `id_reused`. A resend within a call has the same key, and none is made after the call's time (`connection.ts:157-178`).
- Silent broker: 30 + 10 s to notice, 15 s for a welcome, a pause of 30 s at most: within 2 minutes (`connection.ts:20-26, 250, 332-355, 389`). A late close event of the old socket is ignored (`:344`).
- Name taken: tried every 5 s, also after a reconnect (`tools-link.ts:170-176`, `connection.ts:358`); never deregisters (`tools-link.ts:59`). An old broker is left (`:144-153`).
- Settings missing or a bad URL: `settings`, with the error's name or the path in the log, no credential (`tools-link.ts:50-53, 160-163`; `config.ts:74-80`).
- Ends on stdin's end, SIGTERM, SIGINT, a closed stdout; the abort stops the Keychain's child (`tools.ts`, `end`).
- poe's replies: acked only when in `told` (`tools-link.ts:75-85`), again after a lost ack (`:142`); `told` before arrival is remembered (`replies.ts:37-46`). The broker brings all that wait at each
  registration, by time, with no page limit (`broker.ts` `pendingFor`). `more`, 10 a call and 32 KB are right (`voice-tools.ts:360-365`).
- `cut` never halves a pair (`voice-reads.ts:15-20`); times are made UTC (`:25`); `more` in `waiting` counts what was answered in between (`voice-tools.ts:184`).
- Each result is checked against its strict schema before it leaves (`voice-tools.ts:424-426`). stdout: only the SDK's transport writes there; the logger writes to stderr (`log.ts`).
- Tool and field texts are the contract's; none asks for a read-back.
- Ordinary agents: `boardOp` without `writeKey` and `loadConfig` do what they did; registration sends the same frame (`connection.ts:151-154, 196-200`; `config.ts:82-85`). The 15 s limit on a welcome and the
  early `onClose` are new for them, and are BOB-416's fix.

Run on 2026-12-30: voice-program, voice-examples, voice-tools and connection tests, 212 passed. The probe tests are deleted.

## Not checked

- A real Keychain prompt, a Mac that really sleeps, and TLS to the live broker (whether an ack sent in the instant before the program ends gets out; the contract allows that reply once more).
- Answer times against the live board.
