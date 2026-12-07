# BOB-344 and the Markdown page: Toad's rulings for helix LAND-459 AC 10

Asked by Mario, 2026-12-06 (Bill, via Bob and poe). Section 1 is BOB-344's design and the build notes for Luigi.
Section 2 is a recommendation; Mario makes that call. ADR 0017 (§2, §7, Consequences) and
`architecture/library-standard.md` (data model, architecture) are amended to match section 1 and section 2's
recommendation.

## 1. BOB-344: a tab per DiagramView

### 1.1 Inside Q-23, or a product call of Casper's?

**Ours.** It stays inside Q-23: Liam's app and parser stay unpatched, and DBML's own parser reads the views. Casper
wanted named diagrams in Q-21; Q-23 accepted losing them as one of Liam's limits, and kept `DiagramView` in the
standard for later. He sees the tabs when he approves LAND-459's design. The cost is about 40 lines of ours in the
frame's bundle, beside the chunker, not a viewer.

### 1.2 Where the cut happens: in the frame, on DBML's model, before DBML's exporter

`exporter.export(text, "postgres")` is, in `@dbml/core` 13.1.0, `ModelExporter.export(new
Parser().parse(text, "dbmlv2").normalize(), "postgres")`. The frame does those two steps itself and narrows the
normalized model in between:

- **Parse once:** `db = new Parser().parse(text, "dbmlv2")`. Its errors are thrown as today (`e.diags`, by line).
  `db.diagramViews` is the views list, in file order.
- **Resolve the view** to a set of table ids (below), then **narrow** a copy of `db.normalize()`. For each schema:
  - `tableIds`: the view's only;
  - `refIds`: only refs whose every endpoint's table is in the view (`refs[r].endpointIds` →
    `endpoints[e].fieldIds[0]` → `fields[f].tableId`);
  - `enumIds`: only enums a kept column uses (`fields[f].enumId`);
  - `records`: none.
- **Export** with `ModelExporter.export(model, "postgres")`, and hand the DDL to Liam's parser and our chunker as
  today. "All tables" exports the model whole.

Checked (spike in `/tmp`, not committed): narrowing to every table is byte for byte `exporter.export`'s DDL, on
the sample and on helix's 8.0.0 model (Bill's branch, 61 tables, 150 KB of DDL). Helix's views cut to 3-73 KB:
Overview 25 tables and 57 refs, Identity_accounts 12 and 25.

Rejected:

- **In the page**, before the frame. The page would need DBML's parser too, beside the frame's. Cutting DBML text
  without it is a guess (multi-line notes, quoted names).
- **In the frame, on Liam's schema JSON**, after the parse. It ties us to Liam's schema format, and every tab
  parses the whole model: helix's 150 KB is the size that stalled before BOB-341. Cut first, and a tab parses a
  third of it or less.
- **In the supervisor:** rejected for the same reasons as 0017's alternatives.

The narrowing reads `@dbml/core`'s normalized model, which is not a documented API. It is pinned at 13.1.0, and
the test (1.7) fails a DBML release that changes it.

### 1.3 How a view is resolved

DBML's parser gives each view `visibleEntities: {tables, tableGroups, schemas, stickyNotes}`. Each is `null`
(none), `[]` (all) or a list. The view's tables are:

- **every table**, when `tables`, `tableGroups` and `schemas` are all `[]`. That is `DiagramView v { * }` or
  `Tables { * }`, which the parser expands that way;
- **otherwise, the union of:**
  - the tables named in `Tables { … }`, by name and schema;
  - every table of each group named in `TableGroups { … }`. `TableGroups { * }` is every group, which the parser
    lists;
  - every table of each schema named in `Schemas { … }`.
- **`Notes { … }`** (sticky notes) is ignored: Liam has none, and the DDL carries none.

A list the parser leaves as `[]` beside a non-empty one adds nothing. `Tables { a }` gives
`tableGroups: []`, which means "no groups named", not "all groups".

### 1.4 What goes with the tables

| Goes | Doesn't |
|---|---|
| Each table, with all its columns, keys, defaults, checks and indexes | Tables outside the view |
| Its `Note` and its columns' `note`s (`COMMENT ON`) | A ref with one end outside the view: its column stays, as a plain column, without the FK |
| Refs with both ends in the view | Enums no kept column uses |
| Enums a kept column uses | TableGroups (the exporter writes none, and Liam draws none), records, sticky notes, the `Project` note (none of them is in the DDL today either) |

### 1.5 The address and the wire

- **The address:** `#project/<key>/library/data/<view>`. `<view>` is the `DiagramView`'s name as the parser gives
  it, `encodeURIComponent`'d (a quoted name may hold spaces). With no `<view>` it is "All tables". A tab is a
  history entry, so Back goes to the last tab.
