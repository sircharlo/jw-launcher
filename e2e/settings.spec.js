const fs = require("node:fs");
const path = require("node:path");
const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

const goBack = (page) => page.locator("#overlaySettings .btnSettings");

test("the first start opens Settings, and a new link becomes a button", async ({ launchApp }) => {
  const { page, readPrefs } = await launchApp();
  await waitForStartup(page);
  await expect(page.locator("#overlaySettings")).toBeVisible();
  await expect(page.locator("#welcomeAlert")).toBeVisible();

  await page.getByRole("button", { name: "Add a link" }).click();
  const row = page.locator(".links tbody tr").last();
  await row.locator(".linkType").selectOption("zoom");
  await row.locator(".linkName").fill("Midweek meeting");
  await row.locator(".zoomId").fill("1234567890");
  await row.locator(".zoomPassword").fill("secret");
  await row.locator(".zoomPassword").press("Tab");
  // Shown the way Zoom groups meeting IDs
  await expect(row.locator(".zoomId")).toHaveValue("123 456 7890");
  // A Zoom link needs a display name
  await expect(goBack(page)).toBeDisabled();
  await expect(page.locator("#invalidHint")).toBeVisible();
  await page.locator("#username").fill("Ann Example");
  await page.locator("#username").press("Tab");
  await expect(goBack(page)).toBeEnabled();

  await expect
    .poll(() => JSON.parse(readPrefs().linkArray).map((link) => link.slice(0, 4)))
    .toEqual([["zoom", "Midweek meeting", "123 456 7890", "secret"]]);
  expect(readPrefs().username).toBe("Ann Example");

  await goBack(page).click();
  await expect(page.locator("#home")).toBeVisible();
  await expect(page.locator(".actions .buttonContainer .link-label")).toHaveText([
    "Midweek meeting",
  ]);
});

test("an incomplete Zoom ID keeps Settings open until it is fixed", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.locator("#btnSettings").click();
  const zoomId = page.locator(".links tbody tr").first().locator(".zoomId");
  await zoomId.fill("12345");
  await zoomId.press("Tab");
  await expect(zoomId).toHaveClass(/is-invalid/);
  await expect(goBack(page)).toBeDisabled();
  await expect(page.locator("#invalidHint")).toBeVisible();

  await zoomId.fill("123456789");
  await zoomId.press("Tab");
  await expect(zoomId).not.toHaveClass(/is-invalid/);
  await expect(goBack(page)).toBeEnabled();
  await expect(page.locator("#invalidHint")).toBeHidden();
});

test("a Zoom passcode is optional, but an empty one is flagged", async ({ launchApp }) => {
  const { page, readPrefs } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.locator("#btnSettings").click();
  const row = page.locator(".links tbody tr").nth(1);
  const passcode = row.locator(".zoomPassword");
  const hint = row.locator(".passcode-hint");
  await expect(hint).toBeHidden();

  await passcode.fill("");
  await passcode.press("Tab");
  // A warning, not an error: Settings can still be saved and closed
  await expect(passcode).not.toHaveClass(/is-invalid/);
  await expect(passcode).toHaveClass(/passcode-empty/);
  await expect(hint).toBeVisible();
  await expect(passcode).toHaveAccessibleDescription(/No passcode\. If this meeting has one/);
  await expect(goBack(page)).toBeEnabled();
  await expect(page.locator("#invalidHint")).toBeHidden();
  await expect
    .poll(() => JSON.parse(readPrefs().linkArray)[1].slice(0, 4))
    .toEqual(["zoom", "Weekend meeting", "987 654 321", ""]);

  // The warning goes as soon as a passcode is typed
  await passcode.pressSequentially("pw");
  await expect(hint).toBeHidden();
  await expect(passcode).not.toHaveClass(/passcode-empty/);
  await expect(passcode).not.toHaveAttribute("aria-describedby");
});

test("links can be reordered and deleted", async ({ launchApp }) => {
  const { page, readPrefs } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.locator("#btnSettings").click();
  const names = () => JSON.parse(readPrefs().linkArray).map((link) => link[1]);

  await page.locator(".links tbody tr").first().locator(".btn-move[data-move=down]").click();
  await expect.poll(names).toEqual(["Weekend meeting", "Midweek meeting"]);

  await page.locator(".links tbody tr").first().locator(".btn-delete").click();
  await expect.poll(names).toEqual(["Midweek meeting"]);
  await goBack(page).click();
  await expect(page.locator(".actions .buttonContainer .link-label")).toHaveText([
    "Midweek meeting",
  ]);
});

test("settings can be exported, and imported on another computer", async ({ launchApp }) => {
  const { page, userData, setDialogs } = await launchApp({ prefs: setUpPrefs() });
  await waitForStartup(page);
  await page.locator("#btnSettings").click();

  const exported = path.join(userData, "exported.json");
  await setDialogs({ saveDialog: { canceled: false, filePath: exported } });
  await page.locator("#btnExport").click();
  await expect.poll(() => fs.existsSync(exported)).toBe(true);
  expect(JSON.parse(fs.readFileSync(exported, "utf8")).username).toBe("Ann Example");

  // Something that isn't a settings file is refused
  const unrelated = path.join(userData, "package.json");
  fs.writeFileSync(unrelated, JSON.stringify({ name: "something-else" }));
  await setDialogs({ openDialog: { canceled: false, filePaths: [unrelated] } });
  await page.locator("#btnImport").click();
  await expect(page.locator("#noticeText")).toHaveText(
    "That file is not a JW Launcher settings file.",
  );

  const other = path.join(userData, "other-computer.json");
  fs.writeFileSync(
    other,
    JSON.stringify(
      setUpPrefs({
        username: "Bob Example",
        linkArray: JSON.stringify([["zoom", "Imported meeting", "111 222 333", "", "l9"]]),
      }),
    ),
  );
  await setDialogs({ openDialog: { canceled: false, filePaths: [other] } });
  await page.locator("#btnImport").click();
  // The window reloads with the imported settings
  await waitForStartup(page);
  await expect(page.locator(".actions .buttonContainer .link-label")).toHaveText([
    "Imported meeting",
  ]);
  await expect(page.locator("#username")).toHaveValue("Bob Example");
});
