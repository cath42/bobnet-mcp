import { readdirSync, readFileSync } from "node:fs";
import { findSecret, toolsAskId } from "@bobnet/protocol";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import type { JsonSchemaType } from "@modelcontextprotocol/sdk/validation";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fitsSize, isErrorStatus, RESULT_MAX_BYTES, resultBytes, VOICE_SCHEMAS, type VoiceResult, type VoiceToolName } from "../src/voice-schemas.ts";

// The example results that Guppy's tests use too (BOB-445): each is one that its tool can give.

const dir = new URL("../examples/voice-tools/", import.meta.url);
const read = (file: string): unknown => JSON.parse(readFileSync(new URL(file, dir), "utf8"));
interface Example {
  file: string;
  tool: VoiceToolName;
  case: string;
  status: string;
  isError: boolean;
  input: Record<string, unknown>;
}
const index = read("index.json") as Example[];
const tools = Object.keys(VOICE_SCHEMAS) as VoiceToolName[];
const inProgram = (e: Example) => VOICE_SCHEMAS[e.tool].result.parse(read(e.file)) as VoiceResult<VoiceToolName>;

describe("the voice tools' example results", () => {
  it("are all in the index, once, and cover every status of every tool", () => {
    expect(index.map((e) => e.file).sort()).toEqual(readdirSync(dir).filter((f) => f !== "index.json").sort());
    for (const tool of tools) {
      const statuses = VOICE_SCHEMAS[tool].output.shape["status"] as z.ZodEnum;
      expect(new Set(index.filter((e) => e.tool === tool).map((e) => e.status)), tool).toEqual(new Set(statuses.options));
    }
  });

  it.each(index)("$file fits its schema, its size and its isError", (e) => {
    const result = inProgram(e);
    expect(result).toEqual(read(e.file));
    expect(result.status).toBe(e.status);
    expect(isErrorStatus(result.status)).toBe(e.isError);
    expect(fitsSize(result), `${resultBytes(result)} bytes`).toBe(true);
    // As an MCP client checks it: against the JSON Schema that the server lists.
    const listed = z.toJSONSchema(VOICE_SCHEMAS[e.tool].output) as unknown as JsonSchemaType;
    expect(new AjvJsonSchemaValidator().getValidator(listed)(result)).toMatchObject({ valid: true });
    expect(VOICE_SCHEMAS[e.tool].input.safeParse(e.input).success).toBe(true);
  });

  it("speak of no read-back and no confirmation (BOB-458 AC 5)", () => {
    for (const file of readdirSync(dir)) expect(readFileSync(new URL(file, dir), "utf8"), file).not.toMatch(/read(ing)?[ -]?(it )?back|confirm/i);
  });

  it("say what their input asked for, and nothing that contradicts it", () => {
    for (const e of index) {
      const result = inProgram(e);
      if ("recorded" in result) {
        const { request_id, version, replaces, option = null, words, ...asked } = e.input as Record<string, string>;
        expect(result.recorded, e.file).toMatchObject({ ...asked, option, words: words!.trim() });
        expect(Date.parse(result.undo_until) - Date.parse(result.recorded.at), e.file).toBe(24 * 3600_000);
      }
      if (result.status === "sent") expect([result.request_id, result.message_id], e.file).toEqual([e.input["request_id"], toolsAskId(String(e.input["request_id"]))]);
      if (e.tool === "ask_poe") expect(findSecret(String(e.input["words"])) !== null, e.file).toBe(result.status === "looks_secret");
      if ("replies" in result) for (const id of (e.input["told"] as string[] | undefined) ?? []) expect(result.replies.map((r) => r.id)).not.toContain(id);
      if ("total" in result) expect(result.items.length + result.more, e.file).toBe(result.total);
      if ("item" in result) {
        const { item } = result;
        expect([item.project, item.ref], e.file).toEqual([e.input["project"], e.input["ref"]]);
        expect(item.answer !== null, e.file).toBe(item.state === "answered" || item.state === "done");
        if (["changed", "unknown_option", "taken_back"].includes(result.status)) expect(item.state, e.file).toBe("open");
        if (result.status === "changed") expect(item.version, e.file).not.toBe(e.input["version"]);
      }
    }
  });
});

describe("the voice tools' sizes", () => {
  const { item } = read("question.ok.json") as { item: NonNullable<Extract<VoiceResult<"question">, { status: "ok" }>>["item"] };
  const long = "x".repeat(RESULT_MAX_BYTES);

  it("count bytes, and let through only what is never cut", () => {
    expect(resultBytes({ a: "é" })).toBe(10);
    expect(fitsSize({ status: "ok", item: { ...item, text: long } })).toBe(false);
    expect(fitsSize({ status: "ok", item: { ...item, text: long, context: "…", context_cut: true } })).toBe(true);
    expect(fitsSize({ status: "ok", item: { ...item, text: long, context: null } })).toBe(true);
    expect(fitsSize({ status: "failed", message: long })).toBe(false);
    const reply = { id: "m_1", request_id: "0b6e2a52-6f0e-4a0e-9d4e-1f0c1b1f7a11", at: "2026-12-28T21:43:50.010Z", age: "4 min", text: "é".repeat(16384) };
    expect(fitsSize({ status: "ok", replies: [reply], more: 1 })).toBe(true);
    expect(fitsSize({ status: "ok", replies: [reply, reply], more: 0 })).toBe(false);
  });
});

describe("the voice tools' schemas", () => {
  it("are listed as objects, so that the SDK shows them, with every field of every status", () => {
    for (const tool of tools) {
      const { input, output, result } = VOICE_SCHEMAS[tool];
      expect(z.toJSONSchema(input)).toMatchObject({ type: "object" });
      expect(z.toJSONSchema(output)).toMatchObject({ type: "object", required: ["status"], additionalProperties: false });
      for (const { shape } of result.options as readonly z.ZodObject[]) expect(Object.keys(output.shape)).toEqual(expect.arrayContaining(Object.keys(shape)));
    }
  });

  it("refuse a field that the status doesn't have, and an input that doesn't fit", () => {
    expect(VOICE_SCHEMAS.waiting.result.safeParse({ status: "ok", total: 0, items: [], more: 0, elsewhere: 0, message: "no" }).success).toBe(false);
    expect(VOICE_SCHEMAS.question.result.safeParse({ status: "recorded" }).success).toBe(false);
    expect(VOICE_SCHEMAS.waiting.input.parse({})).toEqual({ limit: 5 });
    expect(VOICE_SCHEMAS.waiting.input.safeParse({ limit: 11 }).success).toBe(false);
    expect(VOICE_SCHEMAS.recent.input.parse({})).toEqual({ hours: 24 });
    const answer = index.find((e) => e.file === "record_answer.recorded.json")!.input;
    expect(VOICE_SCHEMAS.record_answer.input.safeParse({ ...answer, version: 51230 }).success).toBe(false);
    expect(VOICE_SCHEMAS.record_answer.input.safeParse({ ...answer, words: "  " }).success).toBe(false);
    expect(VOICE_SCHEMAS.record_answer.input.safeParse({ ...answer, words: "x".repeat(4001) }).success).toBe(false);
    expect(VOICE_SCHEMAS.record_answer.input.safeParse({ ...answer, request_id: "1" }).success).toBe(false);
  });
});