- **Two fields cross the frame, both optional**, amending 0017 §7's "nothing else crosses":
  - page → viewer: `{t: "files", kind: "erd", files, view?}`. `view` is the name; absent or `null` is all tables.
  - viewer → page: `{t: "ready", errors, tables, views?}`. `views` is `[{name, tables, line}]`: every
    `DiagramView` in file order, its resolved table count, and the line it starts on (`token.start.line`). It is
    `[]` when the file has none, or has errors. `tables` stays the count drawn.
- **Additive.** A page that doesn't send `view` gets all tables, as today. A frame that doesn't send `views` gets no
  tab row. The page names the frame's file anyway, so the two always ship together: `ERD_BUILD` goes to 3.
- **One frame per tab.** Liam fetches `schema.json` once, at start, so a tab switch loads a new frame. The file is
  cached, so that costs the reload and the cut model's parse.

### 1.6 What a bad view gives

DBML's parser checks a view's names itself. Its errors are the file's errors, by line: **nothing is drawn, in
any tab**, as for any DBML error (0017 §5 and §7: never half an ERD). The author's own check, `dbml2sql`, reports
the same errors.

| The file | DBML says | What shows |
|---|---|---|
| A view names a table that isn't there | `Could not find table 'x'`, at its line | The fail card with the error and its GitHub line link, on every tab |
| …a group or a schema that isn't there | `Could not find tablegroup 'g'` / `schema 's'` | The same |
| Two views with one name | `DiagramView 'v' already exists in schema 'public'` | The same |
| A table named twice in one view | `Duplicate DiagramView table public.a` | The same |
| An empty view: `DiagramView v { }` or `Tables { }` | Nothing: it is valid | Its tab, with 0. Drawing it shows a plain card, not the fail card: "**<View>** has no tables.", and the view's line on GitHub (`views[].line`). |
| The address names a view the file doesn't have (renamed; an old link) | — | The frame draws all tables, and the page, not finding the name in `views`, replaces the address with `…/data` (`replaceState`, as the C4 page does with an unknown view). No error. |

**BOB-344 AC 4 can't hold as written.** "the tab still draws the rest" means overriding DBML's parser, which
rejects the file. Mario: please have Peach reword it to: "A view that names a table not in the file shows DBML's
own error, by line with its GitHub link, as any DBML error; nothing is drawn until it is fixed. Evidence: test with
such a file." That is a board change, not Casper's.

### 1.7 Build notes for Luigi

1. **`tools/vendor/dbml-views.js`** (new, ours, about 40 lines): `viewsOf(db, normalized)` returns `[{name,
   tables: Set<id>, line}]` (1.3), and `narrow(normalized, tables)` (1.2). Pure functions, no Liam.
2. **The frame's entry** (`build.mjs`'s `entry`): `dbmlToLiam(text, progress, view)` parses once, takes
   `views`, narrows when `view` names one of them (else all), exports with `ModelExporter`, then runs the parse as
   today. It returns `{schema, sql, errors, views}`, where `views` is `[{name, tables: count, line}]`.
3. **The shell:** pass `e.data.view` (when it is a string) through, and add `views` to `ready`. `ERD_BUILD = 3`.
4. **The page** (`library.js`), per BOB-212 spec v5 §11.1 (at `ce7581a`), its first list, with the changes below:
   - The tab row is on the section's head row, after the owner: "All tables" first, then each view in file order.
     Each is named from its DBML name, capitalised, with `_` and `-` as spaces, with its count muted. The current
     one is underlined in accent. On a phone the row scrolls sideways.
   - No `DiagramView` (`views` empty): no tab row, as today (AC 1).
   - The row comes from `ready.views`. The page keeps the last `views` for that DBML blob in memory, so a tab switch
     draws the row at once. It may reserve the row while drawing when the text has a line starting `DiagramView`;
     names and counts come only from `ready`.
   - `VENDOR.erd` → `erd-viewer-0.7.24-3`. `erdFrame` takes the view from `r.item` and posts it in `files`.
   - The frame's redraw key for `data` takes the hash through `<view>` (`slice(0, 5)`). `architecture` keeps
     `slice(0, 4)`: its focus moves inside the frame.
   - The empty-view card and the unknown-view `replaceState` (1.6). `ready` with 0 tables and no errors on a
     non-empty view stays the fail card, as today.
   - The iframe's `title` names the view: "<Project>'s data model, <View>: its tables and their relations, in
     Liam ERD".
   - Dropped from v5 §11.1: kept on the device by blob (memory is enough), and "an open table stays open" (there
     is no table in the address).
