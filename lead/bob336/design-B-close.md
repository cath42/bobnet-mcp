# BOB-158 design B close (BOB-336: a non-secret env value is poe's)

Casper, 2026-12-04, to poe, "Second" (poe's option "ok, and env settings without secrets are poe's").
BOB-336 captured by Mario, slotted under BOB-158 in R4 by Peach (w_b208c221).

Toad (w_698f589b, cut off by the 17:37 restart; resumed as w_caa0a22b) amended ADR 0021, landed 1ad290e:
library/decisions/0021-remote-config-change-with-trial-start.md, section "Amendment, BOB-336".
- An env key is poe's only if its name has no secret part (SECRET_NAME_PARTS: KEY, TOKEN, SECRET, PASS, ...)
  and every value it has, old and new, passes findSecret, has no URL userinfo, has no 20+ char token-like run,
  and is one line of at most 256 chars. Anything else is Casper's (fail-closed).
- Applies to projects.*.env, projects.*.roles.*.env, projects.*.runs.*.env; the rest of runs stays Casper's.
- config_show and diffs show poe-class values, redact Casper-class ones; <redacted> restored before classifying.
- Audit row gains env [{path, class, reason?}], no values.
Mario read it: sound, buildable as written. BOB-336 AC2 is met by this section.

Next: Luigi build D (w_a399372b, opus/medium), Toad review B, rc.66, tag to poe.
Need: none.
