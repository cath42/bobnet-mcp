// Screenshots of BOB-456's prototype, and its checks: page errors, requests outside, sideways scroll, tap sizes, the two taps to a flip that ends.
//   node design/BOB-456/tools/shots.mjs
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "../shots"), pub = join(here, "../prototype"), tmp = await mkdtemp(join(tmpdir(), "bob456-"));
const { chromium } = await import(join(here, "../../../packages/broker/node_modules/playwright-core/index.mjs"));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (q, r) => { const p = new URL(q.url, "http://x").pathname; try { const b = await readFile(join(pub, p === "/" ? "index.html" : p)); r.writeHead(200, { "content-type": types[extname(p) || ".html"] ?? "text/plain" }).end(b); } catch { r.writeHead(404).end(); } }).listen(0);
const base = `http://localhost:${server.address().port}/`, W = { 390: [390, 844, true], 1024: [1024, 768, true], 1440: [1440, 900, false] };
const wide = ["up", "running", "failed"], states = ["up", "running", "done", "off-done", "failed", "crashed", "off", "off-running", "stayed", "cannot", "limit", "back", "blink", "first", "late", "older"];
const browser = await chromium.launch(), bad = [];
try {
  for (const [w, [width, height, touch]] of Object.entries(W)) for (const dark of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch, isMobile: w === "390", colorScheme: dark ? "dark" : "light", reducedMotion: "reduce" }), page = await ctx.newPage();
    page.on("pageerror", (e) => bad.push(`${w} ${e.message}`));
    page.on("request", (q) => { if (!q.url().startsWith(base)) bad.push(`outside: ${q.url()}`); });
    page.on("response", (r) => { if (r.status() > 399) bad.push(`${r.status()} ${r.url()}`); });
    const shot = async (name) => { const png = join(tmp, "x.png"); await page.screenshot({ path: png }); execFileSync("cwebp", ["-quiet", "-q", "82", png, "-o", join(out, `${name}-${w}${dark ? "-dark" : ""}.webp`)]); };
    for (const [i, id] of states.entries()) {
      if (dark ? !["up", "failed"].includes(id) || w === "1024" : w !== "390" && !wide.includes(id)) continue;
      await page.goto(`${base}?s=${id}`);
      await page.evaluate(() => document.fonts.ready);
      const n = String(i + 1).padStart(2, "0");
      await shot(`${n}-${id}`);
      for (const x of await page.evaluate(() => {
        const o = [];
        if (document.documentElement.scrollWidth > innerWidth) o.push("scrolls sideways");
        for (const el of document.querySelectorAll("#poe button, #poe a")) { const r = el.getBoundingClientRect(), a = getComputedStyle(el, "::after"), tall = r.height + (a.content !== "none" && a.position === "absolute" ? -2 * parseFloat(a.top) : 0); if (tall < 43.5) o.push(`tap ${Math.round(tall)} px: ${el.textContent}`); }
        const p = document.getElementById("poe"), sw = document.getElementById("switch"); if (p && innerWidth < 760 && p.getBoundingClientRect().bottom > sw.getBoundingClientRect().top) o.push(`poe ends below the first screen: ${Math.round(p.getBoundingClientRect().bottom)}`);
        return o; })) bad.push(`${w} ${id}: ${x}`);
      if (!dark && (id === "up" || (w === "390" && ["crashed", "off"].includes(id)))) {
        await page.locator("#poe button").first().click();
        const fits = await page.evaluate(() => { const d = document.getElementById("confirm"); return d.scrollHeight <= d.clientHeight; });
        if (!fits) bad.push(`${w} ${id}: the question scrolls`);
        await shot(`${n}-${id}-question`);
        if (id === "up" && w === "390") { // The second tap; it ends.
          await page.locator("#confirm button.primary").click();
          await page.waitForFunction(() => /poe is up on ubu2/.test(document.getElementById("poe")?.textContent), null, { timeout: 30_000 });
          console.log("two taps: up on ubu2");
        }
      }
    }
    await ctx.close();
  }
} finally { await browser.close(); server.close(); await rm(tmp, { recursive: true, force: true }); }
console.log(bad.length ? bad.join("\n") : "no fault");
