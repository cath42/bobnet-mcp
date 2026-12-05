# BOB-158 review B close (BOB-336)

Toad w_2e31a5fa (opus/medium) reviewed Luigi's c45ffb7: architecture/reviews/bob336-B.md, landed 310f853.
Verdict: pass, one major and three minors, all fixed before rc.66 (Mario's call, Toad's recommendation):
- M1 (in the amendment, not the code): env names that execute (NODE_OPTIONS, PATH, GIT_SSH_COMMAND, *_PROXY,
  LD_/DYLD_ ...) were poe's; a run's env executes outside the sandbox. Amendment §7 adds EXEC_NAMES -> casper.
- m1 a map/list env value judged by the wrong name; m2 redact of an anchored env value; m3 two value checks
  ("password=" in a value, a "Basic "/"Bearer " prefix).
Fail-closed otherwise holds (no non-env key narrows; casper values never shown). My three points: answered, fine.

Next: Luigi build E (M1, m1-m3), then rc.66, tag to poe.
Need: none.
