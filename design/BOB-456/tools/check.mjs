// Without a browser: each state's words, the question, and a flip in two taps. node design/BOB-456/tools/check.mjs
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, "../prototype"), nm = join(here, "../../../packages/broker/node_modules");
const { Window } = await import(pathToFileURL(join(nm, "happy-dom/lib/index.js")).href);
const win = new Window({ url: "http://x/", width: 390, height: 844 });
win.document.write((await readFile(join(pub, "index.html"), "utf8")).replace(/<(link|script)[^>]*>(<\/script>)?/g, ""));
for (const k of ["document", "location", "history", "Node"]) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true });
globalThis.scrollTo = () => {};
await import(pathToFileURL(join(pub, "page.js")).href);
const { STATES } = await import(pathToFileURL(join(pub, "sample.js")).href);
const doc = win.document, words = (el) => [...(el?.querySelectorAll("h2, b, p, button, a, blockquote, .poe-t") ?? [])].filter((x) => !x.closest("p, b, a, button, blockquote, .poe-t") || x.matches("p, .poe-t, button, blockquote, a.btn, h2")).map((x) => (x.tagName === "BUTTON" ? `[${x.textContent}]` : x.textContent)).join(" | ").replace(/\u00a0/g, " ");
const pick = doc.getElementById("pick");
for (const [i, [id]] of STATES.entries()) {
  pick.value = String(i); pick.dispatchEvent(new win.Event("change"));
  const n = doc.querySelectorAll("#poe").length;
  console.log(`\n## ${id} (${n})\n${words(doc.getElementById("poe"))}`);
  if (n > 1 || (n === 0) !== (id === "older")) throw new Error(`${id}: ${n} places`);
  for (const b of [...doc.querySelectorAll("#poe button")]) { const fk = b.getAttribute("data-fk"); doc.querySelector(`#poe [data-fk="${fk}"]`).click(); console.log("   ?", words(doc.getElementById("confirm"))); doc.getElementById("confirm").close(); }
}
process.exit(0);
