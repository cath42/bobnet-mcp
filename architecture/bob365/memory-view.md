# The voice tools' memory: what meeting 100 MB costs (BOB-457)

Toad, 2026-12-29, for Peach, who decides whether the aim stays. Measured on mbp-1 at v2 `495de2d`, node 24.16.

## My view

**Keep the aim of under 100 MB, and meet it with two settings in the entry that starts the program. No built file, no
change to the protocol package, no code in the program.**

- With both settings the program takes **70 to 72 MB after 141 calls**, where it takes 143 MB today (same test, same hour).
- The two settings are a smaller young heap (`--max-semi-space-size=2`) and node's compile cache (`NODE_COMPILE_CACHE`).
- Shipping built JavaScript (a) gives the same figure as the compile cache, and costs a build step in every release.
- A smaller import of the protocol (b) can't reach the aim.
- Leaving it (c) is defensible too: the cost on this Mac is small. But the settings cost almost nothing, so I wouldn't
  change the aim.

## What was measured

"After 141 calls" is `voice-program.test.ts` > "the figures" against the local broker, as in build B. "ps" is `ps -o rss=`,
Luigi's measure. "Footprint" is `footprint -p`, the memory that belongs to the program alone, which Activity Monitor shows.

| How the program is started | ps, after 141 calls | Footprint, after 141 calls | Footprint at start, 3 runs |
| --- | --- | --- | --- |
| As released: `node …/src/tools.ts` | 143 MB | 113 MB | 79 to 92 MB |
| With the compile cache | 107 MB (twice) | 80 MB | 51 to 58 MB |
| Built as one JavaScript file, everything in it | 106 MB | 79 MB | 50 to 51 MB |
| Built, own code and protocol only | 95 MB | 76 MB | 48 to 51 MB |
| With the smaller young heap only (1 MB) | 77 MB | 84 MB | not run |
| **Compile cache and smaller young heap (2 MB)** | **71 and 70 MB** | **52 and 51 MB** | not run |
| Compile cache and smaller young heap (1 MB) | 72 MB | 50 MB | not run |
| Built as one file and smaller young heap (1 MB) | 65 MB | 52 MB | 35 to 43 MB |
| node alone, doing nothing | 32 to 34 MB | 11 MB | |

**How far to trust them:**

- **Each "after 141 calls" figure is one run** (two where two are given).
- **The Mac was short of memory while I measured:** 5.3 of 6 GB of swap in use. Then macOS moves pages out and `ps` shows
  less. Luigi measured 156 MB on a quiet machine for the row where I got 143 MB. So on a quiet machine each `ps` figure is
  some 10 to 15 MB higher: **about 85 MB for the recommended row. That is my estimate, not a measurement.**
- The footprint doesn't fall when pages are moved out, so it is the steadier figure. The young-heap-only row shows it: its
  footprint is above its `ps`.
- Reads took 15 to 23 ms (median) in the one timed run with both settings, on a busy machine; 5 to 9 ms in my other runs.
  Both are far under the aim of 1 s. I didn't compare times more closely.
- The script for the "at start" figures is `architecture/spikes/bob457/measure.mjs`. For the others I changed the test for
  the run and changed it back. The built files were made with the repo's own esbuild 0.28.2, in `/tmp`.

**Where the memory goes:**

- **About 30 MB is the tool that turns TypeScript into JavaScript at start.** Node loads it for the first `.ts` file and keeps
  its memory. With the compile cache, node reads the JavaScript it made last time and doesn't load that tool. A built file
  avoids it the same way. That is why the two rows are equal.
- **About 30 MB is the young heap**, the space node keeps free for new objects. It is sized for a server, and this program
  reads a board now and then.
- About 30 MB of every `ps` figure is node's own program file. Any other node from the same install shares it, and
  Guppy's brain is one.

## (d) The two settings: what I recommend

The entry in Guppy's settings becomes (two additions to "Starting it" in the contract):

```json
{
  "command": "<the node that runs the brain, 24 or newer>",
  "args": ["--max-semi-space-size=2", "/Users/ct/.local/share/bobnet/current/packages/client/src/tools.ts", "--for", "Guppy"],
  "env": { "NODE_COMPILE_CACHE": "/Users/ct/.cache/bobnet/compile" }
}
```

**What changes:**

- Nothing in how a release is cut, installed or rolled. The path stays the same.
- The contract gets a draft 5 with this entry, and Finn changes one entry (GUP-3). I haven't asked Finn whether Guppy's
  entries take `env`. If they don't, the program would have to turn the cache on itself, which I haven't measured.
- "The figures" starts the program as the contract's entry does and prints the footprint beside `ps`: about 10 lines in
  one test file (Luigi).

**What must be kept in step:** nothing. The cache is keyed by node's version and each file's content. A new release or a new
node simply writes new entries.

**What can go wrong:**

- **The first start after each release has no cache yet.** That one process takes about 30 MB more (84 MB footprint; my
  estimate is 110 MB by `ps` on a quiet machine) until it is started again. So the aim holds from the second start after a
  release. If it must hold from the first, the upgrade's check would start the program once to fill the cache. I wouldn't
  build that now.
