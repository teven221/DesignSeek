import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // 与 tsconfig 的 @/* 别名一致，lib 代码可同时被 Next 与 vitest 解析
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    include: ["lib/**/*.test.ts"],
    environment: "node",
  },
});
