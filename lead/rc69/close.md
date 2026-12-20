# rc.69 close (Mario w_0fb66e93, 2026-12-20)

**Tag:** `v2.0.0-rc.69` on 4d35909, pushed; v2 is c4d0436..4d35909. Nothing is installed: no install,
restart or broker deploy was done.

## What changed

| Item | Commits | What |
|---|---|---|
| BOB-352 (bug) crash fix | 3e6fc09, f60419a, 94397d0 | Client: ready only while its socket is still current; registrations restored together (not 15 s per peer in series); a send with no open socket rejects "disconnected" instead of throwing (the null-`send` flood and the DOMException code 11). Supervisor: `errorCode()` reads only string codes; the outbox flush catches; an unhandled rejection is logged, not fatal; shutdown always exits (hard exit at 40 s). |
| BOB-354 crash notice | 79409f3, f60419a, 4f4a3e5 | A pid file left behind = the last run ended without its shutdown; an uncaught exception is audited as `crash` first. A start that finds workers it ended queues one message to the laptop's orchestrator (poe on mbp-1): when, the crash's error (withheld if it looks like a credential), the leads and workers lost. Planned restarts: none. Crash loop: one per 30 min, the held ones told after. |
| BOB-353 SDK | 973fcef | `@anthropic-ai/claude-agent-sdk` 0.3.312 -> 0.3.353 (bundled Claude Code 2.1.353). `pnpm release:check` reports pin drift, never blocks; in lead/CLAUDE.md's release steps. Changelog read: lead/rc69/sdk-0.3.353.md. |
| Review | e03a856 | Toad's review architecture/reviews/rc69-bob352-354.md (+ ADR 0002 §3 amended for BOB-347). |

Cause of the 06:49Z crash and of today's 14:19-14:23Z "not connected": lead/rc69/opened.md.

`release:check` at this release: "0.3.353 is npm's latest".

## Tested, and how

- Land on mbp-1: `pnpm -r typecheck` and `pnpm -r test`, all packages, passed (run under helix-heavy.lock).
- Regression tests that fail on rc.68's code: client `connection.test.ts` "dropped while restoring
  registrations" (rc.68 said ready on no socket); supervisor `board-service.test.ts` BOB-352 (rc.68 hits
  the exact `code?.slice is not a function` as an unhandled rejection).
- BOB-354: 7 tests in `supervisor.test.ts` (notice with crash and lost; no crash recorded; planned restart
  and no-loss restart silent; crash loop one notice + count; held notice told by the timer; failed start
  after the orphan pass; failed start before it).
- SDK: typecheck against 0.3.353; a live SDK session outside any supervisor (scratch cwd): hook arrays,
  canUseTool, an in-process MCP tool, resume, usage fields, `apiKeySource: "none"`, Remote Control
  `session_url`.
- Review: Toad (opus), then a re-check: no blocker; majors M1-M3 closed; n1, n2 fixed after; m4 -> BOB-355,
  m6 -> BOB-356.

## Untested until live

- bin.ts's process paths have no automated test: the pid-file "unclean" read, the `crash` record on an
  uncaught exception, the carry-on after an unhandled rejection, the 40 s hard exit, failed start/listen.
  The crash notice end to end is seen only on a real crash.
- Workers on Claude Code 2.1.353: whether Casper's "older Claude Code" notices stop; Remote Control on long
  worker and lead sessions; how often the SDK's new Bash routing (`$`, brackets, comments, newlines go to
  canUseTool) sends auto-mode workers' commands to the policy and on to orchestrators. The live policy
  can't be read from a worker; poe could put a `$(...)` and a heredoc command through it first.
- Concurrent re-registration against the real broker under load (the broker's register is synchronous, so
  Toad judged it safe).

## Install (poe's; nothing done here)

Both laptops, by `upgrade_supervisor` to `v2.0.0-rc.69` (from rc.42 on, poe rolls it), with leads'
handoffs written first (`restart: now`; a live lead holds `when_idle`).

- **mbp-1** (rc.68 -> rc.69).
- **ubu1** (rc.67 -> rc.69): also brings rc.68's BOB-350 (cleanup keeps services/maps/maps' pipeline).

After each install, before the restart, check the SDK's platform binary came down (BOB-348: a timed-out
download drops it silently): in the release folder,
`node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-<darwin-arm64|linux-x64>@0.3.353/node_modules/@anthropic-ai/claude-agent-sdk-*/claude --version`
must print `2.1.353 (Claude Code)`.

After the restart:
- supervisor.log: `supervisor ready`, no `re-register failed … reading 'send'`.
- A new worker's log `init` line: `claude_code_version` 2.1.353; Remote Control URL present.
- Any `unhandled rejection; carrying on` line is a bug to file (BOB-355 will show them on the dashboard).
- A planned restart must not send poe a crash notice. One that says "no crash was recorded" right after a
  planned restart means launchd SIGKILLed a shutdown past 20 s: BOB-356 (ExitTimeOut).

## Rollback

`upgrade_supervisor` back to `v2.0.0-rc.68` (mbp-1) or `v2.0.0-rc.67` (ubu1). No schema change: rc.69 adds
only audit actions (`supervisor:start`, `crash`, `crash:read`, `crash:notice`, `crash:untold`), which older
releases ignore. The SDK goes back with the release folder.

## Broker

No deploy needed: no broker source changed (only its e2e test shim). The client fix reaches interactive
sessions when they run the rc.69 client (after the install and their own restart).

## Board

BOB-352 (bug, production): fix landed (`Fixes: BOB-352` on 3e6fc09, f60419a); Peach checks "It no longer
happens" once rc.69 is live. BOB-353, BOB-354: built and landed, for Peach's acceptance. New: BOB-355, BOB-356.
All were captured into triage (Mario can't create backlog items directly).
