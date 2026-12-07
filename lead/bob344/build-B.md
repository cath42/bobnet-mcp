# BOB-344 build B close (Mario, 2026-12-06)

- AC 5's tablet shot: Luigi landed 761efe7 (shots 7a9ff28): all-tables-768.png, lending-768.png (768x1024, touch, @2x),
  in packages/broker/test-ui/shots/BOB-344/. Test script only; no code change, no deploy.
- Mario looked at lending-768: the tab row is on one line, Lending is current, and the frame draws its 6 tables.
- AC 6 evidence (Mario): helix main 5b50fead's library/data-model.dbml (Bill's views, since 17f31923) parses with
  @dbml/core 13.1.0 and dbml-views.js with no errors: 9 DiagramViews, Overview 25 tables, Identity_accounts 12,
  Instruments_parties 12, Physical_regulatory 12, Leases_contracts 12, Title_ownership 3, Position 4, Maps_a_channel 4,
  Every_module 2; each cut to 3-72 KB of DDL (All tables 61, 150 KB). The live dashboard is behind Cloudflare Access,
  so Mario didn't load it there.
