# BOB-158 build E close (BOB-336), rc.66

Luigi w_6afb95ae (opus/low) fixed Toad's review B, landed 5e8a07a (supervisor 806 tests pass):
- M1 EXEC_NAMES (§7: names, LD_/DYLD_/GIT_/NPM_CONFIG_ prefixes, _PROXY/_COMMAND suffixes) -> casper name:exec,
  at all three ENV_PATHS.
- m1 only the env key itself narrows; a non-string value is casper (value:not-a-string).
- m2 an anchored env value is redacted.
- m3 value:assignment (secret part, rest of its word, then = or :) and value:auth-scheme (Basic/Bearer prefix).
Mario read the diff: correct and fail-closed. Two notes, not blocking (for Toad, ADR wording only):
- Luigi reads §7's "part followed by = or :" as allowing \w* between (so Toad's own `?password=` example
  matches): stricter, so fine; the ADR text should say so.
- A YAML number or bool env value (`FOO: 1`) is casper (not-a-string): over-matching, costs one question; quote it.

Released: 2.0.0-rc.66 (BOB-336). Tag v2.0.0-rc.66 to poe; poe rolls it to mbp-1 and ubu1.
Next: Peach checks BOB-336 (AC1 tests in config-change.test.ts "BOB-336", AC2 the amendment), Done after rc.
Need: none.
