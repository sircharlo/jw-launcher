const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

// A schedule row for `minutes` from now, in local time: [day, "HH:MM", link]
function scheduleIn(minutes, linkId) {
  const at = new Date(Date.now() + minutes * 60_000);
  const time = [at.getHours(), at.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return [String(at.getDay()), time, linkId];
}

const prefsWithSchedule = (minutes) =>
  setUpPrefs({ scheduleArray: JSON.stringify([scheduleIn(minutes, "l2")]) });

test("a due schedule counts down, then joins its meeting", async ({ launchApp }) => {
  const { page, opened } = await launchApp({ prefs: prefsWithSchedule(2) });
  await waitForStartup(page);
  const countdown = page.locator("#overlayScheduledAction");
  await expect(countdown).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#scheduledCountdown")).toContainText("Starting in");
  await expect(page.locator("#actionDesc")).toContainText("Weekend meeting");

  await expect(countdown).toBeHidden({ timeout: 15_000 });
  await expect
    .poll(opened)
    .toEqual(["zoommtg://zoom.us/join?confno=987654321&pwd=pw2&uname=Ann%20Example"]);
});

test("Esc cancels the countdown, and the schedule doesn't come back", async ({ launchApp }) => {
  const { page, opened } = await launchApp({ prefs: prefsWithSchedule(2) });
  await waitForStartup(page);
  const countdown = page.locator("#overlayScheduledAction");
  await expect(countdown).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(countdown).toBeHidden();

  // The schedule is checked every 15 s: wait for the next check and a bit
  await page.waitForTimeout(17_000);
  await expect(countdown).toBeHidden();
  expect(await opened()).toEqual([]);
});

test("a schedule outside its window does nothing", async ({ launchApp }) => {
  const { page, opened } = await launchApp({ prefs: prefsWithSchedule(45) });
  await waitForStartup(page);
  await page.waitForTimeout(17_000);
  await expect(page.locator("#overlayScheduledAction")).toBeHidden();
  expect(await opened()).toEqual([]);
});
