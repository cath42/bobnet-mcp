import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// BOB-363 2.1, BOB-409 c2: every colour, font size and shadow is tokens.css's, and the old names are gone. A search over public/.

const at = join(process.cwd(), "public");
const read = (f: string) => readFileSync(join(at, f), "utf8");
const files = readdirSync(at);
const css = files.filter((f) => f.endsWith(".css") && f !== "tokens.css");
const scripts = files.filter((f) => f.endsWith(".js"));
const bare = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
/** Each place in a file that matches, as file:line and what stands there. */
const found = (list: string[], re: RegExp, but: (hit: string) => boolean = () => false) =>
  list.flatMap((f) => bare(f).split("\n").flatMap((l, i) => [...l.matchAll(re)].filter((m) => !but(m[0])).map((m) => `${f}:${i + 1} ${m[0]}`)));

const NAMED = "white|black|red|green|blue|gr[ae]y|silver|orange|yellow|purple|teal|navy|maroon|olive|lime|aqua|fuchsia|pink|brown|gold";

describe("the look's values (BOB-363 2.1)", () => {
  it("has style sheets to look through", () => {
    expect(css).toEqual(expect.arrayContaining(["style.css", "components.css"]));
    expect(scripts).toEqual(expect.arrayContaining(["app.js", "library.js", "pieces.js"]));
  });

  it("finds none of the old names, in no file", () => {
    expect(found([...css, ...scripts, "tokens.css", "index.html"], /--(accent|ok|warn|radius|working|ag-\d|k-(build|design|review|retro))(?![\w-])/g)).toEqual([]);
  });

  it("finds a colour in tokens.css only", () => {
    expect(found(css, /#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\b(rgb|hsl)a?\(|\b(hwb|lab|lch|oklab|oklch|color)\(/gi)).toEqual([]);
    expect(found(css, new RegExp(`:[^;{}]*(?<![\\w-])(${NAMED})(?![\\w-])[^;{}]*[;}]`, "g"))).toEqual([]);
    expect(found(scripts, new RegExp(`(["'\`])(#[0-9a-f]{3}|#[0-9a-f]{6}|(rgb|hsl)a?\\([^"'\`]*)\\1|\\b(color|fill|stroke|background)"?: ?"(${NAMED})"`, "gi"))).toEqual([]);
  });

  it("finds a font size in tokens.css only: elsewhere its name, or a share of the text it stands in", () => {
    expect(found(css, /(?<![\w-])font(-size)?:[^;}]*?(?<![\w.-])[\d.]+(px|pt|rem|vw|vh)[^;}]*/g, (hit) => /^font: \d+ var\(--z-[\w-]+\)\/\d+px var\(--\w+\)$/.test(hit))).toEqual([]);
    expect(found(scripts, /font-?size"?: ?["'`]?\d|"?\bfont"?: ?["'`]\d/gi)).toEqual([]);
  });

  it("finds a shadow in tokens.css only: elsewhere its name, or a ring or an edge, which has no blur", () => {
    const own = (hit: string) => hit.replace(/^[^:]*:\s*/, "").split(/,(?![^()]*\))/).every((part) => {
      const lengths = part.replace(/var\([^)]*\)/g, " V ").trim().split(/\s+/).filter((x) => /^-?[\d.]/.test(x));
      return !lengths[2] || parseFloat(lengths[2]) === 0;
    });
    expect(found(css, /(?<![\w-])(box|text)-shadow:[^;}]*/g, own)).toEqual([]);
    expect(found(css, /drop-shadow\(/g)).toEqual([]);
  });

  it("gives the browser's bar the band's colour, light and dark", () => {
    const band = [...read("tokens.css").matchAll(/--band: (#[0-9a-f]{6});/g)].map((m) => m[1]);
    expect([...read("index.html").matchAll(/name="theme-color" content="(#[0-9a-f]{6})"/g)].map((m) => m[1])).toEqual(band);
  });

  it("uses no value that has no name in tokens.css or in the sheet", () => {
    const all = [...css, "tokens.css", ...scripts].map(bare).join("\n");
    const named = new Set([...all.matchAll(/["'`{;\s](--[\w-]+)["'`]?\s*[:,]/g)].map((m) => m[1]));
    expect([...new Set([...all.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((x) => !named.has(x!) && !x!.endsWith("-"))).toEqual([]);
  });
});
