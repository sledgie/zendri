import { defineConfig } from "@playwright/test";

// End-to-end tests drive the real Electron app (built files) — see tests/e2e/.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  use: { trace: "retain-on-failure", screenshot: "only-on-failure" },
});
