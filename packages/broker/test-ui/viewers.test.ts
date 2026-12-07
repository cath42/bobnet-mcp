// @vitest-environment node
// BOB-212 build B (ADR 0017 build task B4): the vendored viewers in a real Chromium, as the library page frames them,
// at 1280 and 390 wide. They fail on a LikeC4, Liam or DBML release that breaks them; each also runs alone with node.
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { frameTest } from "./frame-test.mjs";
import { liamAsIsTest } from "./liam-as-is-test.mjs";
import { LIMIT_MS, liamBigTest } from "./liam-big-test.mjs";
import { liamViewsTest } from "./liam-views-test.mjs";

describe("the vendored viewers (ADR 0017 §7)", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch();
  }, 60_000);
  afterAll(() => browser?.close());

  it("draws the sample's architecture in LikeC4, drills from a container into its components and zooms, at 1280 and 390 (frame-test)", async () => {
    const results = await frameTest(browser);
    expect(results.map((r: { width: number }) => r.width)).toEqual([1280, 390]);
  }, 180_000);

  it("draws the sample's 9 tables in Liam ERD as is: the exporter's DDL, Liam CLI's parse, a view's tab narrowed to its tables (BOB-344), a DBML error at its line, only Google Fonts refused (liam-as-is-test)", async () => {
    const results = await liamAsIsTest(browser);
    expect(results.map((r: { width?: number }) => r.width)).toEqual([1280, 390, undefined, undefined]);
    expect(results[2]).toEqual({ view: "lending", tables: 6 });
  }, 180_000);

  it("draws the data model's tabs on the library page: All tables, a view's own address and tables, Back, an unknown view, an empty one, at 1280, 768 and 390 (liam-views-test, BOB-344)", async () => {
    const results = await liamViewsTest(browser);
    expect(results.map((r: { width: number }) => r.width)).toEqual([1280, 768, 390, 1280, 390]);
  }, 240_000);

  it(`parses helix's model at BOB-320's stall, at 8.0.0's size and twice it, and adversarial layouts, each within ${LIMIT_MS / 1000} s and no chunk over 32 KiB; draws 8.0.0's 70 tables at 1280 and 390 (liam-big-test, BOB-341)`, async () => {
    const results = await liamBigTest(browser);
    expect(results.filter((r: { model?: string }) => r.model).length).toBe(6);
    expect(results.filter((r: { drawn?: string }) => r.drawn).map((r: { width: number }) => r.width)).toEqual([1280, 390]);
  }, 240_000);
});
