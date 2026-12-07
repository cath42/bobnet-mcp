// BOB-341 (fixes BOB-320): what build.mjs puts in the ERD viewer in place of @liam-hq/schema 0.6.1's
// dist/parser/sql/postgresql/processSqlInChunks.js, with the same export and contract. Liam's own cuts the DDL into
// 500 lines whatever their size and hands each cut to pg-query-emscripten, which crashes or hangs for good once one
// input reaches about 64 KiB (65,400 bytes measured; 64,000 parse). DBML's exporter writes every note as one
// COMMENT ON line, so a model with long notes made 500-line cuts of 70 KB, and the viewer stalled.
// This one cuts only between statements (outside strings, quoted names, comments and dollar quotes), packs them up
// to CHUNK_BYTES of UTF-8 and Liam's line count, and cuts a statement that is alone over CHUNK_BYTES down to it by
// shortening its longest string literals (a note), saying so in the note. No input pg_query sees is ever over
// CHUNK_BYTES, half the size that breaks it. A failure comes back as "The model's parser failed: …", where it was.

/** The most UTF-8 bytes pg_query is ever handed at once: half of what breaks it (BOB-320). */
export const CHUNK_BYTES = 32 * 1024;

/** Told before each chunk is parsed: {read, of, at, bytes}: the statements read so far, all of them, the next one's head and the chunk's size. */
export const hooks = { progress: null };

