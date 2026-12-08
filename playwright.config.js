// End-to-end tests: the real app, started with Playwright's Electron support.
// Run with `npm run test:e2e`. On Linux without a display, use xvfb-run.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.js",
  // One app at a time: each test starts its own Electron with its own profile
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  outputDir: "test-results",
});
