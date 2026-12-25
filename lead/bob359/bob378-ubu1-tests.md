# BOB-378: the two tests that fail on ubu1 (Popov, 2026-12-24; m_3af8a2c4)

The same two, at the same lines, in all six lands. Both in `packages/supervisor/test/upgrade.test.ts`, "bin.ts check: the preflight (AC 4)".

1. **"resolves the SDK's native claude binary, …" (line 1144).** Expected a throw, got none. Reproduced: pnpm's vitest shim
   exports `NODE_PATH` with `<root>/node_modules/.pnpm/node_modules`, where `@anthropic-ai/claude-agent-sdk-linux-x64` is
   hoisted. `createRequire(<temp sdk>).resolve` honours it and finds the real package. The test asks for the platform
   ubu1 really has; on the Mac linux-x64 isn't installed. Popov's idea: clear `NODE_PATH`, or ask for a platform that is
   never installed, as line 1146 does with freebsd. The Linux branch names two packages (glibc and musl), so keep that covered.
2. **"the real bin.ts check exits 0 on a good config, …" (line 1159).** `ok.stderr` has Node's "ExperimentalWarning: SQLite is
   an experimental feature". ubu1 runs node v24.14.0; mbp-1 v24.16.0 prints nothing. That the version is the cause is
   inferred, not shown. package.json asks for node >= 24, so both are supported.

ubu1: node v24.14.0 (nvm), pnpm 11.3.0. NODE_OPTIONS and NODE_NO_WARNINGS unset in Popov's shell; the land's own
environment wasn't seen, nor `supervisor.env`. Neither failure looks tied to git or locale.
