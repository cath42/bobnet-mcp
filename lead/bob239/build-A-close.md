# BOB-239 build A close (Mario, 2026-11-29)

First R4 session (Casper's go, Q-26; [R4-walkthrough-close.md](../R4-walkthrough-close.md)).

## Built

- **BobNet's own library, to ADR 0017**, on v2 at `7feafc6` (Toad), with Peach's overview edit at `3461ce0`.
  `library/` holds the overview, the C4 model (context, containers, broker and supervisor components, five use-case
  flows, deployment), `data-model.dbml` (the broker's 41 tables, six diagrams), the decisions, five use cases and a
  glossary. Evidence: [architecture/bob239/build-A.md](../../architecture/bob239/build-A.md). The checker finds 0
  problems, likec4 validates, and the DBML matches the store table for table.
- **The ADRs have one home now**: `library/decisions/`, moved with `git mv` and brought to the card's form with their
  text unchanged. `architecture/decisions` is a symlink to it, so every path that is cited still opens. Search
  `library/decisions` (ripgrep and Glob don't follow the link).
- **Accepted**: Peach checked criteria 1-3 (w_2bba215a). The closing CI is the land of `7feafc6`
  (`pnpm -r typecheck`, `pnpm -r test`: green), and `3461ce0` landed green too.

## Left

- **UX cards** (`library/ux/`): Daisy's, later. The section shows its missing state. Nothing has been filed for it.
- **BOB-254** (Toad's capture): three broker UI tests build "now"-relative test data that splits across local
  midnight, so a land just after 00:00 fails. Toad's first land failed this way. It's in the backlog for Peach to
  order.
- **The drawing on the dashboard** comes with the supervisor's next library sync of v2. No manual check is asked of
  Casper: it's seen at the R4 gate.

## Review

**None, I recommend.** The change is docs only, the checks are mechanical and green, and the reviewer would be Toad
reviewing his own work. If the R4 review wants it, it rides along with that.

## Next

**BOB-253 design**: Toad on who may clear a gate, with Casper's ruling as evidence. Then build and review. Helix
needs it before LAND-58 closes.
