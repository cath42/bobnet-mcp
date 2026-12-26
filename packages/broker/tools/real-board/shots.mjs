// node shots.mjs <scratch> <outdir> <routes.json> [widths]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
const [S, out, routesFile, ws = "390,1440"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const routes = JSON.parse(readFileSync(routesFile, "utf8")), log = [];
const browser = await chromium.launch();
for (const w of ws.split(",").map(Number)) for (const [name, hash] of Object.entries(routes)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 1000 ? 844 : 900 }, hasTouch: w < 1200, isMobile: w < 1200, deviceScaleFactor: w < 1000 ? 2 : 1 });
  const page = await ctx.newPage(), r = { w, name, hash, errors: [], frames: [], ops: {} }, sent = new Map();
  page.on("pageerror", (e) => r.errors.push("page: " + e.message));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && r.errors.push(`console ${m.type()}: ` + m.text()));
  page.on("requestfailed", (q) => r.errors.push("request failed: " + q.url()));
  page.on("response", (q) => q.status() >= 400 && r.errors.push(`${q.status()} ${q.url()}`));
  page.on("websocket", (s) => {
    s.on("framesent", ({ payload }) => { try { const f = JSON.parse(payload); if (f.rid) sent.set(f.rid, [Date.now(), f.op?.op ?? f.t, JSON.stringify(f.op ?? {}).slice(0, 160)]); } catch {} });
    s.on("framereceived", ({ payload }) => { try { const f = JSON.parse(payload); const q = sent.get(f.rid); if (q) { r.frames.push([q[1], Date.now() - q[0], payload.length, q[2]]); sent.delete(f.rid); if (f.t === "error") r.errors.push(`failed read ${q[1]} ${q[2]}: ${f.code} ${f.message}`); } } catch {} });
  });
  const t0 = Date.now();
  await page.goto("http://localhost:8799/" + hash);
  const settled = await page.waitForFunction(() => document.getElementById("conn").dataset.state === "live" && !/Reading (the|its|who|what)|Reading…/.test(document.getElementById("view").textContent), null, { timeout: 15000, polling: 20 }).then(() => true, () => false);
  r.first_ms = Date.now() - t0;
  await page.waitForTimeout(600);
  r.unanswered = [...sent.values()].map((x) => x[1] + " " + x[2]);
  Object.assign(r, { settled }, await page.evaluate(() => {
    const t = document.getElementById("view").innerText, W = document.documentElement.clientWidth;
    const words = [...t.matchAll(/.{0,40}(NaN|undefined|\bnull\b|\[object|Infinity|Invalid Date|(?<![\w.–-])-\d+ ?(min|h|d|s)\b).{0,40}/g)].map((m) => m[0]);
    const pct = [...t.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => +m[1]).filter((n) => n > 100);
    const over = [], cut = [];
    for (const el of document.querySelectorAll("body *")) {
      const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue;
      const cs = getComputedStyle(el);
      if (b.right > W + 1 && !el.closest("svg")) { let p = el.parentElement, inside = false; while (p) { const o = getComputedStyle(p).overflowX; if (o !== "visible" && p !== document.body && p !== document.documentElement) { inside = true; break; } p = p.parentElement; } if (!inside) over.push(`${el.tagName}.${el.className}`.slice(0, 60)); }
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== "visible" && cs.display !== "inline" && el.textContent.trim()) cut.push(`${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 50)}" ${el.clientWidth}<${el.scrollWidth} ${cs.overflowX}/${cs.textOverflow}`);
    }
    return { url: location.hash, height: document.documentElement.scrollHeight, sideways: document.documentElement.scrollWidth - W, words: words.slice(0, 12), pct: pct.slice(0, 12), over: over.slice(0, 8), cutN: cut.length, cut: cut.slice(0, 8), text: t };
  }));
  await page.screenshot({ path: `${out}/${name}-${w}.png`, clip: undefined });
  if (r.height > 1000) await page.screenshot({ path: `${out}/${name}-${w}-full.png`, fullPage: true, scale: "css" }).catch((e) => r.errors.push("shot: " + e.message));
  log.push(r);
  console.log(`${w} ${name} ${r.url} ${r.first_ms}ms settled=${settled} h=${r.height} side=${r.sideways} cut=${r.cutN}`, [...r.errors, ...r.words, ...r.pct.map((p) => p + "%"), ...r.over, ...r.unanswered.map((u) => "UNANSWERED " + u)].join(" | ").slice(0, 1500));
  await ctx.close();
}
writeFileSync(`${out}/log.json`, JSON.stringify(log, null, 1));
await browser.close();
