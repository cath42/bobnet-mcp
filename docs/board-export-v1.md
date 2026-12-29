# The board export, version 1

The whole board as one JSON document (ADR 0001 §11). `GET /v1/board/export` returns it, the nightly
backup commits it as files ([below](#the-nightly-backup)), and `POST /v1/board/import` takes it. The
Backlog.md import writes it too. **To get a lost board back, go to [Restoring a backup](#restoring-a-backup).** The zod schema is `BoardExportV1` in `packages/protocol/src/board-export.ts`; this page says
what the fields mean. A changed shape is a new version number, and the importer reads every version
it knows (`BoardExport`).

**Who gets what.** The owner's export has every project. A laptop's has the projects that a read rule
covers for any agent on that laptop (a rule's laptop is `*` or that laptop), since a laptop speaks for
every name it hosts. A read rule for every project covers them all. The rules for every project and
their history go out only with at least one project. The nightly backup is therefore as complete as
its laptop's read rules: for all of the board, that laptop needs a `*` read rule.

## The document

```json
{
  "format": "bobnet-board",
  "version": 1,
  "exported_at": "2026-11-14T03:00:00.000Z",
  "source": "BobNet's board",
  "last_event_seq": 4182,
  "grants": [],
  "events": [],
  "projects": []
}
```

- `source` says where it came from, for the import's event: `"BobNet's board"`, or
  `"Backlog.md at helix 922d533a8"` from the Backlog.md import. At most 300 characters, or null.
- `last_event_seq` is the last event in the exporting board, 0 for a document made from elsewhere.
- `grants` and `events` are the rules for every project (`project` null in the board) and their
  history. A project's own rules and history are in the project.

Every timestamp is ISO 8601 with an offset. Optional values are `null`, never left out.

## Records name each other by ref

The board's `pk`s don't leave it. Records point at each other by the ids people use:

| Record | Named by | Example |
|---|---|---|
| project | `key` | `bobnet` |
| release | `ref` | `R2` |
| item | `ref` (its primary id) | `BOB-14` |
| session | `{feature, kind, label}`; in an event, `"<feature> <kind> <label>"` | `BOB-2 build 3` |
| question, action | `ref` | `Q-12`, `A-3` |
| run | `id` (its worker id) | `w_91745032` |
| push | `"<repo>@<sha>"` | `bobnet@9afe830` |
| CI run | `"<source>:<external_id>"` | `gh:1234567` |
| rule | `"<agent>@<laptop>"`, any case | `Picard@mbp-1` |

## A project

| Field | |
|---|---|
| `key`, `name`, `prefix`, `draft_prefix`, `lead`, `po` | As on the board. `Q` and `A` are never a prefix. |
| `repos` | The project's repos, sorted. |
| `next` | `{item, release, question, action}`: the next number each counter gives. An import starts each one past every id the project brings, aliases included, whatever this says. |
| `created_at` | |
| `releases` | In the order they were made. |
| `items` | Features, tasks and backlog items, in the order they were made. |
| `sessions`, `questions`, `runs`, `pushes`, `ci_runs` | In the order they were made. |
| `grants` | The project's rules, by agent then laptop. |
| `events` | The project's history, by `seq`. |

### An item

Every column of `items`, plus what hangs off it:

- `ref`: its id, flat (`LAND-49`) or, when imported, dotted (`LAND-49.14`). New items are flat.
- `aliases`: every other id it has had, sorted. Each still finds it: a renumbered id, or an old one
  a re-creation took (`Was LAND-17.9`).
- `parent`, `parent_hint`, `found_in`: item refs; `release`: a release ref; `captured_session`: a
  session.
- `labels` (sorted), `deps` (item refs, sorted) and `criteria` (by section, then `n`, each with its
  state and who checked it). A criterion dropped or moved away (ADR 0018) has `dropped` (`at`, `by`,
  `reason`, `moved_to`), one moved in has `moved_from`; both pointers are `{item, section, n}`. Its
  `rulings` are the acts on it on Casper's ruling (`act`, `question` or `words` with `where` and `when`,
  `by`, `at`, and `event`, the act's `seq`). A document from before them has none of the three: each
  criterion is live, with no rulings.
- `blocks_use` is a boolean.
- `session_plan`: a feature's planned sessions (ADR 0022 §1): `sessions` (`{kind, label}`, in order),
  `final`, and who last changed it and when (`by`, `at`). Null is no plan, which an empty `sessions`
  isn't. Always null for a task or a backlog item; an import refuses one there. A document from before
  it has none, and imports as no plan.

The schema's rules hold: a feature is the only `increment`, a task has a parent and no release, a
backlog item has no parent, and so on (ADR 0001 §2). An import that breaks one is refused whole.

### A session

`feature`, `kind`, `label`, its times, `imported` (a session the import opened so `open_since` holds),
and its close: `need`, `minors_fixed`, `summary`, `handoff_path`, `handoff_text`, `commit_sha`,
`closed_by`, `tasks` (`{item, role}` with role `blocker`, `major` or `sent_back`) and `waits_on`
(question refs).

### A question or action

Its text and context, who asked it and in which session, `needed_before` (`{item}`, `{release}` or
`{text}`), its state and answer (`voice_through`: whom he spoke to, for an answer by voice, whose
`answered_via` is `conversation`; ADR 0023 §4), `options` in their order, and `holds` (`{item}` or `{session}`).
`urgent` is its asker's mark, and `holds_releases` the refs of the releases it holds (ADR 0022 §4). A
document from before them has neither: the ask imports as not urgent, holding no release. One without
`voice_through` imports as an answer not given by voice.

### A run

Its worker `id`, session, agent, role, laptop, model and effort, its times, `resumed`, its tokens
(`input`, `output`, `cache_read`, `cache_write`) and `calls`. `ctx` is the context per call as a
number array (the board keeps it as little-endian uint32s), or null. `tasks` are item refs.

### Pushes and CI runs

A push: `repo`, `branch`, `sha`, `worker`, `run` (a run id) and `at`. A CI run: `source`,
`external_id`, its name, URL, repo, branch, sha and laptop, its `status` and times, the worker and
session it ran for, and `tasks`.

### A rule

`agent`, `laptop`, `role`, `read`, `items`, `fields` (sorted), `sessions`, `questions`, `admin`
(ADR 0001 §5), and `answers`, whether it may answer for Casper by voice (ADR 0023 §4); a document
without it imports as no.

### An event

| Field | |
|---|---|
| `seq` | Its number in the exporting board. An import numbers events anew; `undo_of` points at a `seq` earlier in the same document. |
| `at`, `op`, `reason` | |
| `actor` | `{kind, who, role, worker, session}`; `kind` is `owner`, `agent`, `ci` or `board`. |
| `table` | `projects`, `releases`, `items`, `sessions`, `questions`, `runs`, `pushes`, `ci_runs` or `grants`. |
| `record` | The record's name now (the table above), or null when it is gone, such as a revoked rule. |
| `ref` | The record's label when the event was made. |
| `changes` | `{field, old, new}` in the order they were written, values as text. |

## Stable order

Keys come in the schema's order and rows in the order above, so two exports of an unchanged board
differ only in `exported_at`, and the nightly diff shows what changed.

## The nightly backup

Every night one laptop's supervisor (`board_backup` in its `supervisor.yaml`) fetches the export and commits
it to a git repository, which it pushes. GitHub refuses a file over 100 MiB, so the document is cut into
files of about 4 MB:

```
board.json                        the list of the files, and everything that isn't a table's rows
board/helix/events-0001.jsonl     a project's table: one row per line, in the export's order
board/helix/events-0002.jsonl     the same table goes on: a file ends after the row that takes it to 4,000,000 bytes
board/helix/items-0001.jsonl
board/_all/grants-0001.jsonl      the rules for every project, and their events
```

`board.json` is the document above, with each table's rows replaced by the files that hold them, each with
its SHA-256 checksum:

```json
{
  "format": "bobnet-board-files",
  "version": 1,
  "document": {
    "format": "bobnet-board",
    "version": 1,
    "exported_at": "2026-12-26T09:00:00.000Z",
    "source": "BobNet's board",
    "last_event_seq": 40704,
    "grants": { "files": [{ "file": "board/_all/grants-0001.jsonl", "sha256": "…" }] },
    "events": [],
    "projects": [{ "key": "helix", "repos": ["helix"], "events": { "files": [] } }]
  }
}
```

(The project is cut short here; it has all the fields of [a project](#a-project).) Any list of objects that
isn't empty is in files, and everything else stays in `board.json`. A night when only `exported_at` would
change commits nothing.

Backups from before these files (to December 2026) are one `board.json` that is the whole document. The
restore reads both.

## Restoring a backup

For when the board is lost, or you need to see an old one. The backup is a git repository on GitHub, and each
commit named "board backup: …" is the whole board as it was that night. `board-restore` reads one commit, checks that nothing
in it is missing or damaged, and puts the board into BobNet. Without `--post` it only looks and sends nothing,
so it is safe to try at any time.

**You need** a computer with git, Node 24 and pnpm, and access to the two repositories: BobNet's code and the
board's backup. On the laptop that makes the backups, both are there already: skip to step 2.

1. Clone both, and install the code's packages. The code is on the branch `v2`; `main` is an old release
   without this command.

   ```sh
   git clone -b v2 https://github.com/cath42/bobnet-mcp.git bobnet
   git clone https://github.com/cath42/bobnet-board-backup.git board-backup
   cd bobnet && pnpm install
   ```

2. From the code's folder, look at the latest backup:

   ```sh
   node packages/supervisor/src/bin.ts board-restore --repo ../board-backup
   ```

   ```
   Backup 1a2b3c4d5e of 2026-12-26, taken 2026-12-26T09:00:00.000Z, through event 40704.
   It is whole: 52 files, each as it was backed up.
   It holds 2 projects:
     bobnet  400 items, 8000 events
     helix   1600 items, 31000 events
   and for every project 2 rules, 1 event.
   Nothing was sent. To put this board into an empty BobNet, run the same command with --post.
   ```

   If it says a file is missing or damaged, take an earlier backup: list them, and read one by its commit.

   ```sh
   git -C ../board-backup log --oneline -- board.json
   node packages/supervisor/src/bin.ts board-restore --repo ../board-backup --ref <commit>
   ```

3. **BobNet must be running, with an empty board.** A backup never goes over a board that is there, nor merges
   with it. If BobNet itself is gone, set it up again first, and set this laptop up to reach it: the
   [README](../README.md#set-up), "Broker" and "Each laptop" up to `config.json`. The supervisor doesn't have
   to run.

4. Send it: the same command, with `--post`.

   ```sh
   node packages/supervisor/src/bin.ts board-restore --repo ../board-backup --post
   ```

   It ends with `Restored:` and the projects. All of the board goes in, or none of it.

| It says | What to do |
|---|---|
| `No answer from BobNet` | The board may have gone in all the same. Run the same command again: a `409` saying a project "exists" means it did, and you are done. |
| `409`, a project "exists" | After a try with no answer: it is restored. Otherwise this BobNet has a board already, and nothing was changed. |
| `403` | The board isn't empty, or this laptop may not import. Nothing was changed. |
| `302` or `401` | BobNet's sign-in didn't take this laptop's service token. Nothing was changed. |
| `413` | The board is larger than one request may be (100 MB on Cloudflare's Free and Pro plans). Nothing was changed. |
| `which this release doesn't know` | A newer BobNet made the backup: update the code, and run it again. |

`--out <file>` writes the board as one JSON document, the one this page describes. The command waits up to 10
minutes for BobNet's answer. It exits 0 only when it did what was asked: 1 when the backup isn't whole or was
refused, 2 when the command was mistyped.

## Import

`POST /v1/board/import` with the document as the body, from a laptop or from the dashboard's own
origin. No other identity may export or import (`403`). It is all or nothing:

- It brings new projects only. A project whose key or prefix the board has is refused (`409`); it
  never merges.
- Rules for every project come in only to a board that has none. From a laptop, they come in only
  to an empty board (no projects, rules or history), which is the rebuild; otherwise `403`. Only the
  owner makes rules for every project.
- Every link must be to a record in the document, every id appears once (primary or alias), and
  every primary id is under the project's prefix or draft prefix (`400`).
- The history is kept as it was, renumbered, plus one event per project: `import` on the project,
  by the owner or `import@<laptop>`, with the reason `imported from <source> (…)`.
- The answer is `{ok: true, projects: [{key, items, events, next_item}]}`, or
  `{ok: false, code, message}`.

## Making one from Backlog.md

The one-off move of a project's board (BOB-9, BOB-14) writes this shape from its Backlog.md at a
named commit, read through git and never from a worktree:

```sh
node packages/supervisor/src/bin.ts import-backlog --repo ~/Code/helix --ref <commit> \
  --project helix --name Helix --prefix LAND --draft-prefix DRAFT --questions lead/questions.md \
  --lead Picard@mbp-1 --po Picard@mbp-1 --grants helix-grants.json \
  --out helix-board.json --report helix-import.md
```

`--lead` and `--po` are where answers go (ADR 0001 §7), as `name@laptop`; without them they stay
null and Casper's answers tell no one. `--grants` is a JSON array of the rules to seed (ADR 0001 §5),
the PO's rows: each is a `grants` row of this document plus `project`, the project's key or `"*"`:

```json
[
  { "project": "bobnet", "agent": "Peach", "laptop": "mbp-1", "role": "PO", "read": true, "items": "all",
    "fields": ["status", "order", "content", "criteria", "triage", "create"], "sessions": false, "questions": true, "admin": false },
  { "project": "*", "agent": "Mario", "laptop": "mbp-1", "role": "backup", "read": true, "items": "none",
    "fields": [], "sessions": false, "questions": false, "admin": false }
]
```

A row for the project goes in the project's `grants`, a `"*"` row in the document's. Without any,
only the owner can write the project after the import. The broker takes a `"*"` row from a laptop
only into an empty board (no projects, rules or events); on a board in use it answers `403` and
imports nothing, and the command says so before posting. Then post without the `"*"` row, and
Casper adds it as the owner.

It is a dry run: it posts nothing unless `--post` is given, and even then not while anything in its
report is unmapped. It exits 0 only when the broker took the import; otherwise it prints the broker's
status, `code` and `message`, and exits 1. With no answer at all (the network, or its 10-minute
timeout) it exits 1 and says the import may have been taken: post again, and a `409` "exists"
means it was. It reads tasks, completed items, drafts and milestones, archived ones too, and the
project's `lead/questions.md`. The mapping rules:

- An id under the prefix keeps its form, dotted or not: `LAND-49.19` stays `LAND-49.19`, and items
  come in numeric order by segment, so a feature's tasks keep theirs. Drafts in `drafts/` keep
  `DRAFT-n`. Only an id under another prefix, or a draft id outside `drafts/`, gets the next number
  past every id there is, and keeps the old id as an alias. A dotted id doesn't promise its parent: a
  task under a task, put under its feature, keeps its id. Every link is mapped to the new refs, and
  free text stays as written.
- `Was LAND-n.m` at the start of a line in a description or notes makes the old id an alias of the
  item. When the old item is archived, it is absorbed. When it is still on the board, both are kept
  and the report says so. A `was <id>` anywhere else (mid-line, or lower case) isn't taken; the
  report lists each, with the item that says it, for the PO to settle.
- An increment is a feature, and so is a top-level item that holds tasks. A task under a task goes
  under its feature. A draft, or an item with no feature over it, is a backlog item. A draft's
  parent becomes its `parent_hint`.
- A milestone is a release, numbered from its title (`R2 Edit and audit`). An archived release is
  `closed`, the first one not archived is `open`, and the rest are `planned`. A closed release that
  holds work not Done (archived work aside) is reported as unmapped, because the board's
  `close_release` refuses it and nothing reopens a release. A task's milestone that differs from its
  feature's, or that its feature lacks, is reported too: the task follows its feature.
- Ordinals are ranked within a feature's tasks, a release's features and the backlog, and spaced by
  1000, so a tie in Backlog.md stays a tie and a fraction never lands on a neighbour.
- A feature In Progress is open, with a build session `imported`.
- An item's final summary and its references, which have no field, are appended to its notes:
  `Final summary:` and its text, then `References:` with one path or URL per line. Assignee and
  priority are dropped (counted in the report).
- Open questions and actions come from `lead/questions.md`'s tables. Answered questions come from its
  running paragraph (`Q-258 (Casper, 2026-11-13, …)`), with the answer verbatim. The next ids come
  from `The next ID is **Q-267**`.
- A prefix `Q` or `A` is refused.

The report lists the rules it seeds, counts, what couldn't map, every renumbered id (old → new), the `was` mentions it
didn't take, and what was done by rule, so the project's PO can check them before the cut-over.
