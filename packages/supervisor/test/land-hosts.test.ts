import { describe, expect, it } from "vitest";
import { parseSupervisorConfig } from "../src/config.ts";

// BOB-190 build B, ADR 0020: a land placed by load on another laptop's supervisor, its commit sent
// through the project's git remote. The config (B2) here; the host and the placer in land-remote.test.ts.

const parse = (text: string) => parseSupervisorConfig(text, (d) => d);
const PROJECT = (land: string) => `orchestrator: Bob
projects:
  bobnet:
    path: /work/bobnet
    land: ${land}
    roles: { luigi: { dir: /work/bobnet/packages } }
  books:
    path: /work/books
    roles: { ann: { dir: /work/books/ann } }
`;

describe("the config (ADR 0020 §7, design §8; BOB-290)", () => {
  it("defaults keep every land on the Mac: no land_hosts, land.linux false, no prepare, room under 0.7 per core", () => {
    const c = parse(PROJECT("{ command: [land] }"));
    expect(c.landHosts).toEqual([]);
    expect(c.landRoomLoad).toBe(0.7);
    expect(c.projects.get("bobnet")!.land).toMatchObject({ linux: false, prepare: undefined });
    expect(c.remoteLand.size).toBe(0);
  });

  it("reads land_hosts in order, and refuses one that isn't a laptop name", () => {
    expect(parse(`land_hosts: [ubu1, ubu2]\n${PROJECT("{ command: [land] }")}`).landHosts).toEqual(["ubu1", "ubu2"]);
    expect(() => parse(`land_hosts: ["ubu 1"]\n${PROJECT("{ command: [land] }")}`)).toThrow(/must be a laptop name/);
  });

  it("reads land_room_load, a positive number", () => {
    expect(parse(`land_room_load: 0.5\n${PROJECT("{ command: [land] }")}`).landRoomLoad).toBe(0.5);
    expect(() => parse(`land_room_load: 0\n${PROJECT("{ command: [land] }")}`)).toThrow();
    expect(() => parse(`land_room_load: high\n${PROJECT("{ command: [land] }")}`)).toThrow();
  });

  it("reads land.linux and land.prepare", () => {
    const land = parse(PROJECT("{ command: [land], target: origin/v2, linux: true, prepare: [pnpm, install, --frozen-lockfile] }")).projects.get("bobnet")!.land!;
    expect(land).toMatchObject({ linux: true, prepare: ["pnpm", "install", "--frozen-lockfile"], target: { remote: "origin", branch: "v2" } });
    expect(() => parse(PROJECT("{ command: [land], linux: yes }"))).toThrow();
    expect(() => parse(PROJECT("{ command: [land], prepare: [] }"))).toThrow();
  });

  it("reads a remote entry's land: [projects], by lowercase address, alone or beside other grants", () => {
    const c = parse(`${PROJECT("{ command: [land] }")}remote:\n  supervisor@MBP-1: { land: [bobnet] }\n  supervisor@mbp-2: { upgrade: true, land: [bobnet] }\n  supervisor@mbp-3: { upgrade: true }\n`);
    expect(c.remoteLand).toEqual(new Map([["supervisor@mbp-1", new Set(["bobnet"])], ["supervisor@mbp-2", new Set(["bobnet"])]]));
    expect(c.remote.has("supervisor@mbp-1")).toBe(true);
    expect(() => parse(`${PROJECT("{ command: [land] }")}remote:\n  supervisor@mbp-1: { land: [] }\n`)).toThrow();
  });

  it("refuses a land grant for a project that isn't configured, as spawn's is, and for one with no land command here", () => {
    expect(() => parse(`${PROJECT("{ command: [land] }")}remote:\n  supervisor@mbp-1: { land: [helix] }\n`)).toThrow("remote.supervisor@mbp-1.land: no project helix");
    expect(() => parse(`${PROJECT("{ command: [land] }")}remote:\n  supervisor@mbp-1: { spawn: { helix: [x] } }\n`)).toThrow("remote.supervisor@mbp-1: no project helix");
    expect(() => parse(`${PROJECT("{ command: [land] }")}remote:\n  supervisor@mbp-1: { land: [books] }\n`)).toThrow("remote.supervisor@mbp-1.land: books has no land command here");
  });
});
