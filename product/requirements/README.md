# BobNet requirements

What BobNet must do, one file per capability: who needs it, the criteria and their evidence, and
what must not break. Peach owns these; Casper decides what BobNet is for, its release scope and
the order of releases.

## Standing rules

- **The board's order is the plan: no calendar dates as plans or deadlines.** Casper (Q-50, 2026-12-31):
  "the date is irrelevant, its just prioritization dont start using dates to plan work, they will most
  certainly change".
- **Use cases aren't tracked; Casper reports bugs** (a report becomes a board bug). Casper (Q-50,
  2026-12-31): "no need to check off any use cases, as I said before, I will start using it and report back
  bugs, no need to invent use cases and track them".

## The central backlog system

**Agreed by Casper, 2026-11-13** ("yes"), capabilities 1–4 and 6–9 for release 1. Start a session
(5) is release 2 and stays Draft until then. Toad's decisions (schema, tools, event log) and Peach's
checks with Picard remain open and don't block the prototype.

One place where every project's work lives and is driven (Helix, Envision, Echo, Vitals and BobNet
itself): a board service inside BobNet that agents work through, and a dashboard Casper sees it on.

**Frame** (Casper, 2026-11-13, second version; replaces the first, which kept boards in repos):

- **The board is a BobNet service**, not files in each repo. Agents read and write it through an API
  and an MCP layer. **Backlog.md is retired by it, as a goal.**
- Hierarchy: release > feature > sessions (design, build, review, fixes, retro) > tasks. **Backlog
  items** sit outside it until someone slots them: in a release or in no release, in no feature
  ([capture.md](capture.md)).
- **Bugs** are part of the system; how they are handled is still to be settled ([bugs.md](bugs.md)).
- A new system designed for Helix, its main stakeholder. What other projects keep today doesn't
  constrain it.
