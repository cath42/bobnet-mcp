# Agent SDK 0.3.312 -> 0.3.353 (BOB-353)

npm `latest` and `next` were both 0.3.353 on 2026-12-20. Its bundled Claude Code is 2.1.353 (checked:
the darwin-arm64 binary says `2.1.353 (Claude Code)`). The MCP SDK peer is still v1 (`^1.29.0`).
CHANGELOG read from anthropics/claude-agent-sdk-typescript, sections 0.3.313 to 0.3.353.

## Changes that touch how the supervisor uses the SDK (worker.ts `start()`, worker-tools, lead-tools)

| Change | Ours | Verdict |
|---|---|---|
| Breaking: read-only or `acceptEdits` Bash with `$`, brackets, comments, assignments, newlines or non-ASCII goes to `canUseTool` | workers have `canUseTool` (the policy) | more calls may reach the policy; an unknown one escalates. **Watch live** (orchestrator approvals, tokens) |
| `acceptEdits` no longer covers `mv`; read-only git in a repo outside the cwd goes through permissions | same | same as above |
| Sandbox: `autoAllowBashIfSandboxed` no longer defaults on | we set `false` already | no change |
| Sandbox: inline `filesystem.disabled` / `allowRead` inside `denyRead` | we use neither | no change |
| Breaking: hooks must be arrays; options must be serialisable | `PreToolUse: [{ hooks: [fn], timeout }]` | fine; verified live |
| Breaking: `mcpServersDelivery` defaults to `initialize` (needs Claude Code >= 2.1.326) | the SDK runs its own bundled 2.1.353 | fine (if the platform binary is missing, see BOB-348) |
| SDK MCP servers inside an agent's `mcpServers` ignored | ours are top-level | no change |
| `CLAUDE_CONFIG_DIR` + `settingSources` without `user` refuse other sessions' messages | we pass `user` | no change |
| `assistant`/`compact_boundary` in the prompt stream deprecated | we stream only `user` messages (worker.ts:79) | no change |
| `setPermissionMode()` resolves `{ mode }` | not used | no change |
| Deprecated: MCP SDK v1 peer, replaced by v2 in a later 0.3.x | `createSdkMcpServer`/`tool` in worker-tools.ts, lead-tools.ts | **next bump**: read that release's migration; `createSdkMcpServer({ name, tools })` and `tool()` keep their arguments |
| Fixes: resume losing earlier turns, Remote Control uploads, `interrupt()` with a running Bash | all used | gains |

`enableRemoteControl` (undocumented, worker.ts:524) is still in `sdk.mjs`.

## Tested

- `pnpm -r typecheck` against 0.3.353: clean.
- Live smoke, outside any supervisor (`/tmp/sdk-smoke/smoke.mjs`, haiku, scratch cwd): init says
  Claude Code 2.1.353 and `apiKeySource: "none"` (the billing guard's value); a PreToolUse hook array
  saw both calls; `canUseTool` was asked for the SDK MCP tool; an in-process `createSdkMcpServer` tool
  answered; `resume` of the session remembered its answer; result messages carry `usage` and
  `modelUsage`; `enableRemoteControl(true, name)` returned a `session_url`, then turned off.

## Only seen live

- Whether Casper's "some messages aren't shown on an older Claude Code" notices stop (they come from
  claude.ai seeing the workers' 2.1.312; the pin is the likely cause, not proven).
- Remote Control on long worker and lead sessions, as Casper uses it.
- How often the new Bash routing sends auto-mode workers' commands to the policy and on to orchestrators.
- `rate_limit_event` under a real usage limit (types unchanged; no limit was hit here).
