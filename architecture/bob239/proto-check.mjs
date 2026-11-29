// Run from packages/protocol (for zod): node ../../architecture/bob239/proto-check.mjs <repo>.
// Runs the protocol's checkLibrary (what the supervisor sends as problems) over a repo's library/.
import fs from "node:fs"; import path from "node:path";
const repo = process.argv[2]; const { checkLibrary } = await import(path.join(repo, "packages/protocol/src/library.ts"));
const walk = (d) => fs.readdirSync(path.join(repo, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]);
const entries = walk("library").map((p) => { const text = fs.readFileSync(path.join(repo, p), "utf8"); return { path: p, text, bytes: Buffer.byteLength(text) }; });
const { files, problems } = checkLibrary(entries);
console.log(`protocol checkLibrary: ${files.length} files, ${problems.length} problems`); for (const p of problems) console.log(p);
