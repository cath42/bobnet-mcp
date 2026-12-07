# BOB-344 build A close (Mario, 2026-12-06)

- Luigi landed e011dc4: tools/vendor/dbml-views.js (viewsOf, narrow), the frame's entry and shell (ERD_BUILD 3,
  erd-viewer-0.7.24-3), library.js tabs (All tables, then each DiagramView in file order, own address
  #project/<key>/library/data/<view>), the empty-view card, the unknown-view fallback. Tests: dbml-views.test.ts,
  liam-as-is, liam-big, liam-views (Chromium). Shots: packages/broker/test-ui/shots/BOB-344/.
- Mario's review: the diff follows ruling §1 (4407a86); the shots show the tabs at 1280 and 390, Lending drawing its 6
  tables, and the empty-view card. Luigi's calls accepted: views still cross when Liam's parser fails (a smaller tab
  can draw a model too big for All tables); All tables' count shows only once drawn on the device.
- Notes (minor, no task): narrow() sets records {} while schemas keep any recordIds; the exporter ignored them on the
  sample and helix. dbml-views.test.ts skips without tools/vendor's node_modules; the frame tests cover it.
- Deployed: broker version 30151080-3b30-4c18-8af8-b87291e80e1d from a tree equal to e011dc4 (+ lead notes).
- Next: Peach's review A (accept; AC 4 reworded per ruling §1.6).