const utf8 = (s) => new TextEncoder().encode(s).length;
const DOLLAR = /\$([A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/y;

/**
 * The statements of `sql`, in order and whole: each runs from where the last ended to just after its `;` and the
 * blanks after it, so together they are `sql` again. `literals` are its single-quoted strings' [start, end) indices.
 */
export function statements(sql) {
  const out = [];
  let start = 0, i = 0, literals = [];
  const n = sql.length;
  const end = (to) => {
    while (to < n && /\s/.test(sql[to])) to++;
    out.push({ start, end: to, literals });
    start = to;
    literals = [];
    return to;
  };
  while (i < n) {
    const c = sql[i], d = sql[i + 1];
    if (c === "-" && d === "-") {
      const nl = sql.indexOf("\n", i);
      i = nl < 0 ? n : nl + 1;
    } else if (c === "/" && d === "*") {
      // Postgres nests block comments.
      let depth = 1;
      i += 2;
      while (i < n && depth) {
        if (sql[i] === "/" && sql[i + 1] === "*") depth++, i += 2;
        else if (sql[i] === "*" && sql[i + 1] === "/") depth--, i += 2;
        else i++;
      }
    } else if (c === "'") {
      // E'…' takes backslash escapes; every string takes '' for a quote.
      const escapes = i > 0 && /[eE]/.test(sql[i - 1]) && (i < 2 || !/[\w$]/.test(sql[i - 2]));
      const from = i;
      i++;
      while (i < n) {
        if (escapes && sql[i] === "\\") i += 2;
        else if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      i = Math.min(i + 1, n);
      literals.push([from, i]);
    } else if (c === '"') {
      i++;
      while (i < n && !(sql[i] === '"' && sql[i + 1] !== '"')) i += sql[i] === '"' ? 2 : 1;
      i = Math.min(i + 1, n);
    } else if (c === "$" && !(i > 0 && /[\w$]/.test(sql[i - 1]))) {
      // $tag$…$tag$, never $1 (a parameter) nor the $ inside a name.
      const tag = sql.slice(i).match(/^\$([A-Za-z_\u0080-￿][\w\u0080-￿]*)?\$/);
      if (!tag) i++;
      else {
        const close = sql.indexOf(tag[0], i + tag[0].length);
        i = close < 0 ? n : close + tag[0].length;
      }
    } else if (c === ";") {
      i = end(i + 1);
    } else i++;
  }
  if (start < n) {
    if (sql.slice(start).trim()) out.push({ start, end: n, literals });
    else if (out.length) out[out.length - 1].end = n;
  }
  return out;
}

/**
 * The statement `text` with its longest string literals shortened until it is at most `max` UTF-8 bytes, each cut
 * one ending in a note that it was cut. `literals` are [start, end) in `text`, quotes included. Null if it can't fit.
 */
export function shorten(text, literals, max) {
  const NOTE = " … (cut: too long for the viewer)", NB = utf8(NOTE);
  let over = utf8(text) - max;
  if (over <= 0) return text;
  const cuts = new Map();
  for (const [s, e] of [...literals].sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))) {
    if (over <= 0) break;
    const body = text.slice(s + 1, e - 1), size = utf8(body);
    if (size <= NB + 16) break;
    // Keep what is left of it after the cut and the note, in whole characters, and never half an escape.
    let keep = Math.max(16, size - over - NB - 8);
    let kept = "", bytes = 0;
    for (const ch of body) {
      const b = utf8(ch);
      if (bytes + b > keep) break;
      kept += ch;
      bytes += b;
    }
    kept = kept.replace(/'+$/, (q) => q.length % 2 ? q.slice(1) : q).replace(/\\+$/, (q) => q.length % 2 ? q.slice(1) : q);
    cuts.set(s, [e, `'${kept}${NOTE}'`]);
    over -= size - utf8(kept) - NB;
  }
  let out = "", at = 0;
  for (const [s, [e, lit]] of [...cuts.entries()].sort((a, b) => a[0] - b[0])) {
    out += text.slice(at, s) + lit;
    at = e;
  }
  out += text.slice(at);
  return utf8(out) <= max ? out : null;
}

/**
 * The chunks pg_query is handed for `sql`: whole statements, at most `lines` lines (a statement longer alone) and
 * `bytes` UTF-8 bytes each. {text, offset, line, first, count}: offset is where it starts in `sql` (JS index, as
 * Liam's converter counts), line its first line, first and count the statements in it. A statement over `bytes`
 * alone is shortened ({cut: true}); one that can't be is {tooBig: its bytes}.
 */
export function chunks(sql, lines = 500, bytes = CHUNK_BYTES) {
  const stmts = statements(sql);
  const out = [];
  let cur = null, line = 1;
  const newlines = (s) => {
    let k = 0;
    for (let j = s.indexOf("\n"); j >= 0; j = s.indexOf("\n", j + 1)) k++;
    return k;
  };
  stmts.forEach((st, idx) => {
    const text = sql.slice(st.start, st.end), size = utf8(text), nl = newlines(text);
    if (size > bytes) {
      if (cur) out.push(cur), cur = null;
      const rel = st.literals.map(([s, e]) => [s - st.start, e - st.start]);
      const short = shorten(text, rel, bytes);
      out.push(short === null ? { text, offset: st.start, line, first: idx, count: 1, bytes: size, tooBig: size }
        : { text: short, offset: st.start, line, first: idx, count: 1, bytes: utf8(short), cut: true });
    } else if (cur && cur.bytes + size <= bytes && cur.lines + nl <= lines) {
      cur.text += text;
      cur.bytes += size;
      cur.lines += nl;
      cur.count++;
    } else {
      if (cur) out.push(cur);
      cur = { text, offset: st.start, line, first: idx, count: 1, bytes: size, lines: nl };
    }
    line += nl;
  });
  if (cur) out.push(cur);
  return out.map(({ lines: _, ...c }) => c);
}

/** The first words of a chunk's first statement, for "it was reading …". */
const head = (text) => text.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, "").split("\n")[0].slice(0, 80).replace(/\s*\(\s*$/, "");

const failed = (c, why) => new Error(`The model's parser failed: ${why} (line ${c.line} of the converted model, at ${head(c.text)})`);

/**
 * Liam's processSQLInChunks(sqlInput, chunkSize, callback), on chunks() instead of 500-line cuts. The callback is
 * Liam's: (chunk, chunkOffset) => [retryOffset, readOffset, errors]. Returns the errors, the first stopping it.
 */
export const processSQLInChunks = async (sqlInput, chunkSize, callback) => {
  if (sqlInput === "") return [];
  const list = chunks(sqlInput, chunkSize);
  const of = list.reduce((k, c) => k + c.count, 0);
  for (const c of list) {
    hooks.progress?.({ read: c.first, of, at: head(c.text), bytes: c.bytes });
    if (c.tooBig) return [failed(c, `one statement is ${Math.ceil(c.tooBig / 1024)} KB, more than the ${CHUNK_BYTES / 1024} KB it can read at once, and has no long text to shorten`)];
    let [retryOffset, readOffset, errors] = await callback(c.text, c.offset);
    // The last statement had no ";" (only the input's last can): Liam leaves it unread, so read it with one.
    if (retryOffset === null && readOffset !== null && !errors.length) [retryOffset, readOffset, errors] = await callback(c.text + ";", c.offset);
    if (errors.length) return errors.map((e) => failed(c, String(e?.message ?? e)));
    if (retryOffset !== null) return [failed(c, "it couldn't read a statement")];
  }
  hooks.progress?.({ read: of, of, at: "", bytes: 0 });
  return [];
};
