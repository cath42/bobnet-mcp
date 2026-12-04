# BOB-158 build D close (BOB-336)

Luigi w_a399372b (opus/medium) built BOB-336 from ADR 0021's amendment (1ad290e), landed c45ffb7:
config-change.ts (envClass, SECRET_NAME_PARTS, ENV_PATHS, classify on the two parsed files, redact shows
poe-class values, CheckedChange.env), supervisor.ts (audit row env entries, no values), tests under "BOB-336" in
packages/supervisor/test/config-change.test.ts: every §6 case green.

Mario read the diff: matches the amendment. Points for Toad's review:
- an env map added or removed non-empty is classed by the table (casper), not per key: fail-closed, but does
  changedPaths descend into it, so a plain env map added whole is still casper? Say whether that's intended.
- env goes on ok audit rows only when non-empty; a refused row has only its error text (which names reasons).
- redact judges a non-scalar or non-string-keyed value as casper (redacted): fine by fail-closed.

Next: Toad review B (BOB-336), then rc.66, tag to poe.
Need: none.
