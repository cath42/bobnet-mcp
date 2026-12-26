// The broker of this checkout with an empty board on http://localhost:8799, its state in argv 2. Started by real-board.sh.
import { createRequire } from "node:module";
import http from "node:http";
import net from "node:net";
import { readdirSync, writeFileSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { convertV4MiniflareOptions, Miniflare, Response } from "miniflare";
const S = process.argv[2];
// esbuild isn't the broker's own dependency; pnpm keeps it beside those that are.
const PNPM = new URL("../../../../node_modules/.pnpm/", import.meta.url).pathname;
const of = (name) => PNPM + readdirSync(PNPM).filter((x) => x.startsWith(name + "@")).sort().at(-1) + "/node_modules/" + name;
const esbuild = createRequire(import.meta.url)(of("esbuild"));
const B = new URL("../..", import.meta.url).pathname;
const built = await esbuild.build({ entryPoints: [B + "src/index.ts"], bundle: true, format: "esm", target: "es2024", write: false, external: ["cloudflare:*", "node:*"], conditions: ["workerd", "worker", "browser"], sourcemap: "inline" });
const TEAM = "https://bobnet-test.cloudflareaccess.com";
const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256", use: "sig" };
const sign = (c) => new SignJWT(c).setProtectedHeader({ alg: "RS256", kid: "test" }).setIssuer(TEAM).setAudience("test-aud").setIssuedAt().setExpirationTime("12h").sign(privateKey);
const owner = await sign({ email: "owner@example.com", sub: "u" }), laptop = await sign({ common_name: "token-1.access", sub: "" });
const mf = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1", port: 8798, cf: false,
  workers: [{
    name: "bobnet-broker", modules: [{ type: "ESModule", path: "index.js", contents: built.outputFiles[0].text }], compatibilityDate: "2026-10-01",
    durableObjects: { BROKER: { className: "Broker", useSQLite: true }, BOARD: { className: "Board", useSQLite: true } },
    assets: { directory: B + "public", binding: "ASSETS", run_worker_first: true, routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true } },
    bindings: { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "test-aud", OWNER_EMAIL: "owner@example.com", LAPTOP_TOKENS: JSON.stringify({ "token-1.access": "mbp-1" }) },
    outboundService: (req) => req.url === `${TEAM}/cdn-cgi/access/certs` ? Response.json({ keys: [jwk] }) : (console.log("OUTBOUND BLOCKED", req.url), new Response("blocked", { status: 502 })),
  }],
  resourcePersistencePath: S + "/state", defaultPersistRoot: S + "/state",
}));
await mf.ready;
const tok = (h) => (h["x-as"] === "laptop" ? laptop : owner);
const srv = http.createServer((req, res) => {
  const up = http.request({ host: "127.0.0.1", port: 8798, path: req.url, method: req.method, headers: { ...req.headers, "cf-access-jwt-assertion": tok(req.headers) } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on("error", (e) => { res.writeHead(599).end(String(e)); });
  req.pipe(up);
});
srv.requestTimeout = 0;
srv.on("upgrade", (req, sock, head) => {
  const s = net.connect(8798, "127.0.0.1", () => {
    let h = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) h += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    s.write(h + `cf-access-jwt-assertion: ${tok(req.headers)}\r\n\r\n`); if (head.length) s.write(head);
    s.pipe(sock); sock.pipe(s);
  });
  s.on("error", () => sock.destroy()); sock.on("error", () => s.destroy());
});
srv.listen(8799, "127.0.0.1", () => { writeFileSync(S + "/pid", String(process.pid)); console.log("ready", process.pid); });
