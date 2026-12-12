# BOB-347 close (2026-12-12)

- Built by Luigi w_95689d87, landed f380dac on v2: a land command's stdout line exactly `BOBNET_FREE_SLOT`
  frees the run slot (local land and land host); the land call waits for the command's end and reports
  its exit code, held/stale/flaky as before. Once per run; the slot run counts as passed; hold files untouched.
  Contract documented on `land.command` in packages/supervisor/src/config.ts.
- Shape: poe and Bob (m_61740d0f); Toad agreed by consult c_1360d046 (advisory) and offered an ADR 0094 note.
- Reviewed by Mario (diff 761efe7..f380dac): exact-line match, \r stripped, last line flushed, freed flag
  keeps the post-run outcome from leaking into the worker's next slot run.
- Released as 2.0.0-rc.67 (tag v2.0.0-rc.67). poe rolls it to mbp-1 (and ubu1 if clean).
- BOB-345's WIP fb11ecd is parked on luigi/bob345, unlanded (BobNet paused otherwise).