- Views first (the roadmap, a feature's sessions, what waits on Casper), then starting a session from
  the UI. A prototype before any build.

*First version of the frame (superseded):* boards stay in their repos as the only source, and BobNet is
a view and launcher, not a second store, with edits as requests to each project's PO.

**Stakeholders.** Casper (owner, the one who decides and watches from a phone). Each project's product
owner and orchestrator. Picard (Helix's backlog product owner) is the largest stakeholder: Helix
has the largest board (~700 task files, 3 releases, ~29 features). Picard's written input:
`~/Code/helix-navigator-picard/product/roadmap/bobnet-backlog-input.md` (2026-11-13), cited below as
*Picard input*. It is input, not a ruling.

| # | Capability | File | State |
|---|---|---|---|
| 1 | The board service: store, API and MCP | [board-service.md](board-service.md) | Agreed |
| 2 | The roadmap: releases and features across projects | [roadmap-view.md](roadmap-view.md) | Agreed |
| 3 | The steps view: a feature's sessions and tasks | [steps-view.md](steps-view.md) | Agreed |
| 4 | What waits on Casper | [waiting-on-casper.md](waiting-on-casper.md) | Agreed |
| 5 | Start a session from the UI | [start-session.md](start-session.md) | Agreed, BOB-6 Ready (R2) |
| 6 | Who writes the board, and editing from the UI | [board-writes.md](board-writes.md) | Agreed |
| 7 | Capture backlog items without structuring them | [capture.md](capture.md) | Agreed |
| 8 | Bugs | [bugs.md](bugs.md) | Agreed |
| 9 | Moving boards off Backlog.md | [migration.md](migration.md) | Agreed |
| 10 | Project status: catch up after hours away | [project-status.md](project-status.md) | Settled, split BOB-33, BOB-35, BOB-36 |
| 11 | One orchestrator across laptops (BOB-44) | [remote-orchestration.md](remote-orchestration.md) | Draft, questions with Casper |
| 12 | The dashboard, use case first (BOB-121) | [dashboard-redesign.md](dashboard-redesign.md) | Agreed (Q-13), build waves in [../bob121-waves.md](../bob121-waves.md) |
| 13 | MCP for Guppy (BOB-365): hear how projects stand, answer by voice, ask poe | [mcp-for-guppy.md](mcp-for-guppy.md) | Agreed (Q-43), build waits on Guppy |
| 14 | Flip poe between machines (BOB-456) | [poe-flip.md](poe-flip.md) | Draft, scope approved (Q-46), in design |

State: Open (questions before criteria), Draft (being written), Agreed (Casper agreed it), Deferred.

**Release scope** (Casper, 2026-11-13): **release 1** is the board service (1), who writes (6),
capture (7), Helix moved onto it (9) and the views (2, 3, 4). **A prototype comes first**, before any
build. **Release 2** is starting a session from the UI (5). Bugs (8) are in release 1 (C9).

## Settled with Casper (2026-11-13)

- **A new system, designed for Helix.** What each project keeps today doesn't constrain it. Helix
  is the main stakeholder, so its board (its hierarchy and rules, today in Backlog.md) and its build
  process shape the system. Other projects adopt the system's shape to show up in it; BobNet doesn't
  read their current formats.
- **One view across every laptop.** All supervisors' projects show on one screen.
- **The steps view is an example, not a spec.** Casper's "steps view" was brainstorming: an example
  of the design questions that come out of the build process. The criteria in
  [steps-view.md](steps-view.md) state the needs. The screen's shape is Daisy's, and the prototype
  settles it.
- **A session started from the UI goes to poe**, who starts sessions today. Bob may not exist by
  then, so the request names no orchestrator.

## What already exists (v2, 2026-11-13)

The supervisor reads Backlog.md Markdown files from git (`packages/supervisor/src/board.ts`), and the dashboard
shows the roadmap by milestone, a feature's tasks by build session, drafts, and agents on the cards
their spawn named. Under the new frame it is replaced, not
extended: the board is a database. That reader may at most serve the one-off import
([migration.md](migration.md)). The dashboard's views carry over.

## Open questions

Each file lists its own. These cut across all of them.

For Casper:
- **C9: bugs in release 1.** *Settled (Casper, 2026-11-13): yes.*
- **C1: releases.** *Settled (Casper, 2026-11-13): yes.* Release 1 is the service, Helix moved onto
  it, and the views, with the prototype first. See Release scope above.
- **C2: who writes.** *Settled (Casper, 2026-11-13): yes, as proposed.* Casper edits his own gates on
  the dashboard directly; everything else is a request to the project's PO
  ([board-writes.md](board-writes.md)).
- **C3: bugs.** *Settled (Casper, 2026-11-13): yes to the proposal* in [bugs.md](bugs.md).
- **C4: the service is in the path.** *Settled (Casper, 2026-11-13): acceptable.* Agents wait while
  the service is unreachable; captures queue on the laptop and are sent on reconnect.
- **C5: where the board lives.** *Settled (Casper, 2026-11-13): agreed.* Every project's board lives
  in the broker's database on Cloudflare.
- **C6: backup.** *Settled (Casper, 2026-11-13: "keep it simple", then "ok"):* once a night, the
  supervisor on mbp-1 exports the whole board as JSON into a git repo on that laptop and commits it.
  Cloudflare's 30-day recovery covers mistakes in between ([board-service.md](board-service.md) 11).
- **C7: deploys.** *Settled (Casper, 2026-11-13): yes.* The board's content never needs a deploy;
  only a change to the service's software does. Deploys stay as today: only when Casper asks. No
  separate test copy of the broker; the tests run it locally.
- **C8: Casper's questions on the board.** *Settled (Casper, 2026-11-13: "ok great, i like that"):*
  questions only Casper can answer are records in the board, linked to what they hold up
  ([waiting-on-casper.md](waiting-on-casper.md)).

**Toad's advice under the new frame** (consult, 2026-11-13; advisory until Toad's ADR lands):

- **T1, where and how:** in the broker's Durable Object (SQLite), not a new service. Board tools are
  added to the existing channel MCP (client to broker), not a second MCP server. Protocol and schema
  changes are additive only.
- **T2, who may write:** checked in the broker, from the caller's role, project and the cards its
  spawn declared, against a rule table built from [board-writes.md](board-writes.md). Anyone may
  capture.
- **T3, history and backup:** every write is an event (who, role, session, time, old and new value);
  the board is built from that log. Export as JSON in a documented, versioned shape (a backup and the exit route, never a second
  store), scheduled to a copy
  Casper owns. Cloudflare's point-in-time recovery covers short-range mistakes.
- **T4, down (C4):** "board unavailable, agents wait" is acceptable for reads and writes, since the
  broker is already the single point for messages. Except capture: the client queues it locally and
  sends it on reconnect, so no idea or bug is lost to a network blip.
- **Toad decides** the schema, the event log, the tools and messages, the authorisation table,
  migration rules, the export format. **Peach decides** the kinds, their fields and workflow, and who
  may write what. **Casper decides** C1 to C9.

### Toad's first advice (superseded)

Under the first frame (consult, 2026-11-13): each supervisor reads its repos and sends a shaped board,
the broker holds it as a cache only; session closes become structured records the supervisor keeps;
project layout is named in the supervisor's config.

## Decisions recorded 2026-11-14

- Casper agreed to a shorter Access session for the dashboard app (his Cloudflare setting; no board item). Source: lead/2026-11-14-board-adr-and-review-decisions.md. ADRs 0002, 0003, 0004 accepted; their work is BOB-24 (Helix citations) and BOB-25 (device keys).
