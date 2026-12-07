# BOB-341 review A: the ERD viewer's own SQL chunker (build 6b8ef7b)

Toad, 2026-12-06. Luigi's build `6b8ef7b` on v2 (fixes BOB-320), already landed and deployed. I checked it against
ADR 0017 §7 and Luigi's handoff (`w_7e5503da.md`). I read `tools/vendor/liam-chunks.js`, the `build.mjs` diff, and
the page's `erdFrame` (`library.js` 815-870). I read Liam's own `processSqlInChunks.js`, `index.js`, `converter.js`
and `mergeSchemas.js` (`@liam-hq/schema` 0.6.1) beside it. I probed the chunker in Node, with scratch scripts in
`/tmp`, against `@dbml/core` 13.1.0's exporter and Liam's `parse()` (pg-query-emscripten). I did not rerun the suite,
because the land runs it. Line numbers are in `liam-chunks.js` at `6b8ef7b`.

**Verdict: pass. No blocker, no major, six minors.** The build breaks 0017 §7's "Liam ERD, unpatched", so I have
amended 0017 (this commit) to match the record. Liam's app is still byte for byte. One module of Liam's parser
package, its chunker, is ours, and the frame says `progress`. Nothing in the minors is reachable from the DDL that
DBML's exporter writes today, except m5's misleading message, and m5's cause is upstream.

## The ruling on 0017

- **Amended, no new ADR.** 0017 §7 is where the ERD viewer's parts are recorded, so the record stays in one place.
  The amendment says:
  - one module is ours;
  - why: the 64 KiB pg_query limit, and no fixed Liam release (`@liam-hq/schema` 0.6.1 is the latest on npm
    today);
  - the alternatives, and why each is rejected;
  - the name scheme `erd-viewer-<cli>-<build>.html`;
  - the `progress` message, and the page's wait (15 s from the frame's last word).

  "No viewer code of ours" in the consequences now names the exception.
- **Casper's Q-23 "Liam as is"** still holds for what he was choosing: Liam's app, look and limits. The chunker is not
  a feature, and the parse is unchanged (identical schema on helix 7.8.0 and the sample). It is a workaround for a
  parser crash. So I see no new question for him. Mario should name it in the release summary, so he isn't surprised.
- **On a Liam release:** re-check the module, and drop it once Liam's chunker no longer feeds pg_query near 64 KiB.
  The limit is worth reporting upstream (Liam, pg-query-emscripten). I haven't, because it goes out of BobNet.

## What holds

- **The splitter** (`statements`, 24-83) cuts where Postgres would. I probed each of these and found the cut right:
  - `;` inside `'…'`, a `''` quote, `E'…\'…'` and `e'…\\'`;
  - a standard `'x\'`, where the backslash is literal;
  - `TYPE'…'`, where `E` closes a word, so it is not an escape string;
  - `U&'…'` and multibyte text;
  - `"a"";b"`;
  - `$$…;…$$` and `$f$…$$;…$f$`;
  - `$1` and `a$b$`, which are not dollar quotes;
  - nested `/* /* ; */ ; */` and `-- ;`;
  - a trailing comment, and a last statement with no `;`.

  The statements concatenate back to the input. On 300 columns of 1.2 KB notes, every chunk's text is the input at its
  `offset`, the chunks join back to the input, and the largest is 32,032 bytes.
