# BOB-371 part 1: build A's data on v2, before the broker deploy

Toad, 2026-12-25. 584cac5 (BOB-362), 578a0bc (BOB-370) and 820a654 (BOB-378), against ADR 0022. BOB-368 and BOB-369
are part 2. Line numbers are at 578a0bc.

**Broker deploy: yes, at 578a0bc.** No blocker. One major (M1), which is live today and not from these commits. Two
minors.

- **The yes also covers** a later v2 commit whose `packages/broker/src` and `packages/protocol/src` are the same as
  at 578a0bc. Once BOB-368 or BOB-369 has landed, ask again.
- **This deploy shows Casper nothing new.** `packages/broker/public` is unchanged since the running broker (931d0f4,
  version 7491f981). The new pages are build B, and none of it is on v2.

## Findings

**M1 (major, live since 2026-12-18): the board has no working backup.** `packages/broker/src/index.ts:53`,
`board/board.ts:102`. Filed as BOB-379.

- **What happens.** `GET /v1/board/export` has answered 500 every night since 2026-12-18 (supervisor.log). The last
  backup is e0477c8 of 2026-12-17.
- **Why.** The export is returned whole over RPC, which takes 32 MiB at most
  ([Cloudflare's RPC docs](https://developers.cloudflare.com/workers/runtime-apis/rpc/)). That last backup is
  33.1 MiB as compact JSON. A throwaway test at 578a0bc got the refusal: "Serialized RPC arguments or return values
  are limited to 32MiB". That the live 500 is this one is inferred; I haven't seen the Worker's log.
- **A restore would fail too.** `importBoard` takes its document the same way (`index.ts:65`).
- **Nobody was told.** `board-backup.ts:89` only logs.
- **Why it doesn't hold the deploy.** Migration 13 only adds, and the running code works on a board at 13 (below). The
  deploy makes the export no more broken than it is.
- **What is left until it is fixed:** Cloudflare's point-in-time recovery, 30 days back
  ([docs](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)). It is called from inside the
  object, and we have no code that calls it.
- **Change:** send the document as a byte stream, or a project at a time, both ways. Tell someone when a night's
  backup fails. Do this next, before leads record many plans.

**m1 (minor): a release-only ask reads wrong on today's versions.** Today's dashboard says "holds up" and the project's
name (`public/app.js`, `heldParts`). A supervisor before 584cac5 says "It held nothing on the board". The notice's text
is right. Build B and the supervisor release settle it.

**m2 (minor): an open ask still holds work after its release is closed.** `store.ts:741` counts any release, and only
asking or editing refuses a closed one (`:2855`). ADR 0022 doesn't cover it. An ask on a Done item does the same today,
so I'd leave the code, and have the lead edit or withdraw the ask when closing the release.

## Migration 13 and rollback

I ran it on the backup of 2026-12-17 (4 projects, 32,254 events), imported by the running version's own code, in Node's
SQLite. That isn't a Durable Object. Luigi's test covers the same step inside one.

| Checked | Result |
|---|---|
| Migrations 1 to 12 | the same text in both versions |
| 12 to 13 | 1 to 5 ms; every existing table's rows unchanged; no foreign key problem; integrity ok |
| Overview reply | every field the running version gave is still there, with the same value |
| Running version on a board at 13, with a plan, an urgent mark and a release hold in it | starts and leaves it at 13; overview, waits, project and get read; ask, edit, answer, update, archive, restore and create release write |
| New version again after that | the plan, the mark and the hold are still there |
| Export and import | the same document, apart from events and the event numbers rulings point to, which an import renumbers |

- It runs in one transaction on the Board's first wake (`board.ts:24`). If it fails, the board stays at 12.
- **After a rollback the board stays at 13.** The older code doesn't see plans, marks or release holds, so an ask that
  holds only a release no longer counts as holding work. `plan_sessions` is refused.
- **13 is spent once it has run,** even after a rollback. The next migration is 14.

## Rights

- `plan_sessions` needs the `sessions` right on the project, or the owner (`store.ts:2745`), checked before anything
  else is looked up. Tested, with the refusal's text.
- In the backup's rules every project's lead has that right, and so do two POs and the session POs. That is what ADR
  0022 §1 accepts; the history names who wrote a plan.
- `efficiency` covers only projects the caller may read, and refuses a named one they may not. Tested.
- `urgent` and `holds_releases` come under the `questions` right, as asking does. The supervisor's own ask can't set
  either.

## Today's versions against the new broker (BOB-371 AC 2)

| Older part | Evidence |
|---|---|
| Dashboard | its files are the same; new reply fields are additions; an unknown history change or edit field has a fallback in `app.js` |
| Supervisor | the running version's `BoardAnswerEvent` accepts a notice with `holds.releases` |
| Nightly backup | the running version's `BoardExportV1` accepts the new export, **but drops plans, marks and release holds** (moot while M1 stands) |
| Client | an `ask` as the running version sends it parses, as not urgent and holding no release |

Tests: `board-plan.test.ts`, "takes a board in use from 12 to 13…"; `board-export.test.ts`, "…an older document has
none"; `board.test.ts` in `protocol`. The rows above for the running version's parsers come from a script of mine,
not from a test in the repo.

**Order:** the broker first, then the supervisor release on mbp-1 and ubu1, then leads record plans. The other way round,
an ask's new fields are lost silently (ADR 0022 §6). Build B's pages need another broker deploy.

## The reads against §5 and §6

- **The fixture, by hand.** M1 was declared by nobody in build A. Luigi fixed it later, so it is on Luigi's high set-up,
  with half of 40k. T2 was declared by that same run, and Mario's fix is all of 10k. That is 30k of fixes in one session;
  build B keeps 20k for Luigi and 0 for Mario. The test expects exactly that.
- **On real data.** I wrote §5 again from the ADR over the export's rows, with no code from `efficiency.ts`. All
  4 projects (125 reviews) gave the same runs, tokens, findings, fix sessions and unattributed counts per role.
- **One real feature, BOB-190.** Review A covers builds A and B. BOB-301 (major) was declared by no covered run. Luigi
  fixed it in build C, so it is on Luigi's biggest set-up there, high, at 21.8M tokens. Its fix is 1,379,648 by Luigi and
  629,059 by Toad.
- **Usual, spent, lands and how a failed land settles** follow the ADR.
- **Luigi's choices where the ADR left room are fine:** usual also leaves out a session where that role still runs, and a
  land's laptop is where it ran.

**Read times,** in ms, fastest first:

| Read | Scale test, in its worker (limit 250 on the fastest) | Real backup, Node's SQLite, on a busy laptop |
|---|---|---|
| overview | 75 to 93 | 187 to 200; the running version 262 to 585 |
| project (Helix) | 101 to 140 | 174 to 190; the running version 889 to 998 |
| efficiency | 13 to 35 | 27 to 37 |

The running version was timed first, on cold caches, so read this as "no slower", not as a gain.

## 820a654 (supervisor only; not in this deploy)

No finding. A reply is cut to fit after credentials are withheld, and checked for them again after the cut
(`supervisor.ts:329`). A land keeps its output's tail. A land's message still refused for its size goes once more with
its outcome only, and can't loop (`:306`). ADR 0007 §2 doesn't mention the cut yet; I'll add it in part 2.

## Tests run

Here, at 578a0bc: six broker files (plan, efficiency, export, status, project, scale), 79 passed; three supervisor files
(board-answer, delivery, land-remote), 83 passed; all of protocol, 239 passed. The land runs the rest.

## After the deploy

1. `wrangler deployments list` shows the new version. Note its id, and check beforehand that 7491f981 was the one running.
2. mbp-1 and ubu1 are back on the dashboard within a minute or two. The deploy drops every connection.
3. `board_get BOB-359` has `track` and `session_plan: null`. That shows migration 13 ran.
4. Needs you lists the same asks as before the deploy, and the Overview and a project's page open.
5. The next answer Casper gives reaches its lead.
6. The Worker's log has no `board error`.

## Rollback

`wrangler rollback` to 7491f981, or a deploy from 931d0f4. No data step, and nothing to undo on the board. It drops every
connection again. Go back if check 2, 3 or 4 fails.
