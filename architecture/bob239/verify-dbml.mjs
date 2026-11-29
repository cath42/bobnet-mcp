// Run: node architecture/bob239/verify-dbml.mjs . (with @dbml/core 13.1.0 installed in /tmp/bob239-check).
// Compares library/data-model.dbml's tables and columns with the broker's migrations run in SQLite.
import fs from "node:fs"; import { DatabaseSync } from "node:sqlite"; import { createRequire } from "node:module";
const require = createRequire("/tmp/bob239-check/"); const { exporter, Parser } = require("@dbml/core");
const repo = process.argv[2], dbml = fs.readFileSync(`${repo}/library/data-model.dbml`, "utf8");
const sql = exporter.export(dbml, "postgres"); console.log("dbml2sql: ok,", sql.length, "bytes of DDL");
const db = new Parser().parse(dbml, "dbmlv2"); const model = new Map(db.schemas[0].tables.map((t) => [t.name, t.fields.map((f) => f.name)]));
const want = new Map();
for (const [file, name] of [["schema.ts", "MIGRATIONS"], ["board/schema.ts", "BOARD_MIGRATIONS"]]) {
  const src = fs.readFileSync(`${repo}/packages/broker/src/${file}`, "utf8").replace(/export function[\s\S]*$/, "").replace(/^(export )?const (BOARD_)?MIGRATIONS: readonly string\[\] =/m, "return");
  const migs = new Function(src.replace(/^\/\/.*$/gm, ""))();
  const s = new DatabaseSync(":memory:"); s.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"); for (const m of migs) s.exec(m);
  for (const { name: t } of s.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) want.set(t, s.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name));
}
let bad = 0;
for (const [t, cols] of want) { const got = model.get(t); if (!got) { console.log("missing table", t); bad++; continue; } if (got.join() !== cols.join()) { console.log(t, "\n  store:", cols.join(), "\n  dbml: ", got.join()); bad++; } }
for (const t of model.keys()) if (!want.has(t)) { console.log("not in the store:", t); bad++; }
console.log(`${want.size} tables in the store, ${model.size} in the DBML, ${bad} differences`);