5. **Tests:**
   - `dbml-views.js` in node: on the sample, narrowing to every table gives `exporter.export`'s DDL byte for byte.
     `lending` gives its 6 tables and the 10 refs with both ends in; `catalogue` 4 and 4. A `TableGroups` view, a
     `{ * }` view, an empty view, and the errors in 1.6 at their lines.
   - The broker's frame test (`liam-as-is-test.mjs`): the sample's tabs at 1280 and 390; `…/data/lending` draws 6
     nodes; Back; an unknown view falls back. AC 5's shots.
   - The big-model test keeps passing.
6. **The sample** has its two views already (`catalogue`, `lending`). No change.

Ships on a broker deploy, no rc: the supervisor and the protocol don't change.

### 1.8 "Without tenancy/audit columns" (AC 10)

**The model does it, not the viewer.** The DBML is the readers' model (0017 §3), so it leaves out the columns every
table carries and names them once in the `Project` note. Helix's 8.0.0 already does this (434 columns). Liam's
"keys" mode isn't it: tenancy keys are foreign keys, so they still show. No column filter goes in the standard: a
`DiagramView` can't say one, and the guide now says to leave such columns out of the model.

### 1.9 Daisy

**No new design needed.** v5's tabs (§11.1 at `ce7581a`, its first list) can be built as they were, with the
changes in 1.7 item 4. The new cases are the empty-view card and the unknown-view fallback, and both use existing
patterns. Daisy's spec v6 §0 and §11 still say "the diagram tabs … dropped, Q-23". Mario: a one-line touch by Daisy
(the tabs are back, per this file) keeps her spec true. It doesn't block Luigi.

## 2. A Markdown page kind?

**What's asked:** helix wants a page per bounded context. The standard has no free Markdown page: a `.md` under
`library/` that isn't a card is a problem (0017 §2, "Nothing else is read").

### Options

- **A. Bill's interim as the answer: a context's page is its element's `description`.** A bounded context is a C4
  element (a container, or a component). LikeC4 1.61.1's `summary` and `description` are Markdown
  (`'''…'''`), and our viewer has `enableElementDetails` on (`tools/vendor/likec4-viewer.jsx`). So a click on the
  element opens its details, with the page's text, headings, lists and links. That is arc42 §5's black-box
  description, in the standard's own format and place.
  - Costs nothing to build. The guide gets a paragraph (done, below).
  - Not yet seen on screen: the types say Markdown (`MarkdownOrString`) and the panel is on, but I haven't
    shot a Markdown `description` in our frame. Bill's first context page is that check; if the panel shows it
    as plain text, say so and B comes forward.
  - Limits: the text shows in LikeC4's details panel, in LikeC4's look, not as a BobNet page. Mermaid isn't drawn
    there, and there is no address per context page: the view's address plus a click.
- **B. A page per element: `library/architecture/<element-id>.md`**, linked from the element.
  - `LIBRARY_STANDARD` and the supervisor's index gain the path (an rc). The page gains a route that doesn't clash
    with the C4 focus (`…/architecture/<focus>`), say `…/architecture/page/<id>`. The frame gains a message to
    open it, since a link in the sandboxed frame does nothing.
  - Front matter: none, or `element: <id>`. The problem checks: an element without a page is fine, a page without
    an element is a problem.
  - About 1 task each for protocol, supervisor and dashboard. It is its own item, riding an rc, and it can't ride
    with BOB-344, which is a broker deploy.
- **C. A general `library/pages/*.md` folder.** Rejected: it is the "work with what I've got" folder Casper said no
  to in Q-21. It has no owner and no fixed place, and every project would fill it differently.

### Recommendation: A, now

- It is the standard used as written: C4 says what a building block is, arc42 §5 says what to write about it, and
  LikeC4 already shows it.
- It is enough for LAND-459. With BOB-344, each context has its words on its element and its diagram on its tab:
  `DiagramView <Context>`, with its `TableGroup`'s `Note`.
- **B stays open** for when a context's text outgrows a panel: about a screen, or once it needs Mermaid or an
  address of its own. It would be its own item, and a change to the standard Casper asked for, so it should go to
  him with a real case. Helix doesn't have one yet.

**The guide** (`architecture/library-standard.md`, Architecture) now says:

- An element may have a one-line `summary`, which LikeC4 shows on the node in place of the description.
- Its `description` may be Markdown in `'''…'''`: what it is responsible for, its main entities, its interfaces,
  its open issues (arc42 §5's black box). That is the page a reader opens from the element.
- A bounded context is a container or a component, and its `description` is its page.
