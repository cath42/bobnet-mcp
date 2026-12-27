import { afterAll } from "vitest";
import { fileTemp } from "../../test-temp/file.ts";

// What this file's tests make in the temp folder goes when the file is done, passed or failed (BOB-436).
afterAll(fileTemp());