- **`shorten`** (89-118) keeps the result a valid literal: it keeps whole characters, never a lone `'` from a `''`
  pair, and never a lone trailing `\`. Its `over` accounting is exact. I handed pg_query three cut statements at
  32,760 bytes: ASCII with `''`, multibyte with emoji, newlines and `''`, and a two-literal `CREATE TABLE`. Each
  parsed as one statement.
- **Offsets** (`offset: st.start`) are JS indices into the whole DDL, the same unit as Liam's `runningOffset`. The
  converter uses them only for CHECK bodies (`constraint.location + chunkOffset` into `rawSql`, `converter.js` 121).
  Liam already mixes pg_query's byte `location` with a JS index there, so a multibyte character before a CHECK
  shifts it. That was so before this build and is unchanged, apart from m1.
- **The callback contract** is Liam's: `[retryOffset, readOffset, errors]`. Errors win over a retry, and a retry on a
  statement-aligned chunk is a real syntax error, reported, never looped on. The `;` retry (176) converts the
  chunk's earlier statements twice. That is harmless, because `mergeSchemas` overwrites by name.
- **The page** (`library.js` 823-860) checks `progress`'s shape (integers, a string head cut to 80) and ignores it
  after `ready`. Each one restarts the 15 s wait. With no `hello` at all, the message is still the old one.
- **`ERD_BUILD`** and the same-name guard (`build.mjs`, "would change under the same name") keep the immutable cache
  honest.

## Findings

### Blocker

None.

### Major

None.

### Minor

- **m1. `shorten` cuts any long literal, not only notes.** In a `CREATE TABLE` over 32 KiB, a long `DEFAULT` or CHECK
  literal is shortened silently, and the parse then shows a changed default. A CHECK after a cut literal is also read
  from `rawSql` at a shifted offset, so its condition text is wrong (probed: the two-literal `CREATE TABLE` parses,
  but its text no longer matches `rawSql` after the cut). Fix: shorten only `COMMENT ON` statements, which is where
  the exporter puts notes. Any other statement over 32 KiB is `tooBig`.
- **m2. A lone last statement with no `;` fails instead of being read.** pg_query leaves out a zero `stmt_location`
  (checked: `parse("CREATE TABLE a (id int)")` gives `[{}]`). So Liam returns `retryOffset: 0`, and the retry at 176
  never runs: it needs `retryOffset === null`. The result is "it couldn't read a statement". The exporter always ends
  with `;`, so this doesn't happen today. Fix: when the input's last statement has no `;`, append one before
  chunking, instead of retrying after. That also drops the double conversion.
- **m3. Half of the build's guard can't fail.** The entry imports `hooks` from `./liam-chunks.js` directly, so that
  file is always among esbuild's inputs. The other half catches only a module still named `processSqlInChunks.js`. If
  a Liam release renames or inlines its chunker, the build passes with Liam's chunker in. The Chromium test is the
  backstop: it asserts at least two `progress` messages and parses the reproducer. Fix: assert in the metafile that
  Liam's `postgresql/index.js` imports resolve to `liam-chunks.js` (`metafile.inputs[…].imports[].path`).
- **m4. `shorten` can cut inside an `E''` escape.** It cuts `é` to `\u00`, and that is a syntax error (probed).
  The same goes for `\U`, `\x` and octal escapes. The exporter writes only standard strings (checked), so this doesn't
  happen today. Fix: treat a cut `E''` literal's trailing `\…` as a whole escape, or skip `E''` literals.
- **m5. An unbalanced quote gives a misleading message.** `@dbml/core` 13.1.0 exports DBML's `default: 'x\'y'` as
  `DEFAULT 'x'y'`, which is not valid SQL (checked). The splitter's string state flips there, so the rest of the
  model becomes one "statement". Once that is over 32 KiB, the page says "one statement is 41 KB, … has no long text
  to shorten", where Liam's own chunker would have shown pg_query's syntax error. Either way the model can't be drawn,
  and the cause is the exporter. Fix (cheap): in the `tooBig` case, also hand pg_query the statement's first 32 KiB
  and report its syntax error when it has one. The exporter bug is pre-existing and upstream (`@dbml/core`). I've
  left it out of the backlog for Peach to decide.
- **m6. Dead code and a copy per `$`.** `DOLLAR` (18) is never used. The `$` branch (68) does `sql.slice(i).match`, which
  copies the rest of the input at every `$` that isn't inside a word. Use `DOLLAR.lastIndex = i; DOLLAR.exec(sql)`.
  This costs time only, and on the exporter's DDL there are almost no `$`.
