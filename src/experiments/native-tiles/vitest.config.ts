import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/experiments/native-tiles/*.test.ts"]
  }
});
