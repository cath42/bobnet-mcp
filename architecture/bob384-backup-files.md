# BOB-384: the nightly board backup as many small files, and the way back

Toad, 2026-12-25. For Luigi. ADR 0001 §11 is amended to match. Released, and seen in a nightly backup, by 2027-01-08.

**The choice.** The backup writes the same document, cut into files of 4 MB with one row per line, and `board.json`
becomes the list of those files with a checksum for each. A new command, `bobnet-supervisor board-restore`, puts any
backup commit, old or new, back into the document that `POST /v1/board/import` takes, and refuses if anything is missing.
Only the supervisor changes. The broker, the protocol and the export's format stay as they are.

## What I measured

All 28 backups in `~/Code/bobnet-board-backup`, replayed through a throwaway script into a scratch repo with a bare
remote. "Compact" is the document as the broker sends it.

| | Today (2026-12-25) | A day | In a year, at that rate |
|---|---|---|---|
| `board.json`, indented | 74.7 MB | +1.74 MB | refused past 104.9 MB, around 2027-01-11 |
| The document, compact | 42.5 MB | +0.96 MB | 391 MB |
| Events | 25.3 MB, 60% | +0.66 MB | 268 MB |
| The largest table, helix's events | 19.2 MB | +0.55 MB | 219 MB |
| The largest single row | 63 KB (a session with its handoff) | | |