- **Added 2026-12-29, measured with `architecture/spikes/bob457/entry.mjs`:** node writes the cache only when the program ends. So the first
  program after a release stays large for as long as it runs, and one ended by SIGKILL leaves no cache. At its start it took 118 and 119 MB by
  `ps`, against 77 and 78 MB from the second start on: 40 MB more, not 30. The cache was 1.2 MB for each release.
- If the folder can't be written, node goes on without the cache: more memory, nothing fails. Nothing says so either.
- The folder grows by about 1.8 MB for each release. Anyone may delete it at any time.
- A smaller young heap makes node tidy up more often. For a few reads in a call that is nothing; it would matter for a
  program that works all the time.
- An entry without the settings still works, at today's 134 to 156 MB.

## (a) Shipping the program as built JavaScript

It gives 106 MB by `ps` (79 MB footprint), no better than the compile cache, and 65 MB with the smaller young heap added.
So it isn't needed for the aim. What it would cost:

- **How a release is cut:** today a release is the repo at a tag, and node runs the `.ts` files (ADR 0008 §1, ADR 0023
  "Context"). A built file must come from somewhere. Either it is built when the release is cut and committed, or it is
  built on each laptop when the release is installed.
- **Installed by `upgrade_supervisor`:** an install is `git archive` and `pnpm install --frozen-lockfile`
  (`supervisor/src/upgrade.ts:59`, `:197`). A build at install is a new step that can fail there, on each laptop, in the
  program that rolls the team's own supervisor. The supervisor that installs release N+1 is release N, so the step must work
  from an upgrader that doesn't know it (a package script that `pnpm install` runs). I haven't checked that it would.
- **Started by Guppy's entry:** the path in the contract changes (`src/tools.ts` becomes a built file), so Finn changes the
  entry anyway. A small `.ts` file at the old path that loads the built one doesn't help: running any `.ts` file loads the
  30 MB tool.
- **What must be kept in step:** the built file with the source (a test that builds and compares, if it is committed);
  esbuild as a dependency of our own, pinned (today it is there only because vitest brings it); the version, which the
  build copies into the file. And the tests run the source today: the process tests would have to run the built file too.
- **What can go wrong:** a release whose built file is older than its source, so what runs isn't what was reviewed and
  tested. Line numbers in the log that point into the built file. One more way for an upgrade to stop halfway.
- **Size:** a build script, the dependency, the test, the contract, an amendment to ADR 0008, and perhaps the upgrade.
  One build session, and a review of mine. Not small.

## (b) A smaller import of the protocol package

Each file loaded alone, footprint at start:

| Loaded | Footprint |
| --- | --- |
| node alone | 11 MB |
| `address.ts` (36 lines: the cost of running any `.ts` file) | 28 to 29 MB |
| `library.ts` | 43 to 46 MB |
| `board.ts` (which loads `library.ts`) | 53 to 62 MB |
| `frames.ts` (which loads `board.ts`) | 56 to 57 MB |
| All of `@bobnet/protocol` | 57 to 65 MB |

- The program needs `frames.ts` for its connection (`client/src/connection.ts:2-15`) and `board.ts` for the refs
  (`voice-schemas.ts:1`). Those two bring nearly all of it. Leaving out the files it doesn't need saves **0 to 8 MB**.
- More would mean splitting `board.ts`, the protocol's largest file, which the broker, the supervisor and the client all
  use. That is days of work with a risk to all three, and most of what it saves the compile cache saves already.
- **So no.**

## (c) Leaving it, and changing the aim

- The program's own memory is 113 MB today. That is 1.4% of this Mac's 8 GB.
- The Mac is short of memory already (5.3 GB of swap in use while I measured). An idle program is moved out: Guppy's
  brain had 17 MB in memory at that moment. So what 150 MB costs is mostly swap space, and a slower first answer after a
  long idle. I didn't measure that.
- It doesn't grow with the board (Luigi's two runs).
- It costs no work: BOB-449 AC 3 gets the new figure, and Finn is told 156 MB.
- A new aim would best be worded with its measure: "under 160 MB by `ps` after 141 calls", or "under 120 MB footprint".

## If the aim stays: where the work belongs

- **A small task of BOB-365 before go-live (BOB-449), not in build C.** It is: the contract's draft 5 (mine), Finn's entry
  (GUP-3), and the test's 10 lines (Luigi). No broker deploy and no release depend on it; the test change rides with any
  release.
- **BOB-457 AC 2 would then say how it is measured:** started as the contract's entry says, on the second start after a
  release, by `ps` on a quiet machine. I'd add the footprint as a second figure, because `ps` moves with how busy the Mac is.
- Finn should be told both figures: 156 MB as built, about 85 MB with the entry's two settings.

## The small open point: `unknown_ref`

It is settled already, and nothing changes. Draft 4 of the contract (`0f19581`, on v2) names `question`, `progress` and
record in the status table ("from `progress`, no such release"), and says the same under `progress`. The code agrees: those
three tools give it and no other (`client/src/voice-tools.ts:164`, `:182`, `:231-258`; `voice-schemas.ts:187`, `:196`, `:225`).
