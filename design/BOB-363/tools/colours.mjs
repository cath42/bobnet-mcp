// Usage's agent colours, read from tokens.css: every pair must stay apart for normal, protan, deutan and tritan vision (Machado 2009), and each show on its surface.
//   node design/BOB-363/tools/colours.mjs
import { readFile } from "node:fs/promises";
const css = await readFile(new URL("../prototype/tokens.css", import.meta.url), "utf8"), [light, dark] = css.split("@media (prefers-color-scheme: dark)");
const MATRIX = { normal: [1, 0, 0, 0, 1, 0, 0, 0, 1], protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998], deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881], tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039] };
const lin = (h) => [1, 3, 5].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }), lum = (h) => { const [r, g, b] = lin(h); return .2126 * r + .7152 * g + .0722 * b; };
const oklab = (c) => { const [r, g, b] = c.map((x) => Math.max(0, Math.min(1, x))), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
let bad = 0;
for (const [name, part] of [["light", light], ["dark", dark]]) {
  const v = (n) => new RegExp(`--${n}: (#[0-9a-f]{6})`).exec(part)[1], set = [1, 2, 3, 4, 5, 6].map((n) => v(`c${n}`)), surface = lum(v("surface"));
  for (const [kind, m] of Object.entries(MATRIX)) { const seen = set.map((h) => { const c = lin(h); return oklab([0, 1, 2].map((i) => m[3 * i] * c[0] + m[3 * i + 1] * c[1] + m[3 * i + 2] * c[2])); }); let min = 99, pair = ""; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const d = 100 * Math.hypot(...seen[i].map((x, n) => x - seen[j][n])); if (d < min) [min, pair] = [d, `${i + 1} and ${j + 1}`]; } if (min < 9) bad++; console.log(name, kind, "closest", pair, min.toFixed(1), min < 9 ? "FAIL" : "ok"); }
  const low = Math.min(...set.map((h) => { const a = lum(h); return (Math.max(a, surface) + .05) / (Math.min(a, surface) + .05); })); if (low < 3) bad++; console.log(name, "least contrast on its card", low.toFixed(1));
}
process.exit(bad ? 1 : 0);
