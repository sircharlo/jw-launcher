// Only the Close button is pressed for real here. Shutdown and Remote
// assistance run real commands and downloads, so they are left alone.
const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

const withClose = (overrides) =>
  setUpPrefs({
    enableClose: true,
    enableShortcutClose: true,
    confirmClose: true,
    ...overrides,
  });

test("action buttons with a shortcut get letters from Z backwards", async ({ launchApp }) => {
  const { page } = await launchApp({
    prefs: withClose({ enableShortcutSettings: true }),
  });
  await waitForStartup(page);
  await expect(page.locator("#kbdClose")).toHaveText("Z");
  await expect(page.locator("#kbdSettings")).toHaveText("Y");

  await page.keyboard.press("y");
  await expect(page.locator("#overlaySettings")).toBeVisible();
});

test("Close asks first, and No keeps the app open", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: withClose() });
  await waitForStartup(page);
  await expect(page.locator("#kbdClose")).toHaveText("Z");
  await page.keyboard.press("z");
  const confirm = page.locator("#overlayConfirm");
  await expect(confirm).toBeVisible();
  await expect(page.locator("#overlayConfirmMessage")).toHaveText("Close JW Launcher?");
  // A risky action: No has the focus
  await expect(page.locator("#overlayConfirmNo")).toBeFocused();
  await page.keyboard.press("n");
  await expect(confirm).toBeHidden();
  await expect(page.locator("#home")).toBeVisible();
});

test("Close quits the app once confirmed", async ({ launchApp }) => {
  const { app, page } = await launchApp({ prefs: withClose() });
  await waitForStartup(page);
  const closed = new Promise((resolve) => app.once("close", resolve));
  await page.locator("#btnClose").click();
  await page.locator("#overlayConfirmYes").click();
  await closed;
});
