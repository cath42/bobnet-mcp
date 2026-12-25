# rc.73: the nightly backup as small files, and the restore

Goes to ubu1, and to mbp-1 **in place of rc.72**. It must run on mbp-1 before January 8, 2027: about then the board's single
file passes GitHub's 100 MiB and the nightly push would be refused.

## What is in it, since rc.72

| Item | What |
|---|---|
| BOB-384 | The nightly backup writes the board as files of about 4 MB. `bobnet-supervisor board-restore` puts one back |
| BOB-379 | A failed nightly backup tells the orchestrator |
| BOB-358 | Agent SDK 0.3.353 -> 0.3.358 (Claude Code 2.1.358): lead/rc73/sdk-0.3.358.md |

mbp-1 runs rc.71, so it also gets rc.72's changes (BOB-368, BOB-369: context growth, stalled and idle, session plans).

Review: Toad, yes, no blocker or major (architecture/reviews/bob384-backup-files.md). Toad did not review the SDK pin, which came
after; it rests on lead/tools/sdk-smoke.mjs, run on mbp-1, and the tests at the land.

`release:check`: the pin was 0.3.353, behind npm's latest 0.3.358 by 5 patch versions; this release moves it to 0.3.358.

## Install (poe's)

`upgrade_supervisor` to `v2.0.0-rc.73`, ubu1 first, then mbp-1 at a gap that cuts no build. Before each restart, in the release
folder (BOB-348):
`node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-<darwin-arm64|linux-x64>@0.3.358/node_modules/@anthropic-ai/claude-agent-sdk-*/claude --version`
must print `2.1.358 (Claude Code)`.

## Checks

1. After each restart: `supervisor ready` in supervisor.log, and the dashboard shows the laptop on 2.0.0-rc.73. On ubu1, that a
   worker's sandboxed command runs: the smoke check ran on macOS only, and without the sandbox.
2. mbp-1, before the first 03:00, and again the next morning: the commands in architecture/reviews/bob384-backup-files.md,
   "The first morning", then its README for the backup repo.

## Rollback

`upgrade_supervisor` to the tag the laptop ran before. The backup may go back and forth between the two forms: Toad tried it over
8 nights, and every commit restored. A commit in the new form is restored with rc.73's `board-restore`.
