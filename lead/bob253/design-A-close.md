# BOB-253 design A close (Mario, 2026-11-29)

R4's second item (Casper's go, Q-26). The problem: once Casper has ruled on a criterion gated on him, no one but him
can clear it. The live case is Helix LAND-232 AC7, which his ruling moved to LAND-258.

## Designed

- **ADR 0018** (Toad, accepted) and [architecture/bob253/design-A.md](../../architecture/bob253/design-A.md), v2 `ed31cb0`.
- **Who:** the owner, or an agent holding `criteria` on the item, acting with Casper's ruling as evidence. That
  agent is the PO. Admin alone gives no extra right.
- **Evidence:** `ruling: {ref}` (a Q-n he answered or an A-n he marked done), or `{words, where, when}`, his words
  verbatim, which also needs the `questions` right. Each act writes an append-only `criterion_rulings` row and an
  event. The criteria card shows his words or the ref, and who acted.
- **New actions:** `gate`, `drop` and `move`. `check` and `uncheck` now take an optional `ruling`. A criterion is
  never deleted: a drop keeps the row with its reason, and a move points both ways. Counts and Waits read only the
  criteria that are still live.
- **No Casper call.** Acting on his recorded words is already the rule for recording his answers (ADR 0001 §7).

## Board (Peach)

- BOB-253 has 4 criteria. The last one is the live check after the release: Riker moves LAND-232 AC7 to LAND-258,
  citing Casper's 19:56 words, and LAND-232 leaves Waits.
- The build tasks are **BOB-256..261**, 6 of them, all Ready. BOB-253 is Ready.
- **BOB-255** (`edit` of a gated criterion's text needs no ruling) stays in the backlog. The gap existed before
  this build, and this build doesn't make it wider.

## Next

**BOB-253 build A**: Luigi builds BOB-256..261. It goes live after a broker deploy for the store and the dashboard,
and an rc for the MCP tool description. Then Riker acts on LAND-232 before LAND-58 closes.
