# BOB-379: the board's export and import past 32 MiB, and the notice when a backup fails

Toad, 2026-12-25. Commit da616e5, on 10ab55c. Line numbers are at da616e5.

- **Broker deploy: yes.**
- **Next supervisor release: yes.** It carries the notice; until it runs, a failed night still tells no one.
- **Findings:** no blocker, no major in this commit, four minors. One larger thing it doesn't cause, filed as BOB-384:
  the backup file passes GitHub's size limit around mid-January.

The yes covers the landed commit if its `packages/broker/src`, `packages/protocol/src` and `packages/supervisor/src` are
the same as at da616e5. origin/v2 (68cf409) has only documents and rc.72's version numbers since 10ab55c.

## Findings

**m1 (minor): a night whose commit fails can be followed by a silent one.** `supervisor/src/board-backup.ts:78, 83`.
- `board.json` is written before the commit, and the next night compares the board with that file, not with the last
  commit. I ran it: a failed commit, then the same board, gave "unchanged", no commit and no notice.
- It was so before this commit, and it needs a board with no event for a day.
- Change: compare with `HEAD`'s file, or commit when git says the file differs.

**m2 (minor): a large body now lands in the Board's memory, with no limit of ours.** `broker/src/index.ts:67`,
`board/document.ts:92`.
- Before, RPC refused anything over 32 MiB. Now a body up to Cloudflare's own limit reaches the one object that holds
  every project's board. If that ran out of memory, the Board would restart; nothing half-written would stay.
- Only the owner or a laptop can send one.
- Change: count the bytes as they arrive and refuse past a set size, say 80 MiB, as `invalid`.

**m3 (minor): a table added later is read whole until someone lists it.** `board/document.ts:221`.
- The result is right, but the memory isn't: that table is held as bytes, text and objects at once.
- Change: a test that every list of rows in `BoardExportV1` is in `BOARD_TABLES` or `PROJECT_TABLES`.

**m4 (minor): a skipped night isn't a failed one.** If the supervisor is down at 03:00 and starts later, that night is
never tried and nobody is told. `board-backup.ts`, `start()`. A check at start for a last backup older than a day or two
would cover it.

**BOB-384 (not from this commit): the next limit is GitHub's.**
- `board.json` was 60.8 MB on 2026-12-17, growing about 1.5 MB a day since the start of December. GitHub
  [blocks files over 100 MiB](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).
  At that rate it gets there around mid-January, and the push fails. With this commit, the orchestrator is told.
