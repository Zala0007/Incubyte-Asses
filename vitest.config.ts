import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/*/tests/**/*.test.{ts,tsx}"],
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["apps/*/src/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "html"],
    },
  },
  esbuild: { jsx: "automatic" },
});