- **Events only get added.** Over the 28 backups no event changed or went. (One could: an event names its record as it
  is called now, so revoking a rule changes the rule's old events. The files allow for that.)
- **One file per table isn't enough:** helix's events alone would pass the limit around the end of May.

| | One file (now) | Split at 4 MB | 8 MB | 16 MB |
|---|---|---|---|---|
| Files today | 1 | 52 and `board.json` | 48 | 47 |
| Largest file | 74.7 MB | 4.0 MB | 8.0 MB | 16.0 MB |
| Added to the laptop's `.git`, an ordinary night | 7 to 9 MB | 2 to 3 MB | 4 to 5 MB | 5 to 6 MB |

At 4 MB:

- **The largest file in a year is still 4 MB.** The cut is by size, so growth makes more files, not bigger ones: about
  150 in a year.
- **A night changes 11 to 19 of 45 files:** the last file of each table that grew, and the items' files.
- **A push sends 0.2 to 1.3 MB,** against 0.1 to 0.3 MB now. The whole history packs to 7.9 MB, against 10.8 MB.
- **Past the limit:** today's board with its events repeated to 118 MB (112 MiB) gave 70 files, the largest 4.0 MB. It
  took 0.9 s to write, 1.3 s to commit and 3.0 s to read back, and came back identical.

## 1. The files

```
board.json                        the list: the document, with each table's rows replaced by its files
board/helix/events-0001.jsonl     one row per line, compact, in the export's order
board/helix/events-0002.jsonl
board/helix/items-0001.jsonl
board/_all/events-0001.jsonl      rules and events for every project
```

```json
{
  "format": "bobnet-board-files",
  "version": 1,
  "document": {
    "format": "bobnet-board", "version": 1, "exported_at": "…", "source": "…", "last_event_seq": 40704,
    "grants": { "files": [{ "file": "board/_all/grants-0001.jsonl", "sha256": "…" }] },
    "projects": [{ "key": "helix", "repos": ["…"], "events": { "files": [ … ] }, "fixes": [] }]
  }
}
```

- **What becomes files:** in the document and in each project, every list of objects that isn't empty. Everything else
  stays in `board.json`, in its place: single values, `repos`, `next`, empty lists. There is no list of table names to
  keep up, so a table added later goes into files by itself.
- **The cut:** a file ends after the row that takes it to 4,000,000 bytes or more. No file is longer than that plus one
  row. Not by month: a month's file grows with the board's pace, and this doesn't.
- **Folders** are the project's key. A key starts with a letter, so `_all` can't be one.
- **Why the list is still called `board.json`:** restoring always starts at one name, and `format` says which kind it is.

## 2. The night's run

1. Fetch and check the export, as now.
2. Split it. **Compare the new list with the last commit's** (`git show HEAD:board.json`), leaving out `exported_at`.
   Every file's checksum is in the list, so equal lists are equal boards. Equal: push and stop, as now.
   A last commit in the old form, or one that can't be read, counts as changed.
3. Empty `board/`, write the files and `board.json`.
4. `git add -A -- 'board*'`, commit with the same pattern, push. The one pattern covers the list, the files and removed
   files, and also works with no `board/` folder, where naming the folder makes git fail. I tried it.

The git helper needs two changes: `maxBuffer` of 1 GiB (the default 1 MiB can't read an old `board.json`), and a time
limit of 120 s instead of 30, since the first night sends about 6 MB.

## 3. The restore

`bobnet-supervisor board-restore --repo <path> [--ref <commit>] [--out <file>] [--post]`, built and wired like
`import-backlog`. It runs before the supervisor's config is read, and needs the broker's credentials only for `--post`.

- **It reads a commit, never the folder** (`HEAD` unless `--ref` says otherwise), so a half-written night can't be
  restored.
- **By `format`:** `bobnet-board` is an old backup, and is the document itself. `bobnet-board-files` version 1 is put
  back together. Anything else is refused, saying a newer release may have made it.
- **Complete or refused.** Each file must be there and match its checksum, and the result must pass `BoardExport`. The
  first failure is named with its file, the command exits 1, and nothing is written or posted.
- **Without `--post`** it says what it has: the commit, `exported_at`, `last_event_seq`, and each project's items and
  events. `--out` writes the document, compact.
- **`--post`** sends the whole document in one request. The broker takes it in one transaction, so it all goes in or none
  does. A project the board already has is a `409`, as today. After no answer, the same advice as `import-backlog`: post
  again, and a `409` "exists" means it went in.
- **The import's time limit** goes from 60 s to 10 minutes. 42 MB in 60 s needs 6 Mbit/s of upload.

All 28 old backups pass today's `BoardExport`, back to 2026-11-16, so every one of them can be restored.

## 4. A night that fails

| What fails | What is left | Who is told |
|---|---|---|
| Fetch, or a document that isn't an export | nothing touched | orchestrator, BOB-379's notice |
| Writing the files | some new files in the folder; the last commit is whole, and is what a restore reads | the same |
| `git add` or commit | the same; the next night compares with the commit, so it tries again even if the board is unchanged | the same |
| Push | a whole commit on this laptop; the next night's push sends it | the "only on this laptop" notice |
| The supervisor is down at 03:00, or stops during the run | as above | **nobody**: BOB-387's second criterion |

BOB-379's notice covers every failure the run can see, with no change. **It isn't in a release yet:** rc.72 was cut
before it, so it goes live with this release or one before it, and until then a failed night is only in the log. The
last row is not made worse here and is not in this build. The third row meets BOB-387's first criterion.

## 5. What stops next, and when

At +0.96 MB a day, the compact document reaches:

| Size | Around | What stops |
|---|---|---|
| 80 MB | 2027-02-02 | nothing yet, but it leaves 48 MB of the Board's 128 MB for everything else |
| 100 MB | 2027-02-23 | the import: Cloudflare's request body limit on Free and Pro |
| 128 MB | 2027-03-24 | the export, and so the backup; in practice sooner, as this is the object's whole memory |

**Sending parts is its own item, BOB-400, to be done by 2027-02-01.** It isn't cheaper now: it needs new broker routes,
and an import in parts that can't stop halfway. Nothing here is done twice, because the event files are the parts it would
send. In outline:

- **Export:** the backup asks only for events after those in its full files. That takes today's export from 42 MB to about
  17 MB plus the newest events. An old broker would ignore the question and send everything, which still works.
- **Import:** the document without its old events first, then the event files in order, and the projects appear only when
  the last is in.

## 6. Rollout

1. **Supervisor release only**, on mbp-1, the laptop that makes the backup. The release must hold 2bf7630 (BOB-379). No
   broker deploy, no config change. It works with the broker as it runs today, and the laptops can be on different
   versions.
2. **Before the first night:** run `board-restore --repo ~/Code/bobnet-board-backup` with the new release. It reads
   04ebd3c or later in the old form, which checks the way back for old backups on the real repo.
3. **The first night** always commits: `board.json` shrinks to about 18 KB, `board/` appears, about 6 MB is pushed.
4. **The next morning:** `git status -sb` shows nothing ahead of origin; `git ls-tree -r -l origin/main` shows no file
   over 5 MB; `board-restore` on `HEAD` names all five projects and the commit's event number. That is the evidence for
   both of BOB-384's criteria.
5. **The backup repo's README** says the export is in `board.json`. Whoever does step 4 changes it to name the files and
   the command, since it is what someone reads after losing the laptop.

**Going back to the older release** is safe until about 2027-01-10. It writes a whole `board.json` again, and the restore
reads that and ignores `board/`. After that date its file is over GitHub's limit. The push is refused, and so is every
later push, because the commit stays in the history. The same happens if this release is late. The way out is by hand:
take the commits that were never pushed off the branch, then run the new release.

## As built

Landed as 1725821, 023a06b and 7eabeca; reviewed in `reviews/bob384-backup-files.md`. Three things differ from the above:

1. **The import doesn't use `fetch`,** which gives up after about 300 s whatever its signal says. It uses `node:http` and
   `node:https`, so the 10 minutes hold. `import-backlog` goes the same way.
2. **The night splits the document as fetched,** not as the schema parsed it, which would drop a table this release
   doesn't know.
3. **`git add -A -f`,** so an ignore rule can't leave a file out unnoticed.

## The build: one builder session, three tasks

**1. Split and join.** New `packages/supervisor/src/board-files.ts`, with no git and no disk: a document to its list and
files, and back given a way to read a file. New `test/board-files.test.ts`.
- [ ] A document with every table filled, `_all` included, comes back with the same `JSON.stringify`, text outside ASCII
      and line breaks inside values included.
- [ ] No file is over 4,000,000 bytes plus its last row, counted in bytes, not characters.
- [ ] Adding events changes only the last events file, or adds one.
- [ ] A missing file, one cut at a line's end, one with a byte changed, and a list of another version are each refused,
      naming the file or the version.

**2. The night writes the files.** `packages/supervisor/src/board-backup.ts`, `test/board-backup.test.ts`.
- [ ] **Past 100 MiB:** a board whose compact document is over 104,857,600 bytes is committed and pushed to a bare remote.
      Every file in the remote's `HEAD` is under 5 MB, and the board read back from the remote equals the export whole.
      (Few events with long texts keep it quick; give it a long time limit.)
- [ ] The first night on a repo holding an old whole `board.json` commits the new form.
- [ ] Only `exported_at` differs: no commit, but a push. A table that shrinks or empties: its files leave the commit.
- [ ] After a failed commit, the same board the next night is committed.
- [ ] BOB-379's notice tests pass, changed only where they read `board.json` or list git's calls.

**3. The restore command.** New `packages/supervisor/src/board-restore.ts`, `bin.ts`, `importPoster`'s time limit in
`board-backup.ts`, `test/board-restore.test.ts`, `docs/board-export-v1.md`.
- [ ] **Whole:** a backup made by `BoardBackup`, posted with `--post` to a test server, arrives equal to the export.
- [ ] `--ref` to an old single-file commit in the same repo restores that board.
- [ ] A file missing from the commit, or changed in it: exit 1, the file named, no `--out` file, nothing posted.
- [ ] Half-written files in the folder change nothing.
- [ ] A `409`, and no answer, each say what to do. Without `--post` nothing is sent and no credentials are read.
- [ ] The docs show the files, the command, and how to restore on a new laptop: clone the backup repo, run it.

The broker's own import over 32 MiB is already tested (`board-scale.test.ts`), so no broker test is needed.
