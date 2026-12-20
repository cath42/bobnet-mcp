#!/usr/bin/env node
// A release's report (BOB-353): whether the supervisor's Agent SDK pin is behind npm's latest. The SDK
// carries the Claude Code every worker runs, so a stale pin runs them on an old one. It reports; it never
// fails a release (exit 0 whatever it finds, or if npm can't be asked).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const SDK = "@anthropic-ai/claude-agent-sdk";
const pkg = JSON.parse(readFileSync(new URL("../packages/supervisor/package.json", import.meta.url), "utf8"));
const pinned = pkg.dependencies?.[SDK];

let latest = null;
try {
  latest = execFileSync("npm", ["view", SDK, "version"], { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch (err) {
  console.log(`release check: couldn't ask npm for ${SDK}'s latest (${err.message.split("\n")[0]}); pinned ${pinned}`);
  process.exit(0);
}

const parts = (v) => v.replace(/^[^\d]*/, "").split(/[.-]/).slice(0, 3).map(Number);
const behind = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

if (!pinned) console.log(`release check: packages/supervisor doesn't depend on ${SDK}`);
else if (!/^\d+\.\d+\.\d+$/.test(pinned)) console.log(`release check: ${SDK} is "${pinned}", not an exact pin; npm's latest is ${latest}`);
else if (behind(pinned, latest)) {
  const [, , p] = parts(pinned);
  const [, , l] = parts(latest);
  const gap = parts(pinned)[1] === parts(latest)[1] ? ` (${l - p} patch versions)` : "";
  console.log(`release check: ${SDK} is pinned at ${pinned}, behind npm's latest ${latest}${gap}. Workers run the Claude Code it bundles: read its CHANGELOG and move the pin.`);
} else console.log(`release check: ${SDK} ${pinned} is npm's latest`);
