# Grant items `any_open_feature` — close

Casper approved, 2026-12-22 ~00:3x CST ("A and c", poe's casper.md item on the Riker grant).
Landed on `v2` as **9558d2b**: typecheck and every package's tests green (protocol 236, client 41,
broker 297 + 328 UI, supervisor 821).

## What it is

A new grant scope `items: any_open_feature`. It covers an item whose feature is open, whatever
session the caller declared, or none. It covers nothing off an open feature: a feature that isn't
open, and the backlog. `open_feature` is unchanged: it still covers only the open feature the
caller's declared session is on. Riker can then close LAND-468 build B while he sits on LAND-452.

- `packages/protocol/src/board.ts`: `GrantItems` gains `any_open_feature`.
- `packages/broker/src/board/rules.ts`: `may()` covers it. The refusal text says "Riker on any open
  feature may".
- `packages/broker/src/board/schema.ts`: **board migration 12** widens the `grants.items` CHECK.
  SQLite can't change a CHECK in place, so it remakes `grants`, and `grant_fields` with it (with
  foreign keys on, dropping `grants` alone would cascade every rule's fields away). It keeps pks,
  fields, the `grants_agent` index and the AUTOINCREMENT high mark, so a revoked rule's pk is still
  never reused. A test covers each of these.
- Tests: `board.test.ts` covers the new scope against another open feature, a feature that isn't
  open and the backlog, plus a close_session of another open feature (refused under `open_feature`,
  allowed under `any_open_feature`). `board-rulings.test.ts` covers migration 12.

## What to deploy: broker first, then a supervisor release before the grants move

1. **Broker deploy** (`pnpm run deploy` in `packages/broker`, from a tree at 9558d2b or later on
   v2). This is the part that enforces the new scope. It runs migration 12 on the Board DO's first
   wake. Until some grant uses the new value, nothing changes in what anyone may do or in the export.
2. **A supervisor release (rc.70) is needed before any grant is set to `any_open_feature`**, for two
   reasons:
   - **Setting the grant.** The `board_grants` MCP tool checks the change against the installed
     protocol before it sends it. On rc.69, `items: "any_open_feature"` is refused there with
     `bad_arguments`, so poe can't set it from an rc.69 client. The dashboard only edits `*` admin
     rules, so it can't set it either.
   - **Board backup.** The nightly board backup parses the export with `BoardExportV1`, and the
     export includes the grants. An rc.69 supervisor that reads a grant with the new value fails its
     backup ("the export isn't a v1 board export"). The failure is logged, nothing crashes, and it
     happens every night until that laptop runs rc.70. The same goes for every laptop that backs up
     a board with that grant (helix's: mbp-1, and any other with a helix backup repo).

   So the order is: broker deploy, then rc.70 rolled to each laptop, then move the Riker grants from
   `items: all` to `items: any_open_feature`. I haven't cut rc.70. It's a one-line ask: tell me and I
   tag it.

Doing only step 1 now is safe. Riker stays on poe's `items: all` stopgap until rc.70 is live.

## Rollback

- **Before any grant uses `any_open_feature`:** redeploy the previous broker. Its code has 11 board
  migrations and sees schema version 12, so it runs nothing. The wider CHECK is harmless to it. No
  data step is needed.
- **After a grant uses it:** **first** set each such grant back (to `items: all`, poe's stopgap, or
  `open_feature`), **then** redeploy the old broker. An old broker reads `any_open_feature` as if it
  were `not_open_feature`, which gives the wrong rights, and its refusal text would print
  "Rikerundefined". Rolling back a supervisor release is the usual plist step and doesn't depend on
  this.
- Migration 12 is never undone. A version-12 store is valid for the old code.
