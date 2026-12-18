# BOB-350 close (2026-12-17)

Done by Mario (w_47c899c3), built by Mario: a one-line supervisor fix poe brought with Casper's "A".

- `packages/supervisor/src/cleanup.ts`: NEVER_CLEAN is now
  `/(^|\/)services\/(read|maps)\/maps\/pipeline\/(cache|out)(\/|$)/`: both the current path and
  the one LAND-572 moves to. Comment says why; the old path stays until 572 lands (drop it after,
  as its own chore, if wanted).
- `packages/supervisor/test/cleanup.test.ts`: a case writes services/maps/maps/pipeline/{cache,out}
  into the fixture and checks them kept, listed as kept in a dry run and still on disk after a real
  run, by `[ignored]` and by a `paths` entry naming them. It fails with the old regex (checked) and
  passes with the new; the whole file 38/38.
- Release: 2.0.0-rc.68 (version commit lands with the fix). Tag v2.0.0-rc.68 pushed.
- Not done (by brief): no upgrade or restart of any supervisor; ubu1 untouched. poe rolls rc.68 to
  mbp-1 at the restart planned for Helix's maps move.
- Board: BOB-350 is a captured chore in triage; Peach to slot/accept it (Mario can't create items).
