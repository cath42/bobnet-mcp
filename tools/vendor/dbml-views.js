// BOB-344 (architecture/bob344/ruling.md §1.2-1.4, ADR 0017 §7): a tab per DiagramView. build.mjs puts this in the
// ERD viewer beside liam-chunks.js. DBML's parser reads the views and checks their names; here a view becomes a set of
// table ids, and DBML's normalized model is narrowed to them before its own exporter writes the DDL Liam reads.
// Narrowing to every table is the exporter's DDL byte for byte. The normalized model isn't a documented API: it is
// @dbml/core 13.1.0's, and the broker's test fails a release that changes it.

const key = (schema, name) => `${schema ?? "public"}.${name}`;

/**
 * The file's views, in its order: [{name, tables: Set of table ids, line}]. `db` is the parser's Database,
 * `model` its normalize(). A view whose tables, groups and schemas are all [] is every table (`{ * }`, which the
 * parser expands that way); otherwise the union of the tables, groups and schemas it names. Sticky notes are ignored.
 */
export function viewsOf(db, model) {
  const schemaOf = (t) => model.schemas[t.schemaId]?.name;
  const tables = new Map(Object.values(model.tables).map((t) => [key(schemaOf(t), t.name), t.id]));
  const groups = new Map(Object.values(model.tableGroups ?? {}).map((g) => [key(model.schemas[g.schemaId]?.name, g.name), g.tableIds]));
  const all = Object.values(model.tables).map((t) => t.id);
  return (db.diagramViews ?? []).map((v) => {
    const e = v.visibleEntities ?? {};
    const every = [e.tables, e.tableGroups, e.schemas].every((x) => Array.isArray(x) && !x.length);
    const ids = new Set(every ? all : [
      ...(e.tables ?? []).map((t) => tables.get(key(t.schemaName, t.name))),
      ...(e.tableGroups ?? []).flatMap((g) => groups.get(key(g.schemaName, g.name)) ?? []),
      ...(e.schemas ?? []).flatMap((s) => Object.values(model.tables).filter((t) => schemaOf(t) === s.name).map((t) => t.id)),
    ].filter((id) => id !== undefined));
    return { name: v.name, tables: ids, line: v.token?.start?.line ?? 0 };
  });
}

/**
 * A copy of `model` whose schemas hold only `tables`, the refs with every end among them, and the enums their columns
 * use; and no records. Everything else is shared: the exporter only reads it.
 */
export function narrow(model, tables) {
  const tableOf = (endpoint) => model.fields[model.endpoints[endpoint].fieldIds[0]].tableId;
  const enums = new Set();
  for (const id of tables) for (const f of model.tables[id].fieldIds) if (model.fields[f].enumId != null) enums.add(model.fields[f].enumId);
  const schemas = {};
  for (const [id, s] of Object.entries(model.schemas)) {
    schemas[id] = {
      ...s,
      tableIds: s.tableIds.filter((t) => tables.has(t)),
      refIds: s.refIds.filter((r) => model.refs[r].endpointIds.every((e) => tables.has(tableOf(e)))),
      enumIds: s.enumIds.filter((e) => enums.has(e)),
    };
  }
  return { ...model, schemas, records: {} };
}
