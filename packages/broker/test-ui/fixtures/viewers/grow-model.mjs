// BOB-341: helix's data model at 8.0.0's size, grown from its real 7.8.0 file (helix-7.8.0.dbml, helix library/
// data-model.dbml at 5b7bbe2a0: 60 tables, 1,236 columns, 142 refs, no ''' notes), to Bill's (helix) sizing of 8.0.0:
// ~70 tables, ~1,300 columns, ~150 refs, 7 TableGroups, ~160 KB, and a multi-line ''' note (3 to 8 lines) on every
// table. double() is twice that, for margin. Deterministic: the same file every run.

/** The file's top-level blocks: [{head, text}], each from its first line to its closing brace, with what is between. */
function blocks(dbml) {
  const out = [];
  const re = /^(Table|TableGroup|DiagramView|Project|Enum|Ref)\b[^\n]*\{[\s\S]*?\n\}\n?/gm;
  let at = 0, m;
  while ((m = re.exec(dbml))) {
    if (m.index > at) out.push({ head: null, text: dbml.slice(at, m.index) });
    out.push({ head: m[1], text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < dbml.length) out.push({ head: null, text: dbml.slice(at) });
  return out;
}
const nameOf = (table) => table.match(/^Table "([^"]+)"/)[1];
const columnsOf = (table) => table.split("\n").filter((l) => /^ {2}"/.test(l));

/** A table's one-line note as a ''' note of 3 to 8 lines (by its name), its sentences wrapped and the rest said again. */
function multiline(table, i) {
  return table.replace(/^ {2}Note: '((?:[^'\\]|\\.)*)'$/m, (_, note) => {
    const text = note.replace(/\\'/g, "'");
    const want = 3 + (i % 6);
    const lines = text.split(/(?<=\.) /).filter(Boolean);
    while (lines.length < want) lines.push(`Line ${lines.length + 1} of the note: ${text.slice(0, 120)}`);
    return `  Note: '''\n${lines.slice(0, Math.max(want, Math.min(lines.length, 8))).map((l) => `    ${l}`).join("\n")}\n  '''`;
  });
}

/** A new table copied from `table`: `n` of its columns, renamed, with a ref back to the table it came from. */
function copyOf(table, name, n) {
  const from = nameOf(table);
  const pk = columnsOf(table).find((l) => /\[pk/.test(l)) ?? columnsOf(table)[0];
  const pkName = pk.match(/^ {2}"([^"]+)"/)[1];
  const cols = columnsOf(table).filter((l) => l !== pk && !/ref:/.test(l)).slice(0, n - 2);
  return [`Table "${name}" {`, `  "${name.toLowerCase()}_id" bigint [pk]`,
    `  "${from.toLowerCase()}_id" bigint [not null, note: 'The ${from} this one belongs to.', ref: > "${from}"."${pkName}"]`,
    ...cols, "  Note: '''", "    Owner: grown.", `    A table 8.0.0 adds, shaped like ${from}.`, `    Its columns are the first of ${from}'s.`, "  '''", "}", ""].join("\n");
}

const GROUPS = 7;

/** The grown model: `extra` new tables, every table's note multi-line, its tables in 7 TableGroups, about `bytes`. */
export function grow8(dbml, { extra = 10, cols = 7, bytes = 160_000 } = {}) {
  const parts = blocks(dbml);
  const tables = parts.filter((p) => p.head === "Table");
  tables.forEach((p, i) => (p.text = multiline(p.text, i)));
  // Each new table after the one it is shaped like, so the domains stay together.
  const added = [];
  for (let k = 0; k < extra; k++) {
    const src = tables[(k * 7) % tables.length];
    const name = `${nameOf(src.text)}_V8_${k + 1}`;
    added.push({ after: src, block: { head: "Table", text: copyOf(src.text, name, cols) } });
  }
  for (const { after, block } of added) parts.splice(parts.indexOf(after) + 1, 0, block);
  // To reach the size: each table's note's last line goes on with what its first line says, as longer notes would.
  const grown = parts.filter((x) => x.head === "Table"), have = parts.reduce((k, p) => k + Buffer.byteLength(p.text), 0);
  const each = Math.max(0, Math.floor((bytes - have - 2_000) / grown.length));
  for (const p of grown) {
    const first = p.text.match(/Note: '''\n {4}([^\n]*)/)[1];
    let more = "";
    while (more.length < each) more += ` More on it: ${first}`;
    p.text = p.text.replace(/\n( {2}'''\n\})/, (_, end) => `${more.slice(0, each)}\n${end}`);
  }
  const all = parts.filter((p) => p.head === "Table").map((p) => nameOf(p.text));
  const per = Math.ceil(all.length / GROUPS);
  const groups = Array.from({ length: GROUPS }, (_, g) => all.slice(g * per, (g + 1) * per))
    .map((names, g) => `TableGroup grown_${g + 1} {\n${names.map((n) => `  "${n}"`).join("\n")}\n}\n`);
  return parts.map((p) => p.text).join("") + "\n" + groups.join("\n");
}

/** Twice the model: every table again under a new name, its refs to the copies, and twice the TableGroups. */
export function double(dbml) {
  const parts = blocks(dbml);
  const names = parts.filter((p) => p.head === "Table").map((p) => nameOf(p.text));
  const rename = (s) => s.replace(/"([A-Z][A-Z0-9_]*)"/g, (m, n) => (names.includes(n) ? `"${n}_X2"` : m));
  const copies = parts.filter((p) => p.head === "Table" || p.head === "TableGroup")
    .map((p) => (p.head === "TableGroup" ? rename(p.text).replace(/^TableGroup (\w+)/, "TableGroup $1_x2") : rename(p.text)));
  return dbml + "\n" + copies.join("\n");
}

/** How big it is: tables, columns, refs, TableGroups, ''' notes and bytes. */
export function measure(dbml) {
  const parts = blocks(dbml);
  const tables = parts.filter((p) => p.head === "Table");
  return {
    tables: tables.length,
    columns: tables.reduce((k, p) => k + columnsOf(p.text).length, 0),
    refs: (dbml.match(/ref: [<>-]/g) ?? []).length + parts.filter((p) => p.head === "Ref").length,
    groups: parts.filter((p) => p.head === "TableGroup").length,
    multiline: (dbml.match(/Note: '''/g) ?? []).length,
    bytes: Buffer.byteLength(dbml),
  };
}
