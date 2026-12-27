import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { globalSetup: ["../test-temp/run.ts"], setupFiles: ["./test/temp.ts"] },
});
