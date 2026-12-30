# BOB-365 review 1: the four fixes, read independently

028df57, 304528c, 64fcfc5, acb3012 on `luigi/work`, over feb51c9. Probes were throwaway tests, deleted.
**All four findings are gone. 0 blockers, 0 majors, 1 minor (new, from 028df57), 4 notes.**

## 028df57 (lens 1, finding 1): confirmed, with one minor

- Proven: 1,296 take-aways (`grant` with `answers: false`, and `revoke`) over sets of rules on helix/`*` and mbp-1/`*`, each rule absent, without the right,
  with it, or with it but without read, in mixed spellings of agent and laptop. An ok without a `note` never left guppy-tools@mbp-1 able to answer.
- An ordinary agent's grant and revoke, with `answers` false or left out, are never refused. Of two rules that give the right, both can be removed, in either order.
- A repeat under an operation key gives the same reply, `note` included (proven). It reaches the caller of `board_grants`: the client and the supervisor's
  worker tools both return the whole result (read: `client/src/server.ts:273`, `supervisor/src/worker-tools.ts:199`).

### MINOR (new): a rule that doesn't give the right can't be removed while another rule does
`packages/broker/src/board/store.ts:2712` (`revoke`) and `:2742` (the `throw` in `stillAnswers`). Proven.
- Steps: guppy-tools@mbp-1 has `answers` on helix, as wanted. A second rule, guppy-tools@* on `*` with `admin` and `items: all`, was a mistake. `revoke` of it:
  `conflict`, "Nothing changed: guppy-tools may still answer ...". The only advice is to take the wanted right away.
- With the right on a rule for every project, helix's own admin can't remove helix's ordinary guppy-tools rule at all: the other rule is the owner's.
- Only a name with `answers` somewhere is affected. Way round: a `grant` that leaves `answers` out and sets the rest to nothing goes through (proven), but the row stays.
- Smallest fix: `revoke` never throws here; it removes the rule and returns the `note`. Then the ok still says that the right stands. Keep the refusal for
  `grant` with `answers: false`. Luigi's first new test asserts the refusal of that `revoke`, and the text of `board_grants` says it: both change with it.

Notes:
- The text says "may still answer" also when the other rule has `answers` but no rule left gives `read`; then it can't (17 of the 1,296). It errs on the safe side.
- Taking it from `mbp-1` says nothing of a rule for `mbp-2`: that is another name, guppy-tools@mbp-2, which can still answer. By design (its own test).

## 64fcfc5 (lens 1, finding 3, and the path of finding 2): confirmed

- Proven refused without `tools_for`: any case, the same socket again, a second socket (also while the tools name is live), and with `supervisor: true`.
  Spaces, `name@laptop`, look-alike letters, and `tools_for` empty or null are `bad_frame`. The name on mbp-2 is an ordinary one, as intended.
- Proven: `TOOLS_ASK` absent, null, text, a list, a number or without the laptop refuses nobody; a broken value for the name still keeps the name. Ordinary agents and
  the supervisor registered in all 14 settings tried.
- Upgrade, proven: an offline ordinary row becomes a tools name at the first register with `tools_for`, and what waited for it is dropped, not delivered.
- Note: an ordinary guppy-tools that is **live** when the setting arrives stays ordinary, may `send`, and holds the name (`name_in_use` for the program) until its
  socket closes; it can't register again, and can't answer by voice (the flag is missing). Only a matter if someone uses that name on mbp-1 at the deploy.
- Not in this commit: the other half of finding 3, `peers` from a tools name, is still answered (the new test uses it).

## acb3012 (lens 2, finding 1): confirmed

- Proven: after a correction that got `changed` or `unknown_ref`, the late first answer is `id_reused` and writes nothing; an ordinary answer under a new id is recorded.
- Proven: `no_right` keeps nothing. The late answer has no right either; if the right comes back before it arrives, it is recorded. A take-back does the same (lens 2).
- Proven: after a correction that succeeded, the first call again gives its own result with `stands: false`, the correction's repeat `stands: true`. A refused correction
  leaves a recorded answer correctable. A chain, and a correction that names itself, behave.
- Proven: `replaces` with another name's key (Picard's, or guppy-tools@mbp-2 naming mbp-1's) touches nothing, and the owner's repeat still gives its first reply.
- Note: a correction sent **without** an operation key is taken and doesn't use up the id (proven); a take-back without one is refused (`board/board.ts`).
  BobNet's own program always sends one (read), so nothing to fix now.

## 304528c (lens 4, finding 1): confirmed, read; `needs.test.ts` passes

- The row takes an option's text only from a record whose `answer.at` is the row's `at`. Both come from the same column (`answered_at`), so they always match once read,
  and an option can be edited only while the question is open: no path to a wrong text.
- No loop: one read per question and `at`, also when it fails. If another read of that question is on its way, none is marked, and the redraw at its end asks again.
- The form keeps its options: a failed read for the row leaves a record that is there. The row's read stores `edits_seen: 0`, which at worst makes the form read once more.
- What it costs: "You picked b" (the bare key) until the read is back, also after his own answer on the page, and until a reload if that read fails. Never wrong, so no finding.

## Run

`answer-by-voice`, `tools-name`, `tools-ask`: 76 pass. `needs.test.ts`: 24 pass. `test-ui/dashboard.test.ts` (happy-dom, changed by 304528c): 145 pass.
The client's `board.test.ts`: 23 pass. Not run: the whole suite, `viewers.test.ts`, anything in a browser.
