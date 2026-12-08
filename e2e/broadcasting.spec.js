const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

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
