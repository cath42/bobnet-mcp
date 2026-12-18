# BOB-350 opened (2026-12-17)

poe spawned Mario (w_47c899c3) for one fix Casper approved ("A", to poe in session): Helix's LAND-572
moves services/read/maps to services/maps/maps; the supervisor cleanup's NEVER_CLEAN only kept
services/read/maps/pipeline/(cache|out), so the nightly `ignored` cleanup would delete the moved
pipeline cache/out, against Casper's ruling of 2026-11-21.

Scope: NEVER_CLEAN keeps both paths, a test for the new one, land on v2, tag rc.68, tag to poe.
No supervisor upgrade or restart by Mario; ubu1 untouched. Board: BOB-350 (captured; chore).
