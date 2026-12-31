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
  // Side by side, one page each: the flip that runs to its end takes 16 s by itself.
  await Promise.all(Object.entries(W).flatMap(([w, [width, height, touch]]) => [false, true].map(async (dark) => {
    if (dark && w === "1024") return;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch, isMobile: w === "390", colorScheme: dark ? "dark" : "light", reducedMotion: "reduce" }), page = await ctx.newPage();
    ctx.on("weberror", (e) => bad.push(`${w} ${e.error().message}`));
    ctx.on("request", (q) => { if (!q.url().startsWith(base)) bad.push(`outside: ${q.url()}`); });
    ctx.on("response", (r) => { if (r.status() > 399) bad.push(`${r.status()} ${r.url()}`); });
    const press = (x) => (touch ? x.tap() : x.click());
    const shot = async (name, page_ = page) => { const png = join(tmp, `${name}-${w}-${dark}.png`); await page_.screenshot({ path: png }); execFileSync("cwebp", ["-quiet", "-q", "82", png, "-o", join(out, `${name}-${w}${dark ? "-dark" : ""}.webp`)]); };
    const flips = async () => { // Two taps, and it ends; then the bar's next.
      const p = await ctx.newPage();
      await p.goto(`${base}?s=up`);
      await press(p.locator("#poe button").first());
      await press(p.locator("#confirm button.primary"));
      await p.waitForFunction(() => /poe is up on ubu2/.test(document.getElementById("poe")?.textContent), null, { timeout: 30_000 });
      console.log("two taps by touch: up on ubu2");
      await shot("17-after-two-taps", p);
      await press(p.locator("#switch button").last());
      if (!/^2 of/.test(await p.locator("#pick option:checked").textContent())) bad.push(`${w}: the bar's next doesn't step`);
    };
    const flip = w === "390" && !dark ? flips().catch((e) => bad.push(`the flip: ${e.message}`)) : null;
    for (const [i, id] of states.entries()) {
      if (dark ? !["up", "failed"].includes(id) : w !== "390" && !wide.includes(id)) continue;
      await page.goto(`${base}?s=${id}`);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: "* { -webkit-tap-highlight-color: transparent; }" }); // Chrome's flash after a tap, not ours.
      const n = String(i + 1).padStart(2, "0");
      await shot(`${n}-${id}`);
      for (const x of await page.evaluate(() => {
        const o = [];
        if (document.documentElement.scrollWidth > innerWidth) o.push("scrolls sideways");
        for (const el of document.querySelectorAll("#poe button, #poe a")) { const r = el.getBoundingClientRect(), a = getComputedStyle(el, "::after"), tall = r.height + (a.content !== "none" && a.position === "absolute" ? -2 * parseFloat(a.top) : 0); if (tall < 43.5) o.push(`tap ${Math.round(tall)} px: ${el.textContent}`); }
        // The bar whole on the screen; and the main button (without one, the whole piece) above it.
        const sw = document.getElementById("switch").getBoundingClientRect(), p = document.querySelector("#poe .primary") ?? document.getElementById("poe");
        if (sw.height < 44 || sw.bottom > innerHeight + 1) o.push(`the bar is ${Math.round(sw.height)} px high and ends at ${Math.round(sw.bottom)}`);
        if (p && innerWidth < 760 && p.getBoundingClientRect().bottom > sw.top) o.push(`below the first screen: ${Math.round(p.getBoundingClientRect().bottom)}`);
        return o; })) bad.push(`${w} ${id}: ${x}`);
      if (!dark && (id === "up" || (w === "390" && ["crashed", "off"].includes(id)))) {
        await press(page.locator("#poe button").first());
        const fits = await page.evaluate(() => { const d = document.getElementById("confirm"); return d.scrollHeight <= d.clientHeight; });
        if (!fits) bad.push(`${w} ${id}: the question scrolls`);
        await shot(`${n}-${id}-question`);
      }
    }
    await flip;
    await ctx.close();
  })));
} finally { await browser.close(); server.close(); await rm(tmp, { recursive: true, force: true }); }
console.log(bad.length ? bad.join("\n") : "no fault");
