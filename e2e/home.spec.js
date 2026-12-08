const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

test("the home screen has a button per link, with its letter", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await expect(page.locator("#home")).toBeVisible();
  const buttons = page.locator(".actions .buttonContainer button");
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(0)).toContainText("A");
  await expect(buttons.nth(0).locator(".link-label")).toHaveText("Midweek meeting");
  await expect(buttons.nth(1).locator(".link-label")).toHaveText("Weekend meeting");
  // No language: no JW Broadcasting button
  await expect(page.locator("#broadcast1button")).toBeHidden();
});

test("pressing a link's letter joins its Zoom meeting", async ({ launchApp }) => {
  const { page, opened } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.keyboard.press("b");
  await expect(page.locator("#pleaseWaitMessage")).toHaveText("Opening Zoom…");
  await expect
    .poll(opened)
    .toEqual(["zoommtg://zoom.us/join?confno=987654321&pwd=pw2&uname=Ann%20Example"]);
});

test("a link saved without a passcode joins without one, and is flagged in Settings", async ({
  launchApp,
}) => {
  const linkArray = JSON.stringify([["zoom", "Weekend meeting", "987 654 321", "", "l2"]]);
  const { page, opened } = await launchApp({ prefs: setUpPrefs({ linkArray }) });
  await waitForStartup(page);
  await page.locator("#btnSettings").click();
  await expect(page.locator(".links .passcode-hint")).toBeVisible();
  await page.locator("#overlaySettings .btnSettings").click();
  await expect(page.locator("#overlaySettings")).toBeHidden();

  await page.keyboard.press("a");
  // Zoom then asks for a passcode if the meeting has one
  await expect
    .poll(opened)
    .toEqual(["zoommtg://zoom.us/join?confno=987654321&uname=Ann%20Example"]);
});

test("clicking a link joins with its passcode, commas included", async ({ launchApp }) => {
  const { page, opened } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.getByRole("button", { name: /Midweek meeting/ }).click();
  await expect
    .poll(opened)
    .toEqual([
      "zoommtg://zoom.us/join?confno=1234567890&pwd=pass%2Cword&uname=Ann%20Example",
    ]);
});

test("the page follows the system's light or dark mode", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-bs-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-bs-theme", "light");
});
