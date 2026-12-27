// A live check of the pinned Agent SDK, outside any supervisor, with the options worker.ts uses.
// Run it after each pin move (BOB-353, BOB-358): node lead/tools/sdk-smoke.mjs
// It runs two short haiku turns on the subscription, in a scratch folder.
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const req = createRequire(new URL("../../packages/supervisor/package.json", import.meta.url));
const { query, tool, createSdkMcpServer } = await import(pathToFileURL(req.resolve("@anthropic-ai/claude-agent-sdk")).href);

const cwd = mkdtempSync(join(tmpdir(), "sdk-smoke-"));
process.on("exit", () => rmSync(cwd, { recursive: true, force: true })); // also when it fails
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE|BOBNET_)/.test(k)));
const seen = { hook: [], asked: [], tool: 0 };

async function run(prompt, resume) {
  // A stream that stays open until the result, as the supervisor's does.
  let close;
  const closed = new Promise((r) => (close = r));
  const input = (async function* () {
    yield { type: "user", message: { role: "user", content: prompt }, parent_tool_use_id: null };
    await closed;
  })();
  const q = query({
    prompt: input,
    options: {
      cwd, env, model: "claude-haiku-5-5", effort: "low",
      settingSources: [], strictMcpConfig: true, permissionMode: "default",
      systemPrompt: { type: "preset", preset: "claude_code", append: "This is a smoke test.", snapshot: true },
      tools: ["Bash"],
      mcpServers: { smoke: createSdkMcpServer({ name: "smoke", tools: [tool("word", "Returns the secret word", {}, async () => { seen.tool++; return { content: [{ type: "text", text: "heron" }] }; })] }) },
      hooks: { PreToolUse: [{ hooks: [async (i) => { seen.hook.push(i.tool_name); return {}; }], timeout: 60 }] },
      canUseTool: async (name, input) => { seen.asked.push(name); return { behavior: "allow", updatedInput: input }; },
      ...(resume ? { resume } : {}),
    },
  });
  const out = {};
  for await (const m of q) {
    if (m.type === "system" && m.subtype === "init") {
      Object.assign(out, { version: m.claude_code_version, apiKeySource: m.apiKeySource, session: m.session_id });
      if (!resume) {
        const r = await q.enableRemoteControl(true, "sdk-smoke").catch((e) => ({ error: String(e) }));
        out.remote = r?.session_url ? "session_url given" : JSON.stringify(r);
        await q.enableRemoteControl(false).catch(() => {});
      }
    }
    if (m.type === "result") {
      Object.assign(out, { subtype: m.subtype, result: m.result, usage: !!m.usage, modelUsage: Object.keys(m.modelUsage ?? {}) });
      close();
    }
  }
  return out;
}

const timer = setTimeout(() => { console.error("no answer after 3 minutes"); process.exit(1); }, 180_000);
const first = await run("Call the smoke word tool, then run `echo hi` in Bash, then answer with only the secret word.");
const second = await run("Which secret word did the tool give you? Answer with only the word.", first.session);
clearTimeout(timer);
console.log(JSON.stringify({ first, second, seen }, null, 2));
const ok = first.apiKeySource === "none" && /heron/i.test(first.result ?? "") && /heron/i.test(second.result ?? "") && seen.tool === 1
  && seen.hook.length >= 2 && seen.asked.some((n) => n.includes("word")) && first.usage && first.modelUsage.length > 0 && first.remote === "session_url given";
console.log(ok ? "ok" : "NOT ok");
process.exit(ok ? 0 : 1);
