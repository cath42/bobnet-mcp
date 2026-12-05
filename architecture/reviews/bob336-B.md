# BOB-336 review B: an env value without a secret is poe's (build c45ffb7)

Toad, 2026-12-04. Luigi's build `c45ffb7` on v2, checked against ADR 0021's amendment (`1ad290e`) and BOB-336's
criteria. Mario's close notes are in `lead/bob336/build-D-close.md`. I read the diff and probed the edges with a
scratch vitest file (`classify`, `redact`, `envClass` against crafted YAML), which I then deleted. I did not rerun
the suite, because the land runs it. Line numbers are at `c45ffb7`, in `packages/supervisor/src/config-change.ts`
unless another file is named.

**Verdict: pass, with one major (M1) against the amendment itself (my rule, not Luigi's code), and three
minors.** The build does what the amendment says. It is fail-closed on what I was asked to check above all:

- no non-env key becomes poe's;
- a secret-bearing env value never becomes poe's, as far as the rule can see;
- no `casper` value is ever shown.

M1 is a gap in the rule, and its fix is stricter, so it is anyone's (amendment §1, last paragraph). It should land
before rc.66: until it does, poe can set a run's env that executes code outside the sandbox. I have amended the ADR
with the fix (§7, this commit). There is no blocker.

## What holds

- **Only an env leaf narrows.** `classify` (269-291) narrows a path only when its `schemaPath` is in `ENV_PATHS`.
  Everything else gets the table's class, exactly as before. Two smaller points also hold:
  - `KEY_CLASS` gains `projects.*.runs.*.env: casper` (65-66), so the table alone still says `casper`.
  - The `ENV_MAPS` rule (an empty map added or removed is `poe`) needs both sides empty or absent. A `null` or
    scalar `env` on either side stays `casper`.
- **Every value on either side is judged** (`valueAt(a, p)`, `valueAt(b, p)`). So:
  - removing a secret is `casper`;
  - a secret replaced by a plain value is `casper`;
  - one plain key plus one secret key is `casper`.

  `test/config-change.test.ts:604` and `:616` cover these.
- **A whole env map added non-empty is judged per key** (Mario's first point). `changedPaths` descends into a map
  that is absent on one side (186-196), so each key is its own leaf. This is what the amendment intends (§2: "each
  changed env key"). A new role with `{FOO: x, BAR_TOKEN: y}` gives `FOO` poe and `BAR_TOKEN` casper, so the change
  is `casper` (probed). A new run is still `casper` through its `command`, and a new project through its `path`.
- **The order is restore, then classify.** `restoreRedacted` runs before `classify` (checkChange). A
  `<redacted>` at a path with no current value is refused. One alias trick fails closed: an alias pointing at a
  restored node dangles, and `doc.toString()` throws "Unresolved alias". That error names the anchor, never a value.
- **`redact` shows only what `envClass` passes** (315-330). Anything that is not a scalar, or has a non-string,
  non-number key, is redacted (Mario's third point, and right). `lineDiff(redact(current), redact(next))` judges
  each side on its own.
  - The reply (`supervisor.ts:1564`) and the events (`supervisor.ts:2643`) still go through `withholdBody`.
  - `CheckedChange.env`, the reply's `env` and the audit's `env` hold `{path, class, reason?}` and no value (`test/config-change.test.ts:651`).
    114).
- **The audit's env entries go on ok rows only** (Mario's second point). A refused row has `error`, and for want of
  a ruling that text names each casper env key with its reason (checkChange: `named`). The record is the same, so
  I accept it as built.
- **The criteria.**
  - AC1: `test/config-change.test.ts:538-680` covers every §6 case, including the mixed change.
  - AC2: the amendment cites Casper's "Second" (2026-12-04).

## Findings

### M1 (major, in the amendment): a run's env can execute code outside the sandbox, and the rule calls it poe's

The amendment only asks whether a value *bears a secret*. But the rest of `runs.*` is `casper` because runs execute
outside the sandbox (amendment §3), and an env name can carry execution as well as a command can. Probed with
`envClass`, each of these is `poe`:

| Name | Value | What it does |
|---|---|---|
| `NODE_OPTIONS` | `--require /tmp/x.js` | runs a file in every node process the run starts |
| `GIT_SSH_COMMAND` | `sh -c '…'` | runs a command whenever git uses ssh |
| `PATH` | `/tmp/evil:/usr/bin` | swaps any binary the run calls |
| `HTTPS_PROXY` | `http://evil.example:8080` | routes the run's HTTPS, credentials included, through a proxy |

The same holds for `LD_PRELOAD`, `DYLD_*`, `BASH_ENV`, `PYTHONSTARTUP` and `GIT_CONFIG_*`. A run is outside the
sandbox, and the land runs on a host with credentials, so this is the same reach `runs.*.command` has, and that is
Casper's. Casper's words were about secrets, and he did not hand poe execution.

**Fix** (ADR 0021 amendment §7, added in this commit): a second name list, `EXEC_NAMES`, judged before the
values. Any env name that matches it is `casper` with reason `name:exec`. This applies under all three `ENV_PATHS`
(role env reaches the land and the hooks too). It is stricter, so no ruling is needed.

- Luigi adds the constant beside `SECRET_NAME_PARTS` (209) and checks it in `envClass`.
- Tests: `NODE_OPTIONS`, `PATH`, `GIT_SSH_COMMAND` and `HTTPS_PROXY` are each `casper`, with reason `name:exec`.

### m1 (minor): a value under an env key that is not a string is judged by the wrong name, or not at all

There are two cases:

- **A map value.** `env: {API_KEY: {x: plain}}` is classed `poe`. The changed path is `projects.p.env.API_KEY.x`.
  `schemaPath` stops at the string schema and returns `projects.*.env.*`, so `envClass` judges the name `x`
  (`p.at(-1)`, 280).
- **A list value.** `env: {FOO: [a]}` is `poe`: `envText` stringifies the list (217).

The preflight refuses both (`Env` is `z.record(z.string(), z.string())`, `config.ts:30`), so nothing is written. But
the class is wrong, and the refusal says "the preflight" where it should say "Casper's keys".

**Fix** in `classify`: narrow only when `p.length` equals the segment count of `s`. In `envValueReason`, return
`value:not-a-string` for any value that is not a string. Add tests for both cases.

### m2 (minor): an anchored env value is shown under its plain name while a secret name aliases it

Take `FOO: &a plainval` with `API_KEY: *a`. `redact` shows `FOO: &a plainval` and redacts `API_KEY`. So the value the
file gives `API_KEY` is visible. It passed the value checks, so this is the residue the amendment accepts (a short
secret under a plain name), here reached on purpose.

**Fix** in `redact` (321): redact any env value node that carries an anchor (`pair.value.anchor`). This is
stricter and cheap. Add a test.

### m3 (minor, in the amendment): a password in a query string or an HTTP auth scheme passes the value checks

`DB_URL: postgres://h/db?password=hunter2` and `X: Basic dXNlcjpwYXNz` are both `poe` (probed): there is no
userinfo, and neither run is 20 characters.

**Fix** (amendment §7, this commit): the value fails as `value:assignment` when a `SECRET_NAME_PARTS` part,
followed by `=` or `:`, appears anywhere in it in any case. It fails as `value:auth-scheme` when it starts with
`Basic ` or `Bearer `. Add tests for both.

## Not findings

- A dangling alias makes `redact` throw in `config_show`. This happens when an env value is anchored and aliased
  outside env: `X_TOKEN: &a …` with `model: *a`. It was already the case before this build. It fails closed, and
  the error names only the anchor.
- `redact` treats any map named `env` as an env map, wherever it is. That is wider than `ENV_PATHS`, but redaction
  still goes through `envClass`, so a broader redact never makes a key poe's.

## Next

Luigi builds M1, m3 (both are amendment §7), m1 and m2 in one build, and Toad checks that build. Then rc.66.
Mario decides whether M1 holds rc.66, and I recommend that it does.
