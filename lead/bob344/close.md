# helix LAND-459 AC 10 Library asks: close (Mario, 2026-12-06)

Ask (poe, from Bob m_6996e86f, Bill): (1) draw DiagramViews; (2) a Markdown page kind?

## Built
- (1) BOB-344, Done (Peach, AC 1-6). The Library's data page shows "All tables", then a tab per DiagramView in file
  order, each drawing in Liam (unpatched) only that view's tables, the refs with both ends in, and the enums they use.
  Each tab has its own address: https://bobnet-broker.casper-cth.workers.dev/#project/helix/library/data/<View>.
  - Ruling: architecture/bob344/ruling.md, 4407a86 (Toad). ADR 0017 §2, §7 and the standard's guide are amended.
  - Spec touch: ddd07ed (Daisy).
  - Build: e011dc4, plus the 768 shots in 761efe7 (Luigi).
  - Broker deployed: version 30151080.
  - Helix main 5b50fead's 9 views parse and cut to 3-72 KB each (lead/bob344/build-B.md).
- (2) Decided, no Markdown page kind. A bounded context's page is its LikeC4 element's Markdown `description`, which
  opens from the element's details. Bill's interim plan is the standard. A page per element
  (library/architecture/<id>.md) is held until a real case. It would be its own item, an rc, and a change to the
  standard for Casper. Open check: Bill's first context page showing as Markdown in our frame.

## Told
- Bob: m_987e4a2d (rulings), m_cf753fba (link), m_2536e3e8 (helix views parse).
- AC 10's "without tenancy/audit columns" is done in the model, not the viewer: leave the columns out and name them in
  the Project note. Helix 8.0.0 already does this.

## Left
- BOB-344 has nothing open. Luigi's land of 761efe7 reported exit 1 after the push; the commit is on v2.
- The next release summary must name ADR 0017's §7 amendments (BOB-341's and BOB-344's).
- Sessions: design A, build A, build B, review A, review B, all closed.

## Land of these notes failed (2026-12-07 00:16)
- Three broker UI tests fail by the clock (project.test.ts:90 and :168, usage-sessions.test.ts:439). They aren't
  BOB-344's. Captured as BOB-345 for Peach to order. Every bobnet land fails while it holds. These lead notes
  (design-A, build-A, build-B, close) are committed on mario/work, not on v2. They land with the next land that passes.
