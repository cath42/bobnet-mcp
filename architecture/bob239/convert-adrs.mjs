// BOB-239 build A: brings BobNet's ADRs 0001-0017 to the library standard's decision card (ADR 0017,
// architecture/library-standard.md "Decisions"), once. Run from the repo root on the old files:
//   node architecture/bob239/convert-adrs.mjs <from-dir> <to-dir>
// What it changes, and nothing else:
//   - front matter (status, date, decision-makers, feature), from each ADR's Status line, written below by hand;
//   - the title drops its number ("# 0007. One orchestrator" → "# One orchestrator"): the file name carries it;
//   - the sections go in the standard's order: Context, Options (the old "Alternatives"), Decision, Consequences,
//     then every other section in its old order. Each section's text is as it was.
import fs from "node:fs"; import path from "node:path";
const [from, to] = process.argv.slice(2);
const HEAD = {
  "0001": ["accepted", "2026-11-14", "[Casper, Toad]", "BOB-2"],
  "0002": ["accepted", "2026-11-14", "[Casper, Toad]", "BOB-11"],
  "0003": ["accepted", "2026-11-14", "[Casper, Toad]", "BOB-12"],
  "0004": ["accepted", "2026-11-14", "[Casper, Toad]", null],
  "0005": ["accepted", "2026-11-15", "[Toad]", "BOB-33"],
  "0006": ["accepted", "2026-11-16", "[Toad]", "BOB-9"],
  "0007": ["accepted", "2026-11-17", "[Casper, Toad]", "BOB-44"],
  "0008": ["accepted", "2026-11-20", "[Toad]", "BOB-83"],
  "0009": ["accepted", "2026-11-21", "[Toad]", "BOB-111"],
  "0010": ["accepted", "2026-11-22", "[Toad]", "BOB-6"],
  "0011": ["accepted", "2026-11-22", "[Toad]", "BOB-49"],
  "0012": ["accepted", "2026-11-22", "[Toad]", "BOB-48"],
  "0013": ["accepted", "2026-11-22", "[Toad]", "BOB-51"],
  "0014": ["accepted", "2026-11-22", "[Toad]", "BOB-121"],
  "0015": ["accepted", "2026-11-26", "[Toad]", "BOB-212"],
  "0016": ["accepted", "2026-11-26", "[Casper, Toad]", "BOB-212"],
  "0017": ["accepted", "2026-11-26", "[Casper, Toad]", "BOB-212"],
};
const OPTIONS_LEAD = "The decision below, and the other options it was weighed against:";
for (const f of fs.readdirSync(from).filter((f) => /^\d{4}-[a-z0-9-]+\.md$/.test(f)).sort()) {
  const n = f.slice(0, 4), lines = fs.readFileSync(path.join(from, f), "utf8").replace(/\n+$/, "").split("\n");
  if (lines[0].startsWith("---")) throw new Error(`${f}: already has front matter`);
  const title = lines[0].replace(/^# (ADR )?\d{4}[.:] /, "# ");
  // Split at "## " lines outside fences.
  const pre = [], sections = []; let fence = false, cur = pre;
  for (const l of lines.slice(1)) {
    if (l.startsWith("```")) fence = !fence;
    if (!fence && l.startsWith("## ")) { cur = []; sections.push({ name: l.slice(3), body: cur }); continue; }
    if (fence && l.startsWith("## ")) throw new Error(`${f}: a "## " line in a fence`);
    cur.push(l);
  }
  const take = (re) => { const i = sections.findIndex((s) => re.test(s.name)); return i < 0 ? null : sections.splice(i, 1)[0]; };
  const context = take(/^Context$/), decision = take(/^Decision$/), consequences = take(/^Consequences$/), alternatives = take(/^Alternatives( considered)?$/);
  if (!context || !decision || !consequences || !alternatives) throw new Error(`${f}: missing a section`);
  const [status, date, makers, feature] = HEAD[n];
  const out = ["---", `status: ${status}`, `date: ${date}`, `decision-makers: ${makers}`, ...(feature ? [`feature: ${feature}`] : []), "---", title, ...pre];
  const put = (name, body) => out.push(`## ${name}`, ...body);
  put("Context", context.body);
  put("Options", ["", OPTIONS_LEAD, ...alternatives.body]);
  put("Decision", decision.body);
  put("Consequences", consequences.body);
  for (const s of sections) put(s.name, s.body);
  // A section that was last before keeps no trailing blank; one moved up gets one before the next heading.
  const text = out.join("\n").replace(/([^\n])\n## /g, "$1\n\n## ").replace(/\n{3,}## /g, "\n\n## ");
  fs.writeFileSync(path.join(to, f), text.replace(/\n*$/, "\n"));
  console.log(`${f}: ${sections.length ? `kept after Consequences: ${sections.map((s) => s.name).join("; ")}` : "four sections"}`);
}
