# BOB-239 build A: BobNet's own library, to ADR 0017

Toad, 2026-11-29. First R4 session (Casper's go, Q-26). The commit is the one that adds this file; its sha is in
the message to Mario and on the session's close.

## What is in `library/`

| Section | File | Notes |
|---|---|---|
| Overview | `overview.md` | Draft for Peach (owner names: Peach, Toad, Daisy). From `product/requirements/README.md` |
| Architecture | `architecture/spec.c4` (the standard's, copied unchanged), `model.c4`, `views.c4` | Context; containers (dashboard, broker, broker store, supervisor, supervisor store, channel client, protocol); level 3 for the broker (Worker, Broker object, Board object) and the supervisor (workers, agent tools, router, run slot, board client, library sync, upgrade), the two that earn it; `uc0001`-`uc0005`, one flow per use case; `prod` deployment (Cloudflare, each laptop) |
| Data model | `data-model.dbml` | The broker's two Durable Objects as their migrations leave them: 41 tables (Broker object 9, Board object 31, `meta` in both), every table with a note, column notes from the schema's comments, enums for the CHECK sets that read as states, six DiagramViews (network, board, sessions and questions, runs and CI, rules and history, library) |
| Decisions | `decisions/0001`-`0017` | BobNet's ADRs, moved here and brought to the card (below) |
| Use cases | `usecases/0001`-`0005` | Drafts for Peach: send a message; start a session; answer a question on Waits; land; read a project's library. Actors are the model's persons (Role agent, Casper) |
| UX | none | Daisy's, later: the section shows "not written yet" |
| Glossary | `glossary.md` | Draft for Peach: 22 terms, A-Z |

## Decisions: `library/decisions/` is the one home

- **The files moved** with `git mv`, so their history follows. `architecture/decisions` is now a symlink to
  `../library/decisions`: every path CLAUDE.md files, briefs and ADRs cite (`architecture/decisions/0017-…md`)
  still opens, and a new ADR written at either path lands in the one folder. No second copy can drift.
- **Why not the reverse** (keep `architecture/decisions/` and link from `library/`): the supervisor reads
  `library/` with `git ls-tree` (ADR 0015 §1), which sees a symlink as a link, not its files.
- **The conversion** (`architecture/bob239/convert-adrs.mjs`, run once) changes the form, not the text:
  - front matter: `status: accepted`, `date` (accepted), `decision-makers`, `feature`, from each Status line;
  - the title drops its number (the file name carries it);
  - sections reordered to Context, Options, Decision, Consequences; Options is the old "Alternatives (considered)",
    with one lead line, "The decision below, and the other options it was weighed against:";
  - every other section (addenda, as-built notes, build tasks) follows Consequences, in its old order;
  - each section's text is as it was: a line-by-line compare against `HEAD` shows only the old titles and
    Alternatives headings gone.
- **0015 and 0016 stay `accepted`**: 0017 replaces parts of them, not the whole, so `supersedes` would say too
  much. Their Status lines say what is replaced.
- `architecture/CLAUDE.md` now says where ADRs go, in the card's format.
- A note for tools: ripgrep and Glob don't follow the `architecture/decisions` link; search `library/decisions`.

## Checks

```
$ node architecture/spikes/bob212/check-library.mjs .
library/ follows the standard: 0 problems

$ (cd packages/protocol && node ../../architecture/bob239/proto-check.mjs ~/Code/bobnet-mcp-toad)
protocol checkLibrary: 28 files, 0 problems

$ likec4 validate library/architecture          # likec4, latest, in /tmp/bob239-check
✓ Valid (3 files)
$ likec4 export json library/architecture
views: index containers brokerComponents supervisorComponents uc0001 uc0002 uc0003 uc0004 uc0005 prod

$ node architecture/bob239/verify-dbml.mjs .   # @dbml/core 13.1.0, the viewer's pinned exporter
dbml2sql: ok, 29449 bytes of DDL
41 tables in the store, 41 in the DBML, 0 differences
```

`verify-dbml.mjs` runs both migration lists (`packages/broker/src/schema.ts`, `board/schema.ts`) in `node:sqlite`
and compares every table's columns, in order, with the DBML's. Rerun it when a migration lands.

## Open

- Peach accepts or rewrites the overview, the use cases and the glossary (BOB-239's criteria are hers).
- Daisy's UX cards are a later item.
- Seeing it drawn on the dashboard needs the supervisor's sync after the land (Mario's brief).
