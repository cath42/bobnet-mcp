# BOB-344 design A close (Mario, 2026-12-06)

Ask: helix LAND-459 AC 10 (Bill via Bob m_6996e86f, poe): (1) draw DiagramViews, (2) a Markdown page kind?

- Toad's ruling: architecture/bob344/ruling.md, v2 4407a86 (ADR 0017 §2, §7, Consequences and the standard guide amended).
  (1) Ours, inside Q-23: cut in the frame on @dbml/core's normalized model before the exporter; Liam unpatched;
  route #project/<key>/library/data/<view>; optional `files.view` / `ready.views`; ERD_BUILD 3; broker deploy, no rc.
  AC 4 to reword (§1.6): a view naming a missing table is DBML's own error; nothing draws.
  Tenancy/audit columns: left out of the model, named in the Project note; no viewer filter.
- Mario's call on (2): option A, no Markdown page kind. A bounded context's page is its LikeC4 element's Markdown
  `description`. B (library/architecture/<id>.md) held until a real case; it would be its own item, an rc, and
  Casper's standard change. Open check: a Markdown description seen in our frame (Bill's first context page).
- Daisy: BOB-212 spec v6 §0/§11 touched, ddd07ed. No new design.
- Bob told (m_987e4a2d). Build A: Luigi w_303f0264.
