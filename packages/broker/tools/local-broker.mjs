// The broker of this checkout on a port of its own, with an empty board in memory, for tests that need the real one from
// another process (client/test/voice-program.test.ts). It prints one line of JSON, { port, jwts }, and ends when its
// stdin closes. Cloudflare Access isn't there: who opens a socket sends the JWT itself, "owner", "mbp-1" or "mbp-2".
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { convertV4MiniflareOptions, Miniflare, Response } from "miniflare";

// esbuild isn't the broker's own dependency; pnpm keeps it beside those that are.
const PNPM = new URL("../../../node_modules/.pnpm/", import.meta.url).pathname;
const esbuild = createRequire(import.meta.url)(`${PNPM}${readdirSync(PNPM).filter((x) => x.startsWith("esbuild@")).sort().at(-1)}/node_modules/esbuild`);
const BROKER = new URL("..", import.meta.url).pathname;
const built = await esbuild.build({ entryPoints: [`${BROKER}src/index.ts`], bundle: true, format: "esm", target: "es2024", write: false, external: ["cloudflare:*", "node:*"], conditions: ["workerd", "worker", "browser"] });

const TEAM = "https://bobnet-test.cloudflareaccess.com";
const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256", use: "sig" };
const sign = (claims) => new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "test" }).setIssuer(TEAM).setAudience("test-aud").setIssuedAt().setExpirationTime("2h").sign(privateKey);

const mf = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1", port: 0, cf: false,
  workers: [{
    name: "bobnet-broker", modules: [{ type: "ESModule", path: "index.js", contents: built.outputFiles[0].text }], compatibilityDate: "2026-10-01",
    durableObjects: { BROKER: { className: "Broker", useSQLite: true }, BOARD: { className: "Board", useSQLite: true } },
    bindings: {
      ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "test-aud", OWNER_EMAIL: "owner@example.com",
      LAPTOP_TOKENS: JSON.stringify({ "token-1.access": "mbp-1", "token-2.access": "mbp-2" }),
      TOOLS_ASK: { "guppy-tools@mbp-1": "poe@mbp-1" },
    },
    outboundService: (req) => (req.url === `${TEAM}/cdn-cgi/access/certs` ? Response.json({ keys: [jwk] }) : new Response("blocked", { status: 502 })),
  }],
}));
const url = await mf.ready;
const jwts = { owner: await sign({ email: "owner@example.com", sub: "u" }), "mbp-1": await sign({ common_name: "token-1.access", sub: "" }), "mbp-2": await sign({ common_name: "token-2.access", sub: "" }) };
process.stdout.write(`${JSON.stringify({ port: Number(url.port), jwts })}\n`);
process.stdin.resume().on("end", async () => {
  await mf.dispose();
  process.exit(0);
});
