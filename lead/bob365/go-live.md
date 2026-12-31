# BOB-365 go-live: the steps (BOB-449)

Written 2026-12-30. The order is ADR 0023 §8's. A step starts only when the check of the one before it holds.

## Two words of Casper's, both needed

| Word | What it allows | Where |
|---|---|---|
| Go live | Steps 1 to 3: broker deploy, release, restart of mbp-1 | poe asks him; poe passes it on |
| Q-48 | Step 4, and which projects in step 7 | the board |

On the night of 2026-12-30 an automated permission check stopped a session that would have deployed. If it stops step 1 again, nobody works around it: Casper runs
that one command himself, or says what to do.

**Both given:** Casper to poe, 2026-12-30 07:52 CST: "1. Yes, your usage limit is now 95%, 2. Yes on all projects" (m_a1c45f4a). 1 is the go-live, 2 is Q-48, option A.

## The log

| Step | When (CST) | Result |
|---|---|---|
| 0 | 2026-12-30 07:54 | Holds. Last night's backup (c1029b8) in a local broker of 0726c7c, then v2's on the same state, then 0726c7c's again: both exports are the same as before but for the two new fields, 56 rules all `answers: false`. No `guppy-tools` seen; live is still ec87601a; `release:check`: the pin is npm's latest |
| 1 | 2026-12-30 08:20 | Live: c05cd964-8be9-456f-a417-81c4c1fdf031, from 3974199 (the reviewed code; after it only the version changed). Every rule on bobnet has `answers: false`, Q-48 reads as before, both supervisors, poe and guppy stayed connected. The look at the dashboard: poe asks Casper |
| 2 | 2026-12-30 08:21 | Holds. v2.0.0-rc.74 is pushed, on 83e2b01 (on v2, every package.json says rc.74, `tools.ts` is in it). Tagged before the look at the dashboard, on poe's word (m_e5e9f52d): the restart waits for that look |
| 3 | 2026-12-30 08:40 | mbp-1 runs rc.74 (`list_peers`: supervisor@mbp-1 connected at 08:40:29 with 2.0.0-rc.74) |
| 4 | 2026-12-30, read 08:53 | Holds. `board_grants bobnet`: guppy-tools, laptop mbp-1, read and `answers: true`; `guppy` still has read only |
| 5 | 2026-12-30 08:51 | guppy-tools@mbp-1 is online with rc.74. Finn has Guppy on the real BobNet; reads take 0.05 to 0.13 s (from the session's brief, not measured here) |
| 6 | 2026-12-30 08:53 | Open. Q-49 asked for it (the weekly limit after tonight's reset; a real question). Finn asks Casper for the spoken test |
| 6, a fix | 2026-12-30 09:28 | BOB-466: "who is running?" counted a run from 28 November that never got its end. Toad: yes, no blocker or major. Landed as 642b7eb; the broker is live as 9fbf9421-2a90-4350-8540-1acba7d39df2, way back c05cd964. Holds: `running` gives 1 on bobnet, read three times from 09:30:53 to 09:31:43, and Guppy said so aloud (Finn, m_b47521e5). The supervisor's half waits for the release after rc.74 |
| 6 | 2026-12-30 09:44 | **Not in full.** Casper to Finn, typed, about 09:44: "Im not doing that test" (m_0155722b); A-10 is withdrawn, and nobody asks again. Live: spoken reads (progress 09:42:45, waiting 09:43:07, Guppy's log) and one answer, Q-49 at 09:43:35 (event 50594, by voice, through Guppy). Not live: "No, I meant B", "Forget it", Undo on the dashboard, a request to poe, the look after the Mac's sleep, screenshots |
| 7 | 2026-12-30, about 09:50 | Casper's yes, typed to Finn, who had named what each project gets and the risk of a misheard answer: "Yes, guppy doesnt "get them" though right, it just has access to query them via bobnet mcp is that right?" (m_c54e7f7b). poe sets the rules; Finn then checks each project by reads |
| 7 | 2026-12-30 09:54 | Done: guppy-tools@mbp-1 reads and answers on guppy, vitals, athletic and helix too (events 50622 to 50625) |
| 8 | 2026-12-31 09:43 | Holds. The program (pid 59022, the 13th start since rc.74, up 19 h): 17 MB by `ps`, footprint 49 MB, peak 73 MB; 1.9 GB of swap in use on the Mac. Last night's backup (d8a2d86) has Q-49 by voice and w_3ef14e9c's end, and an import on a local copy keeps both. What ordinary use has shown since, three requests to poe among it: [day-after-evidence.md](day-after-evidence.md) |

## What is live now, and what comes

| | Now | After |
|---|---|---|
| Broker | (until 08:20) version `ec87601a-379b-4c92-b865-13c86f93f209`, from 0726c7c, 2026-12-27 18:46 CST | v2 with BOB-365 |
| mbp-1 | 2.0.0-rc.73 | 2.0.0-rc.74 |
| ubu1 | 2.0.0-rc.73 | stays: it doesn't run Guppy. It gets rc.74 or the next one when poe likes |
| Rule for `guppy-tools` | none | read and answer, mbp-1 only |

- Between the live broker and v2, the broker's code changed only for BOB-365 (`git diff --stat 0726c7c..origin/v2 -- packages/broker/src packages/broker/public`).
- Two migrations run at the deploy: one column on `peers`; two on the board (`grants.answers`, `questions.voice_through`). They only add columns.
- The Agent SDK's pin is npm's latest, 0.3.358 (`pnpm release:check`, 2026-12-30). Run it again on the day.

## Step 0. Before the day's first step (Mario; changes nothing live)

1. Ask Bob for a moment without a helix land or run, for the land in step 2 and for the restart in step 3.
2. **The migration on a copy of the live board** (not done in the review). With `packages/broker/tools/real-board/`: start its `server.mjs` from a tree of 0726c7c, import
   the last backup, stop it, and start v2's `server.mjs` on the same state folder.
   - Check: `/v1/board/export` gives the same projects, items, questions and events as before; every rule has `answers: false`.
   - Then the way back: 0726c7c's server once more on that state. It must start and read the board.
   - No browser. The copy is private: `real-board.sh stop`, and the folder is gone.
3. `list_peers` has no `guppy-tools`. One that is connected when the broker gets its setting would hold the name.
4. `wrangler deployments list --name bobnet-broker`: the live version is still `ec87601a`. If not, write down the new one; it is the way back.

If 2 fails, stop: no deploy, back to Luigi.

## Step 1. The broker's deploy (Mario, on Casper's go; poe knows the moment)

Do: `lead/tools/deploy-broker.sh <commit>`, a commit on `origin/v2` whose code is the reviewed one (24284d9, or later with only tests, texts or the version changed after it:
`git diff --stat 24284d9..<commit> -- packages`).

Check:
- The script prints a new version at 100%. Write its id here.
- `list_peers`: supervisor@mbp-1, supervisor@ubu1, poe and guppy are online. Past deploys didn't cut agents; the ADR allows for a short drop.
- `board_grants bobnet`: **every rule now has `answers: false`**. That shows the new code and the board's migration. `board_get Q-48` reads as before.
- Casper's or poe's look at the dashboard: Overview, Needs you and Agents open.

Way back: from `packages/broker`,
`npx wrangler rollback ec87601a-379b-4c92-b865-13c86f93f209 --name bobnet-broker -m "BOB-365 back"`.
The new columns stay: the old code names its columns when it writes (read in the source; tried in step 0). If Guppy's entry is in already, take it out first.

## Step 2. The release (Mario)

Do: every `package.json` to `2.0.0-rc.74` in one commit, land it (after Bob's word), tag `v2.0.0-rc.74` on that commit on `origin/v2`, push the tag. Mario stops there.
To save a land, the version commit can land before step 1 and be the commit that is deployed; the tag still comes after step 1's check.

Check: `git merge-base --is-ancestor v2.0.0-rc.74 origin/v2`; the tag's root `package.json` says 2.0.0-rc.74; the tag has `packages/client/src/tools.ts`.

Way back: a tag that nobody installs changes nothing. Never move it: a fix is rc.75.

## Step 3. mbp-1's restart (poe, at the moment picked with Bob)

Before: every lead on mbp-1 has left its handoff, Mario too. A restart ends them, and helix's workers with them.

Do: `upgrade_supervisor { laptop: "mbp-1", tag: "v2.0.0-rc.74", restart: "now" }`. `when_idle` never comes while a lead runs.

Check (poe):
- `supervisor ready` in the log, and the dashboard shows mbp-1 on 2.0.0-rc.74. ubu1 stays on rc.73, which is right.
- `~/.local/share/bobnet/current/packages/client/src/tools.ts` is there. Workers can't look in that folder.
- The leads come back, helix's first, and one worker runs a command.
- guppy@mbp-1 is online and still gets heads-ups. It is Casper's running Guppy: nobody stops it.

Way back: `upgrade_supervisor` to `v2.0.0-rc.73`, `restart: "now"` (it is installed already). If the supervisor doesn't start at all, by hand on the Mac: ADR 0008 §6.
The broker can stay as it is with rc.73. Without the program, Guppy has heads-ups only.

## Step 4. The rule, on bobnet alone (poe, only on Q-48)

Do: `board_grants`, project `bobnet`, change
`{ "agent": "guppy-tools", "laptop": "mbp-1", "role": "voice", "read": true, "items": "none", "fields": [], "answers": true }`.
Name the laptop: without it the rule is for every laptop. If Q-48 is "no" (D), the same with `"answers": false`.

Check: `board_grants bobnet` has the rule with laptop mbp-1 and `answers: true`; `guppy` still has read only; no other project has a rule for `guppy-tools`.

Way back: the same change with `"answers": false` (he can still hear the board), or `{ "agent": "guppy-tools", "laptop": "mbp-1", "revoke": true }`. The next call is then refused.
**Asking poe isn't under this rule.** To stop that, take Guppy's entry out, or take `TOOLS_ASK` out of `wrangler.jsonc` and deploy.

poe's instructions for a spoken request are settled (BOB-449 AC 4) and are in poe's CLAUDE.md, "Tokens".

## Step 5. Guppy's entry (Finn, GUP-163)

Mario tells Finn that mbp-1 runs rc.74. Finn puts the contract's entry on the live list (`architecture/bob365/tool-contract.md`, "Starting it") and tries **reads only**.

Check: `guppy-tools@mbp-1` is online in `list_peers`; Guppy's page says "BobNet: works"; "what is waiting for me?" agrees with the board; seconds per read on the live board
are written down (aim: under 1 s).

Way back: take the entry out of Guppy's list and start Guppy again. That alone ends reads, answers and requests to poe.

## Step 6. The spoken checks (Casper speaks; nobody else records an answer or sends a request)

Every one is real: BobNet has no test mode. Take a real open question on bobnet's board, one that he wants to answer anyway.

| He says | Must happen | Criterion |
|---|---|---|
| "What is waiting for me?", "Who is running?", how bobnet stands, what happened lately | Answers that agree with the dashboard | BOB-449 AC 2 |
| An answer to the question | Recorded at once, Guppy says so, "by voice, through Guppy" on the dashboard and in the history | AC 2, 6 |
| "No, I meant B" | The answer is replaced; whoever waits is told | AC 6 |
| "Forget it" | The question is open again | AC 6 |
| The answer again, then Undo on the dashboard | Undone, and whoever was told hears it. Then he gives the answer that he means | AC 2 |
| A request that no tool fits | It reaches poe once; a quick reply is spoken, and a later one too | AC 5 |

Evidence: the item's history, screenshots on a phone and a desktop (the dashboard is behind his sign-in, so they are his or poe's), and the message ids.
Also look at what the review couldn't: after the Mac has really slept, Guppy answers from BobNet within 2 minutes; the "Undone" toast with VoiceOver, if he likes.

Way back: "Forget it", or Undo on the dashboard, within 24 hours. A request to poe has no undo: tell poe.

## Step 7. The other projects (poe, as far as Q-48 allows)

Do: step 4's change on each project that Casper named, one at a time: guppy, vitals, athletic, helix last. Dance has no board.
Check: `board_grants` of each. Guppy names a question from that project. Way back: as step 4, per project.

## Step 8. A day later (Mario)

- The program's memory, by pid: `ps -o rss=`, `footprint -p`, swap in use, and which start it was (AC 3; aim: under 100 MB from the second start on). Finn measures the same for GUP-163.
- The nightly backup ran and has the voice answer; an import of it on a local copy keeps `voice_through` (step 0's tools).
- Peach checks BOB-449's and BOB-365's criteria. Then R11 ends with Casper: nothing of the next release starts before he has approved it.
