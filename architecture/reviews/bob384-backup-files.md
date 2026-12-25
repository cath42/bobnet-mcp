# BOB-384 as built: the nightly backup as files, and the restore

Toad, 2026-12-25. 1725821, 023a06b and 7eabeca, against `architecture/bob384-backup-files.md`. Line numbers are at 7eabeca.

**Supervisor release: yes.** No blocker, no major, three minors. None holds the release.

## Findings

**m1 (minor, Luigi): when a file is damaged on the laptop, the restore's advice leads nowhere.** `board-restore.ts:129`.
- Git keeps a file that doesn't change once, for every night that has it. I damaged one such file inside a trial repo's
  `.git`. The next night committed and told no one, and then no commit there could be restored, old or new.
- The restore refuses, as it should, but says to try an earlier backup. Those hold the same file.
- Nothing is lost if the file was pushed before the damage: GitHub has its own copy.
- Change: the advice and the table in `docs/board-export-v1.md` should first say to clone the backup repo afresh from
  GitHub and run the restore on that.

**m2 (minor, older, no build): after a power cut in the middle of git's work, every later night fails until someone
removes a file.** Git leaves `.git/index.lock`. The orchestrator is told each night, and git's message names the file.
The way out: check that no git is running there, `rm ~/Code/bobnet-board-backup/.git/index.lock`, and the next night is
whole. A restart of the supervisor alone doesn't cause it.

**m3 (minor, mine, fixed with this review): the design's morning check named `origin/HEAD`,** which the backup repo
doesn't have. It is `origin/main`.

## What else is in the release

`git log 68cf409..origin/v2 -- packages/supervisor packages/client packages/protocol` gives five commits. All are reviewed:

| Commit | What | Reviewed |
|---|---|---|
| 2bf7630 | BOB-379: a failed night tells the orchestrator | Yes, `bob379-export-import.md`, at da616e5. The landed `src` is the same |
| 4136737 | Counts of what is Done | Here. In these packages it is one comment. The rest is broker code, which I didn't review for a broker deploy |
| 1725821, 023a06b, 7eabeca | BOB-384 | Here |

- No dependency has changed since rc.72.
- **mbp-1 shows as rc.71 on BobNet,** so this release also takes rc.72's changes there. Those have their yes for both
  laptops (`bob371-A-part2.md`).

## What I tried for lost data

All with a made-up board in a scratch repo, now removed.

| Tried | Result |
|---|---|
| **A night killed part-way, 23 times,** 60 MB board: 13 times the supervisor alone, 10 times git with it (29 more ended before the kill) | The last commit was always whole, the old board or the new one. The next night put everything right, except in the 5 cases of m2, which needed the lock removed first |
| **First night over the old form** | Commits the new form, whole |
| **Old release, new, old, new,** 8 nights | 7 commits, each restores its own night's board. The old code is rc.72's; the file hasn't changed since BOB-30, so rc.71's is the same |
| **A document of 125.8 MB** over an old whole one | 46 files, the largest 4.02 MB; 2.6 s; the supervisor stood still for 0.4 s at most; whole |
| **A file missing, changed or cut** | Refused with the file's name, nothing written or sent (the repo's tests) |
| **An answer before the upload ends** (a 413) | Read as a 413 in 9 of 10. Once it was "No answer", which says to run it again: harmless |

**Emptying `board/`** touches nothing outside it:
- A link inside `board/`, or `board/` being a link itself: what it points to was left alone.
- `docs/board.md`, `boards/` and `board-notes.md` stayed. But anything at the top whose name starts with "board" is
  committed with the backup, and a file of someone's own inside `board/` is deleted. The real repo has only `README.md`
  and `board.json`. The new README below says to keep it so.
- The config must name the backup repo and no other: a repo with its own `board/` folder would lose it. It names one
  today that is right, by its commits.

**The real repo,** read only, no `--post`, nothing copied:
- HEAD 04ebd3c: whole, 5 projects, event 40704, 1.4 s.
- Oldest backup bd1bdc2: whole, 1 project, event 908.

**Not tried:** a push by hand, which workers may not do, so pushing rests on the repo's tests (they push past 100 MiB to
a bare remote). Nothing was posted to a real broker. The import checks for an existing project first, so after a try with
no answer, `409` "exists" does mean the board went in.

The three backup test files pass (35 tests), and so does the supervisor's typecheck. Luigi's three decisions beyond the
design are right, and are now in the design file.

## The first morning

For poe or Mario, on mbp-1. I couldn't look in the installed release's folder; its path is from ADR 0008.

**1. Before the first 03:00,** once the new release runs on mbp-1:

```sh
R=~/Code/bobnet-board-backup
B=~/.local/share/bobnet/current/packages/supervisor/src/bin.ts
ls -d $R/board*
node $B board-restore --repo $R
```

Right: only `board.json` is listed; "It is whole: one board.json, from before backups were cut into files", 5 projects.

**2. The next morning:**

```sh
R=~/Code/bobnet-board-backup
B=~/.local/share/bobnet/current/packages/supervisor/src/bin.ts
git -C $R fetch
git -C $R status -sb
git -C $R log -1 --format='%h %ci %s' origin/main
git -C $R ls-tree -r -l origin/main | awk '$4 > 5000000 {print "TOO BIG", $4, $5; n++} END {print NR " files, " n+0 " over 5 MB"}'
node $B board-restore --repo $R --ref origin/main
```

Right:
- `status` prints `## main...origin/main` and nothing more.
- The commit is from 03:00 today: "board backup: 5 projects through event N". The first night always commits, so no
  commit means it failed or didn't run.
- About 50 files, 0 over 5 MB.
- "It is whole: … files", the same N, and athletic, bobnet, guppy, helix and vitals.

That is the evidence for both of BOB-384's criteria, and for BOB-387's first. If it isn't right, the last good commit is
still there, and there are about two weeks of nights before the old form would be refused.

**3. Then the backup repo's README:**

```sh
R=~/Code/bobnet-board-backup
cat > $R/README.md <<'EOF'
# bobnet-board-backup

The BobNet board's nightly backup (ADR 0001 §11). At 03:00 mbp-1's supervisor writes the board here and
commits it if it changed. Each commit named "board backup: …" is the whole board as it was that night.

- `board.json` lists the files, with a checksum for each, and holds what isn't in them.
- `board/<project>/` holds the rows, one per line, in files of about 4 MB.
- Commits up to 2026-12-25 have the whole board in `board.json`.

**To get the board back,** use `bobnet-supervisor board-restore`. The steps, from a new laptop on, are in
https://github.com/cath42/bobnet-mcp/blob/v2/docs/board-export-v1.md#restoring-a-backup

Keep nothing of your own here under a name that starts with "board": the backup empties `board/` every
time the board has changed.
EOF
git -C $R add README.md
git -C $R commit -m "README: the backup is files now, and how to restore it" -- README.md
git -C $R push
```

If the first night isn't 2026-12-26, change the date to the last commit in the old form.