- The compact document gets to 100 MB around the start of March. That is Cloudflare's
  [request body limit](https://developers.cloudflare.com/workers/platform/limits/) on Free and Pro, and close to the
  128 MB object.
- One row per line in the file buys until about March. The lasting answer is to split the history out.

## 1. Fit for a deploy

I ran the last backup (2026-12-17, 33.2 MiB, 4 projects, 32,253 project events) through the old and the new code inside
workerd.

| Question | Result |
|---|---|
| Export, new against old | the same text but for `exported_at`: as the owner, as a laptop that reads all, and as two that read nothing |
| Import, new against old | the same reply and the same board |
| Two imports of it at once | one 200, one 409 that names the project; nothing twice |
| The Board killed while an export is on its way | the reader gets an error, "ReadableStream received over RPC disconnected prematurely" |
| An import whose sender breaks off | 400 "The body is not JSON"; its transaction never starts |
| Time on this laptop | export 1.1 s, as before; the two imports 4.4 s together |

- **One moment.** `documentBytes` never waits, so nothing else runs on the board while it reads.
- **Never a part that looks whole.** A failure while making it is a 500. One after that breaks the stream, and a cut
  document isn't JSON anyway: its last byte closes it.
- **Identity, rights and refusals** are as before, and the rights checks run inside the transaction. The headers are the
  same, `no-store` included.
- No migration, and the route is the same, so today's supervisor can back up as soon as the broker is deployed.

## 2. The JSON reader

Right, for what it is asked to do.

- **Fuzzed** against `JSON.parse` and the old schema check: 12,000 damaged documents (cut, bytes removed, changed,
  inserted, stretches repeated), compact and indented, in random pieces. The same answer every time: the same document,
  or the same refusal with the same text.
- **By hand, the same as before:** a byte order mark at the start, escaped key names, a repeated key (the last wins),
  `__proto__`, half a surrogate pair, 200,000 nested lists, brackets and backslashes in text.
- **Two differences, both harmless.** A byte order mark in front of a value inside the document is let through. A
  repeated table is refused if its first copy has a bad row, though the last would win.
- **A later key or table:** one the schema doesn't know is dropped, as before. One it does know works before it is
  listed (m3).

## 3. Memory

It fits today, with room. My figures, in Node, sampled after a forced collection while the SQL ran, for the 33.2 MiB
document: export 33.3 MiB, import 33.7 MiB. The builder's are 33.7 and 37.6, for a 33.3 MiB one.

- Both grow with the document, about one for one. Today's board is near 40 MiB if it kept growing as it did, which leaves
  over 80 for everything else.
- An export and an import at once add up, as do two exports. A slow reader keeps an export's bytes until it is done.
- **Not measured:** SQLite's own memory and the limit itself. Nothing local enforces 128 MB, so production's first export
  is the real test. The import's size is untested there.

## 4. Can anything get in while the import waits for its body?

Yes, and it can't do harm. Other writes, and another import, may run while the body arrives. But every check against the
board, "refuses a project that exists" among them, is inside `transactionSync` with the inserts (`board/board.ts:115`),
and nothing can run during that. The two imports at once above show it.

## 5. The notice

- One message per failed night, for a failed fetch, parse, write, commit or push. It says why and gives the last good
  date. A remote's credential is cut out.
- **It can't stop the next night.** A notice that throws is caught, and one the broker can't take waits in the outbox.
  The next night is set whatever `run()` did. The commit's test covers two nights.
- It goes to the laptop's `orchestrator` in the supervisor's config. I may not read that file, so please confirm that
  it is poe on mbp-1.

**The BOB-370 timing check:** no objection to reading more often, as long as the limit stays 250 ms on the fastest read.

## Tests run

At da616e5, in a scratch copy: six broker files (scale, export, rulings, library, status, efficiency), 72 passed, the
BOB-370 check among them; `board-backup.test.ts`, 13 passed; typecheck of broker and supervisor. The land runs the rest.
The comparisons, the fuzzing and the memory figures are from scripts of mine, not in the repo.

## After the deploy

Note the running version's id first, for the rollback.

1. `wrangler deployments list` shows the new version, and mbp-1 and ubu1 are back on the dashboard.
2. `GET /v1/board/export` as mbp-1 or the owner, saved to a file **outside any repo**:
   - 200, and over 32 MiB;
   - parses as JSON, `format` "bobnet-board", `version` 1;
   - all four projects are there: athletic, bobnet, helix, vitals;
   - BOB-384 is among bobnet's items, and `last_event_seq` is at least 40562, its event. Then delete the file.
3. The Worker's log for that request: no "board export error", no "exceeded its memory limit", and its CPU time well
   under 30 s.
4. Do 2 a second time straight away, then open the Overview. Both work, so the first left nothing behind.
5. After the next 03:00: a new commit in `~/Code/bobnet-board-backup`, "4 projects through event …", and
   `git status -sb` there shows nothing ahead of origin. **Look by hand every morning until the supervisor release runs.**

**The way in, short of an import:** POST the body `{` to `/v1/board/import`. It must answer 400 "The body is not JSON". It
can't write anything. It shows the route and the stream, not the size. I'd leave the size untested on the live board.

Close BOB-379 only after 2 and 5. Its criterion 2 is live only with the supervisor release.

## Rollback

`wrangler rollback` to the version noted. No data step. The export goes back to answering 500. Go back if the laptops
don't return, or if 4 shows the Board restarting; a failed export alone is no worse than today.
