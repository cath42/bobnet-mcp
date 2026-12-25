# Agent SDK 0.3.353 -> 0.3.358 (BOB-358)

npm's `latest` on 2026-12-25. Its bundled Claude Code is 2.1.358 (the darwin-arm64 binary says so). SDK 0.3.355 to
0.3.358 list only "parity with Claude Code"; what changed is in 0.3.354 / 2.1.354. Read as a summary of both
CHANGELOGs, not line by line. How `worker.ts` uses the SDK is in lead/rc69/sdk-0.3.353.md.

| Change | Ours | Verdict |
|---|---|---|
| The `opus` and `sonnet` aliases now mean 5.6; effort starts at medium on 5.6 | full model IDs and an effort per task | no change, except for a role that names an alias or no effort |
| Breaking: Sonnet 5.6 refuses `CLAUDE_CODE_EXTRA_BODY` with thinking off | not in our source | no change |
| `SubagentStop` hooks no longer block structured output | we use neither | no change |
| `mcp_tool` hooks may run twice | ours is a callback hook | no change |
| Fixed: a run ending before a background subagent reported; background work stopped after 10 min | workers use background work | gain |
| Fixed: exit 1, "No messages returned from query", when a usage-limit update came after the result | the usage hold | gain |
| Fixed: prompt cache misses after a restart in SDK sessions | resumed workers | gain, in tokens |
| Fixed: sandboxed commands failing to start on Linux with several sessions | ubu1 | gain |

## Tested

- `packages/supervisor` typechecks against it; the full typecheck and tests run at the land.
- `node lead/tools/sdk-smoke.mjs` (new, kept for the next move): ok on mbp-1. The version, `apiKeySource: "none"`,
  the PreToolUse hook on both calls, `canUseTool` asked for the MCP tool, an in-process tool, resume, usage, and Remote
  Control's `session_url`.

## Only seen live

Remote Control on long sessions, the sandbox (the smoke runs without it), and ubu1's Linux binary.
