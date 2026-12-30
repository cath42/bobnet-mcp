# BOB-365 review 1, lens 1: security and rights in the broker

Diff 625c109..feb51c9. Probes were throwaway tests, deleted.

## Findings

### 1. MAJOR: taking the right away without naming the laptop reports success, and Guppy goes on answering
`packages/broker/src/board/store.ts:2651` (`grant`), `:2706` (`revoke`), `grantRow` `:4281`; default `laptop: "*"` in `protocol/src/board.ts` (`grant`, `revoke`); `client/src/board-tools.ts:217-226`.
Proven by a probe.
- The rule is for `guppy-tools@mbp-1` (ADR 0023 §8, step 3). An admin takes it away with `board_grants change {agent: "guppy-tools", …, answers: false}` and no `laptop`.
- `laptop` defaults to `*`, so a second rule `guppy-tools@*` is written with `answers: false`, and the reply is ok. Rules add up (`rules.ts:47`), so the mbp-1 rule still gives the right: the next `answer_by_voice` was `recorded`.
- A `revoke` without a laptop then also succeeds (it removes the new `*` rule), and the next answer was `recorded` again. Only `revoke` with `laptop: "mbp-1"` gave `forbidden`.
- (Without that stray `*` rule, `revoke` without a laptop is refused, "No rule for guppy-tools@*", which is right.)
- Breaks: "the right is per project, and once taken away the next call is refused". Rules adding up is older than this feature; that it now decides who speaks for Casper is new.
- Smallest fix: in `grant` with `answers: false`, and in `revoke`, look afterwards whether another rule still gives that agent `answers` on the project, and if so refuse with that rule's name ("guppy-tools@mbp-1 still has it: name the laptop"). And say in the description of `board_grants` that the laptop must be named.
- The same default the other way, only read (`rules.ts:47-52`): a rule given without a laptop gives the right to a `guppy-tools` on every laptop, so ubu1's token could answer too.

### 2. MINOR: a message that isn't poe's can reach the tools name as poe's reply
`packages/broker/src/broker.ts`, `register`, the clean-up "What waited for the name from before it was a tools name". Proven by a probe.
- The clean-up keeps every waiting message whose `in_reply_to` is a request of this name. It checks neither the sender nor that there is no second recipient, as `checkToolsRecipient` does for a live send.
- Steps: guppy-tools asks (`m_ask_r1`); the name is registered once without `tools_for`; Bob@mbp-2 sends to guppy-tools and poe with `in_reply_to: m_ask_r1`; the name registers with `tools_for`. Bob's text is delivered. The program doesn't look at the sender either (`client/src/replies.ts:31`), so Guppy would tell it as poe's.
- Needs a program with mbp-1's token that registers the name without the flag, and a sender that knows the request's id. So minor.
- Smallest fix: in that clean-up, keep a message only if `request.to` has `m.from` and `m.to.length === 1`: the same test as `checkToolsRecipient`.

### 3. MINOR: a tools name's connection isn't held to the five things by itself
`packages/broker/src/broker.ts`, `checkTools`. Proven by a probe.
- `peers` has no `as`, so it is answered on a tools connection: every agent's name, purpose and status text. ADR 0023 §2 lists five things, and this isn't one.
- The same socket can `register` guppy-tools again without `tools_for`; the name is then an ordinary one, and its `send` to poe went through. `tools-name.test.ts:172` has this as intended, and §5 accepts that whoever holds the Mac's credential can take the name. With `read` and `answers` alone on its rule it gains messages and what any agent may do, not an answer: `answer_by_voice` is refused without the flag.
- Smallest fix, if AC 3 is to hold at the broker whatever the client says: refuse to register a name that `TOOLS_ASK` has without `tools_for`. That also closes finding 2's path. For `peers`: refuse it on a connection whose names are all tools names, or add it to §2's list.

## Checked and holds

`store.ts` and `rules.ts` are in `packages/broker/src/board/`, `broker.ts` and `index.ts` in `packages/broker/src/`. "Test" means proven by the three existing files, which pass here (72 tests with a probe); the rest is read.

- Frames with `as` from a tools name: only `ack`, `board_op`, `tools_ask`; the spelling's case is no way around it (test). `dashboard`, `audit` and `action` are the owner's alone (`dashboard` and `audit` probed).
- Board operations: the reads and the two voice operations; `undo`, `grant`, `record_answer`, `capture` and the rest refused, whatever the rule (test).
- The flag is in SQLite (`peers.tools_for`), so hibernation or a restart doesn't lose it. `register` refuses it together with `supervisor`. On the pinned supervisor's connection a caller has no `tools_for`, so it can't answer: it fails closed (`broker.ts` `boardCaller`).
- HTTP (`index.ts`): export and import go by the laptop's token, not by a name, as before; `/v1/runs` is CI's alone; the page is the owner's.
- An agent without the flag, and the owner, are refused both voice operations, before a kept result is looked up (`store.ts` `writeOnce`, `voiceOnly`; test). `tools_ask` too (test).
- `via` and `through` can't be set by a caller: `through` comes from the registration, and no operation has a field for them. An import can bring them, for new projects only.
- `answers` only by a project's admin or the owner; left out of a grant it stays as it was, and a new rule has it not (test). An admin can give it to itself, as ADR §4 says.
- Every read goes through `readable` or `readableProjects`, `overview` with `running` and `waits.answered` included. A ref is looked up within its project. `replaces` and `takes_back` must be that question's last word and this name's own key.
- The right is checked before a correction or a take-back (tests 23, 33). A repeat gives only the sender's own first result; another name's key is an error without the result.
- `ask_poe`: the recipient comes from the setting alone; live replies only from the one asked, to that name's own request, without a second recipient (test); `ask` can't be set by `send`; words that look like a credential aren't stored; 4,000 characters at most. No rate limit, as for any message on this broker.
- Undo from the dashboard is the owner's alone, 24 hours for a voice answer and two minutes for his own (test 6). A take-back can't touch a dashboard or conversation answer.
- A voice answer counts on a Casper-gated criterion (`cited`; test 7).
- Logs in the broker: the audit has the operation, name and ids, never words; `console.error` has the error only. The supervisor's audit of an answer has ref and state, no words.
- Nothing in the broker, the supervisor's text or the tool texts searched leans on a read-back or a confirmation.

## Not checked
The live setting and live rules, Cloudflare Access, `public/app.js`, and the client program beyond the lines named. The import of grants was read, not probed.
