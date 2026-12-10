const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

const JW_CDN = /^https:\/\/b\.jw-cdn\.org\//;

// A jw-cdn that stops answering: its requests wait until release() is called,
// then get the usual canned answers
async function holdJwCdn(page) {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(JW_CDN, async (route) => {
    await held;
    await route.fallback().catch(() => {});
  });
  return release;
}

test("JW Broadcasting shows the featured videos and plays one", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs({ broadcastLang: "E" }) });
  // Start over now that the canned jw-cdn answers are in place
  await page.reload();
  await waitForStartup(page);

  const broadcast = page.locator("#broadcast1button");
  await expect(broadcast).toBeVisible();
  // After the two links, so it gets the third letter
  await expect(broadcast.locator("kbd")).toHaveText("C");
  await expect(broadcast.locator(".link-label")).toHaveText("JW Broadcasting—TV Online");

  await page.keyboard.press("c");
  const tiles = page.locator(".featuredVideos .tile-cover");
  // "v2" is in both lists but is shown once; markup in titles is dropped
  await expect(tiles.locator(".tile-title")).toHaveText([
    "Monthly Program",
    "Morning Worship",
    "News",
  ]);
  await expect(tiles.first().locator(".tile-key")).toHaveText("B");

  await page.keyboard.press("b");
  await expect(page.locator("#videoPlayer")).toBeVisible();
  await expect(page.locator("#videoPlayer video source")).toHaveAttribute(
    "src",
    "https://media.jw-cdn.invalid/v1_720p.mp4",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#videoPlayer")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#home")).toBeVisible();
});

test("clearing the language hides JW Broadcasting", async ({ launchApp }) => {
  const { page, readPrefs } = await launchApp({
    prefs: setUpPrefs({ broadcastLang: "E" }),
  });
  await page.reload();
  await waitForStartup(page);
  await expect(page.locator("#broadcast1button")).toBeVisible();

  await page.locator("#btnSettings").click();
  // select2's clear button
  await page.locator("#overlaySettings .select2-selection__clear").click();
  await expect.poll(() => readPrefs().broadcastLang).toBe("");
  await page.locator("#overlaySettings .btnSettings").click();
  await expect(page.locator("#broadcast1button")).toBeHidden();
});

// #407: startup used to wait for jw-cdn, so a request that never ended left
// the app on "Please wait…"
test("startup doesn't wait for jw-cdn, and JW Broadcasting comes when it answers", async ({
  launchApp,
}) => {
  const { page, readPrefs } = await launchApp({
    prefs: setUpPrefs({
      broadcastLang: "F",
      enableClose: true,
      enableShortcutClose: true,
      // Z must ask before closing
      confirmClose: true,
      // Three days from now, so it can't come due during the test
      scheduleArray: JSON.stringify([[String((new Date().getDay() + 3) % 7), "19:00", "l1"]]),
    }),
  });
  const release = await holdJwCdn(page);
  const heldSince = Date.now();
  await page.reload();

  // All of this while jw-cdn hasn't answered, so well before the app gives
  // up on it (15 s): none of these may wait that long
  const soon = { timeout: 5000 };
  await expect(page.locator("#version .badge")).toHaveText(/^v\d/, soon);
  await expect(page.locator("#overlayPleaseWait")).toBeHidden(soon);
  await expect(page.locator(".actions .buttonContainer")).toHaveCount(2, soon);
  await expect(page.locator(".schedule tbody tr")).toHaveCount(1, soon);
  await expect(page.locator("#kbdClose")).toHaveText("Z", soon);
  // Not an empty button waiting for its videos
  await expect(page.locator("#broadcast1button")).toBeHidden(soon);
  // The saved language stays selected without the list
  await expect(page.locator("#broadcastLang")).toHaveValue("F");

  // JW Broadcasting's letter does nothing yet; the keys after it still work
  await page.keyboard.press("c");
  await page.keyboard.press("z");
  await expect(page.locator("#overlayConfirm")).toBeVisible();
  await expect(page.locator("#videos")).toBeHidden();
  await page.keyboard.press("n");
  await expect(page.locator("#overlayConfirm")).toBeHidden(soon);

  expect(Date.now() - heldSince, "jw-cdn's requests are still waiting").toBeLessThan(12_000);
  release();
  const broadcast = page.locator("#broadcast1button");
  await expect(broadcast).toBeVisible();
  await expect(broadcast.locator("kbd")).toHaveText("C");
  // The language list fills in around the saved language, which isn't saved
  // again
  await expect(page.locator("#broadcastLang option")).toHaveText([
    "",
    "English (English)",
    "Français (French)",
  ]);
  await expect(page.locator("#broadcastLang")).toHaveValue("F");
  await expect(page.locator("#select2-broadcastLang-container")).toContainText("Français");
  expect(readPrefs().broadcastLang).toBe("F");

  await page.keyboard.press("c");
  await expect(page.locator(".featuredVideos .tile-cover")).toHaveCount(3);
});

test("JW Broadcasting is tried again until jw-cdn can be reached", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs({ broadcastLang: "E" }) });
  let down = true;
  await page.route(JW_CDN, (route) => (down ? route.abort() : route.fallback()));
  // Fake timers, so a minute between tries can be skipped
  await page.clock.install();
  await page.reload();
  await waitForStartup(page);
  await expect(page.locator("#broadcast1button")).toBeHidden();
  await expect(page.locator("#broadcastLang option")).toHaveCount(2);

  down = false;
  await expect(async () => {
    await page.clock.fastForward("01:00");
    await expect(page.locator("#broadcast1button")).toBeVisible({ timeout: 1000 });
    // The language list has its own retry
    await expect(page.locator("#broadcastLang option")).toHaveCount(3, { timeout: 1000 });
  }).toPass();
});
