// @vitest-environment node
// BOB-344 (architecture/bob344/ruling.md §1.2-1.6): a DiagramView's tables, and DBML's model narrowed to them before
// its own exporter (tools/vendor/dbml-views.js, packed into the ERD viewer by build.mjs), on the unbundled @dbml/core
// the viewer pins. It reads tools/vendor's node_modules (npm ci there), and is skipped where they aren't installed;
// liam-as-is-test.mjs (viewers.test.ts) checks the same in the viewer itself. It fails a DBML release that changes the
// normalized model the narrowing reads.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain JS outside the workspace, packed into the viewer.
import { narrow, viewsOf } from "../../../tools/vendor/dbml-views.js";

const vendor = join(import.meta.dirname, "../../../tools/vendor");
const installed = existsSync(join(vendor, "node_modules/@dbml/core/package.json"));
type Model = { tables: Record<string, { id: number; name: string }> };
type Dbml = {
  Parser: new () => { parse: (t: string, f: string) => { normalize: () => Model } };
  ModelExporter: { export: (m: unknown, f: string) => string };
  exporter: { export: (t: string, f: string) => string };
};
const dbml = installed ? (createRequire(join(vendor, "package.json"))("@dbml/core") as Dbml) : null;
const SAMPLE = readFileSync(join(import.meta.dirname, "../../../architecture/spikes/bob212/sample/library/data-model.dbml"), "utf8");

/** The file's views, by name: the tables' names and the line; and a view's DDL through DBML's exporter. */
function read(text: string) {
  const db = new dbml!.Parser().parse(text, "dbmlv2"), model = db.normalize();
  const views = viewsOf(db, model) as Array<{ name: string; tables: Set<number>; line: number }>;
  const names = (ids: Set<number>) => [...ids].map((id) => model.tables[id]!.name).sort();
  const ddl = (name?: string) => dbml!.ModelExporter.export(name ? narrow(model, views.find((v) => v.name === name)!.tables) : model, "postgres");
  return { model, views: views.map((v) => ({ name: v.name, tables: names(v.tables), line: v.line })), ddl, all: () => dbml!.ModelExporter.export(narrow(model, new Set(Object.values(model.tables).map((t) => t.id))), "postgres") };
}
const count = (ddl: string, re: RegExp) => (ddl.match(re) ?? []).length;
const errors = (text: string) => {
  try {
    new dbml!.Parser().parse(text, "dbmlv2");
    return [];
  } catch (e) {
    return ((e as { diags?: Array<{ message: string; location?: { start?: { line?: number } } }> }).diags ?? []).map((d) => [d.location?.start?.line, d.message]);
  }
};
const BASE = "Table a { id int [pk] }\nTable b {\n  id int [pk]\n  a_id int [ref: > a.id]\n}\nTable s2.c { id int [pk] }\nTableGroup g { a }\n";

describe.skipIf(!installed)("a DiagramView's tables, narrowed in DBML's model (BOB-344)", () => {
  it("narrowed to every table, the sample is the exporter's DDL byte for byte", () => {
    const r = read(SAMPLE);
    expect(r.all()).toBe(dbml!.exporter.export(SAMPLE, "postgres"));
    expect(r.ddl()).toBe(dbml!.exporter.export(SAMPLE, "postgres"));
  });

  it("reads the sample's two views in its order: lending's 6 tables and the 10 refs with both ends in, catalogue's 4 and 4", () => {
    const r = read(SAMPLE);
    expect(r.views).toEqual([
      { name: "catalogue", tables: ["category", "photo", "shed", "tool"], line: 117 },
      { name: "lending", tables: ["damage_report", "loan", "member", "notification", "reservation", "tool"], line: 126 },
    ]);
    const lending = r.ddl("lending"), catalogue = r.ddl("catalogue");
    expect([count(lending, /^CREATE TABLE/gm), count(lending, /FOREIGN KEY/g)]).toEqual([6, 10]);
    expect([count(catalogue, /^CREATE TABLE/gm), count(catalogue, /FOREIGN KEY/g)]).toEqual([4, 4]);
    // Only the enums a kept column uses; the notes go with their tables; a ref with an end outside leaves its column plain.
    expect(lending.match(/^CREATE TYPE "(\w+)"/gm)).toEqual(['CREATE TYPE "loan_state"', 'CREATE TYPE "tool_condition"']);
    expect(catalogue.match(/^CREATE TYPE "(\w+)"/gm)).toEqual(['CREATE TYPE "tool_condition"']);
    expect(lending).toContain(`COMMENT ON TABLE "loan" IS`);
    expect(lending).toContain(`"home_shed_id" uuid NOT NULL`);
    expect(lending).not.toContain(`REFERENCES "shed"`);
  });

  it("resolves TableGroups, Schemas, { * } and an empty view; sticky notes add nothing", () => {
    const r = read(`${BASE}DiagramView groups { TableGroups { g } }\nDiagramView everything { * }\nDiagramView allgroups { TableGroups { * } }\nDiagramView schema { Schemas { s2 } }\nDiagramView mixed {\n  Tables { b }\n  TableGroups { g }\n}\nDiagramView empty { }\nDiagramView notes { Notes { * } }\n`);
    expect(r.views).toEqual([
      { name: "groups", tables: ["a"], line: 8 },
      { name: "everything", tables: ["a", "b", "c"], line: 9 },
      { name: "allgroups", tables: ["a"], line: 10 },
      { name: "schema", tables: ["c"], line: 11 },
      { name: "mixed", tables: ["a", "b"], line: 12 },
      { name: "empty", tables: [], line: 16 },
      { name: "notes", tables: [], line: 17 },
    ]);
    expect(r.ddl("everything")).toBe(dbml!.exporter.export(`${BASE}DiagramView everything { * }\n`, "postgres"));
    expect(count(r.ddl("mixed"), /FOREIGN KEY/g)).toBe(1);
    expect(count(r.ddl("groups"), /FOREIGN KEY/g)).toBe(0);
    expect(count(r.ddl("empty"), /CREATE TABLE/g)).toBe(0);
  });

  it("leaves a bad view to DBML's own errors, at their lines (ruling §1.6)", () => {
    expect(errors(`${BASE}DiagramView v {\n  Tables { x }\n}\n`)).toEqual([[9, "Could not find table 'x'"]]);
    expect(errors(`${BASE}DiagramView v {\n  TableGroups { gg }\n}\n`)).toEqual([[9, "Could not find tablegroup 'gg'"]]);
    expect(errors(`${BASE}DiagramView v {\n  Schemas { ss }\n}\n`)).toEqual([[9, "Could not find schema 'ss'"]]);
    expect(errors(`${BASE}DiagramView v { Tables { a } }\nDiagramView v { Tables { b } }\n`)).toEqual([[9, "DiagramView 'v' already exists in schema 'public'"]]);
    expect(errors(`${BASE}DiagramView v {\n  Tables {\n    a\n    a\n  }\n}\n`).map(([l]) => l)).toEqual([10, 11]);
  });
});
