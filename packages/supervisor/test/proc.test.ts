import { describe, expect, it } from "vitest";
import { runCommand } from "../src/proc.ts";

// runCommand's stdout lines (BOB-347): what a land command's marker is read from.

const lines = async (script: string) => {
  const got: string[] = [];
  const r = await runCommand(["/bin/sh", "-c", script], process.cwd(), { PATH: process.env["PATH"] ?? "" }, 10_000, (l) => got.push(l));
  return { got, r };
};

describe("runCommand's lines", () => {
  it("splits stdout at newlines across chunks, drops one trailing \\r, and gives a last line without a newline at the end", async () => {
    const { got, r } = await lines(`printf 'a\\r\\nb'; sleep 0.1; printf 'c\\n\\nd\\r\\r\\n'; sleep 0.1; printf 'e'`);
    expect(got).toEqual(["a", "bc", "", "d\r", "e"]);
    expect(r).toEqual({ code: 0, output: "a\r\nbc\n\nd\r\r\ne", timedOut: false });
  });

  it("hears stdout only; the output keeps both", async () => {
    const { got, r } = await lines(`echo out; echo err >&2; exit 3`);
    expect(got).toEqual(["out"]);
    expect(r.code).toBe(3);
    expect(r.output).toContain("err");
  });

  it("keeps a character split across chunks whole", async () => {
    const { got } = await lines(`printf '\\303'; sleep 0.1; printf '\\270\\n'`);
    expect(got).toEqual(["ø"]);
  });
});
