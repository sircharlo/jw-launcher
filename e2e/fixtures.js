// Starts JW Launcher for a test, with its own settings folder.
//
// Safety: in the main process, shell.openExternal, shell.openPath and the
// file dialogs are replaced with recorders before a test does anything, so
// no test opens Zoom, a web page or a file for real. No test may press Yes on
// "Shut down this computer?" or use Remote assistance: those run real
// commands and downloads.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test: base, expect, _electron: electron } = require("@playwright/test");
const { jwCdnResponse } = require("./jw-cdn");

const ROOT = path.join(__dirname, "..");

// Settings for a computer that is already set up
function setUpPrefs(overrides = {}) {
  return {
    username: "Ann Example",
    broadcastLang: "",
    autoRunAtBoot: false,
    linkArray: JSON.stringify([
      ["zoom", "Midweek meeting", "123 456 7890", "pass,word", "l1"],
      ["zoom", "Weekend meeting", "987 654 321", "pw2", "l2"],
    ]),
    scheduleArray: "[]",
    enableShutdown: false,
    enableRemoteAssistance: false,
    enableClose: false,
    ...overrides,
  };
}

async function installMainRecorders(app) {
  await app.evaluate(({ shell, dialog }) => {
    globalThis.__e2e = { opened: [], openedPaths: [], openDialog: null, saveDialog: null };
    shell.openExternal = async (url) => {
      globalThis.__e2e.opened.push(url);
    };
    shell.openPath = async (file) => {
      globalThis.__e2e.openedPaths.push(file);
      return "";
    };
    dialog.showOpenDialog = async () =>
      globalThis.__e2e.openDialog ?? { canceled: true, filePaths: [] };
    dialog.showSaveDialog = async () =>
      globalThis.__e2e.saveDialog ?? { canceled: true };
  });
}

// Requests from the window: jw-cdn gets canned answers, and everything else
// on https is refused, so the tests don't depend on outside services.
// (Routes on the Electron context don't catch this window's requests, and
// the window starts loading before they can be set: tests that need the
// canned answers from the start reload the window first.)
async function routeNetwork(page) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route(/^https:\/\/b\.jw-cdn\.org\/apis\/mediator\//, (route) => {
    const body = jwCdnResponse(route.request().url());
    // The page is a file:// page, so jw-cdn's CORS header is needed too
    return route.fulfill({
      status: body ? 200 : 404,
      headers: { "access-control-allow-origin": "*" },
      json: body ?? {},
    });
  });
}

const test = base.extend({
  // launchApp({ prefs }) starts the app; it is closed after the test
  // eslint-disable-next-line no-empty-pattern
  launchApp: async ({}, use, testInfo) => {
    const started = [];
    await use(async ({ prefs } = {}) => {
      const userData = fs.mkdtempSync(path.join(os.tmpdir(), "jwl-e2e-"));
      const prefsFile = path.join(userData, "prefs.json");
      if (prefs !== undefined) {
        fs.writeFileSync(
          prefsFile,
          typeof prefs === "string" ? prefs : JSON.stringify(prefs, null, 2),
        );
      }
      const app = await electron.launch({
        args: [
          // Keeps the window off the screen (see offscreen-window.js)
          "--require",
          path.join(__dirname, "offscreen-window.js"),
          ROOT,
          `--user-data-dir=${userData}`,
        ],
        cwd: ROOT,
      });
      started.push({ app, userData });
      await installMainRecorders(app);
      const page = await app.firstWindow();
      await routeNetwork(page);
      return {
        app,
        page,
        userData,
        prefsFile,
        readPrefs: () => JSON.parse(fs.readFileSync(prefsFile, "utf8")),
        // URLs the app asked the system to open
        opened: () => app.evaluate(() => globalThis.__e2e.opened),
        setDialogs: (dialogs) =>
          app.evaluate((_electron, values) => {
            Object.assign(globalThis.__e2e, values);
          }, dialogs),
      };
    });
    const failed = testInfo.status !== testInfo.expectedStatus;
    await Promise.all(
      started.map(async ({ app, userData }, i) => {
        // A failed test keeps a screenshot of each window it left open
        if (failed) {
          await app
            .windows()[0]
            ?.screenshot({ path: testInfo.outputPath(`app-${i + 1}.png`) })
            .catch(() => {});
        }
        await app.close().catch(() => {});
        fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }),
    );
  },
});

// Waits until startup is over. Startup ends in goAhead(), which fills in the
// version badge, then shows the home screen (or Settings) and turns the
// keyboard shortcuts on in the same step; the link buttons follow.
// (Action button shortcuts come after JW Broadcasting has loaded: wait for
// their letter before pressing one.)
async function waitForStartup(page) {
  await expect(page.locator("#version .badge")).toHaveText(/^v\d/);
  await expect(page.locator("#overlayPleaseWait")).toBeHidden();
  if (await page.locator("#overlaySettings").isHidden()) {
    const links = await page.locator(".links tbody tr").count();
    await expect(page.locator(".actions .buttonContainer")).toHaveCount(links);
  }
  return page;
}

module.exports = { test, expect, setUpPrefs, waitForStartup };
