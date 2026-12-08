const { test, expect, setUpPrefs, waitForStartup } = require("./fixtures");

const MEDIA = "https://media.stream.invalid/";
const linkArray = JSON.stringify([["stream", "Convention", "t/ABCDEF", "l3"]]);

// A canned stream.jw.org: answers by method and path, and records each request
async function fakeStream(page, { loginStatus = 200 } = {}) {
  const requests = [];
  const answers = {
    "POST /api/v1/auth/login/share": [loginStatus, {}],
    "GET /api/v1/auth/whoami": [200, {}],
    "GET /api/v1/libraryBranch/library/link/ABCDEF": [200, {}],
    "GET /api/v1/libraryBranch/home/category": [200, [{ categoryType: "convention" }]],
    "GET /api/v1/libraryBranch/home/subCategory/convention": [
      200,
      { items: [{ specialties: [{ key: "s1" }, { key: "s2" }] }, { specialties: [{ key: "s3" }] }] },
    ],
    "GET /api/v1/libraryBranch/home/vodProgram/specialty/s1": [
      200,
      {
        items: [
          {
            key: "g1",
            title: "Saturday morning",
            publishedDate: "1700000000000",
            thumbnail: "/thumbs/g1.jpg",
            playUrl: { url: MEDIA + "g1.mp4", specialtyGuid: "sp1", quality: "720" },
          },
          // Nothing to play: no tile
          { key: "g0", title: "Not playable" },
        ],
      },
    ],
    "GET /api/v1/libraryBranch/home/vodProgram/specialty/s2": [
      200,
      [
        {
          guid: "g2",
          languageCode: "E",
          additionalFields: JSON.stringify({ themeAndSession: "theme.sunday" }),
          downloadUrls: [
            { quality: "540", url: MEDIA + "g2_540.mp4" },
            { quality: "720", url: MEDIA + "g2_720.mp4" },
          ],
        },
        {
          key: "g3",
          languageCode: "E",
          additionalFields: JSON.stringify({ themeAndSession: "theme.evening" }),
          playUrl: { url: MEDIA + "g3.mp4" },
        },
      ],
    ],
    // One list failing doesn't stop the others
    "GET /api/v1/libraryBranch/home/vodProgram/specialty/s3": [500, {}],
    "GET /assetsbWVkaWEK/translations/all/E.json": [
      200,
      { "theme.sunday": "Sunday afternoon", "theme.evening": "Sunday evening" },
    ],
    "GET /api/v1/program/getByGuidForHome/vod/g1": [
      200,
      {
        programType: "vod",
        downloadUrls: [
          { quality: "360", url: MEDIA + "g1_360.mp4" },
          { quality: "720", url: MEDIA + "g1_720.mp4", size: 5 },
        ],
      },
    ],
  };
  let presigns = 0;
  await page.route(/^https:\/\/stream\.jw\.org\//, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const name = `${request.method()} ${pathname}`;
    if (request.method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, PUT",
          "access-control-allow-headers": "*",
        },
      });
    }
    requests.push({ name, body: request.postDataJSON?.() ?? null });
    let answer = answers[name];
    if (name === "PUT /api/v1/libraryBranch/program/presignURL") {
      presigns += 1;
      answer = [200, presigns === 2 ? { presignedUrl: MEDIA + "signed.mp4" } : {}];
    }
    const [status, json] = answer ?? [404, {}];
    return route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } });
  });
  return requests;
}

test("a JW Stream link lists the link's programs", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs({ linkArray }) });
  await waitForStartup(page);
  const requests = await fakeStream(page);
  await page.keyboard.press("a");

  const tiles = page.locator(".streamingVideos .tile-cover");
  await expect(tiles.locator(".tile-title")).toHaveText([
    "Saturday morning",
    "Sunday afternoon",
    "Sunday evening",
  ]);
  await expect(tiles.locator(".tile-key")).toHaveText(["B", "C", "D"]);
  await expect(tiles.nth(0)).toHaveAttribute("data-url", MEDIA + "g1.mp4");
  await expect(tiles.nth(0)).toHaveAttribute("data-specialty", "sp1");
  await expect(tiles.nth(0)).toHaveCSS("background-image", /stream\.jw\.org\/thumbs\/g1\.jpg/);
  // The 720p download is preferred
  await expect(tiles.nth(1)).toHaveAttribute("data-url", MEDIA + "g2_720.mp4");
  await expect(tiles.nth(1)).toHaveAttribute("data-guid", "g2");
  await expect(page.locator("#videos")).toBeVisible();

  const names = requests.map((r) => r.name);
  expect(names.slice(0, 3)).toEqual([
    "POST /api/v1/auth/login/share",
    "GET /api/v1/auth/whoami",
    "GET /api/v1/libraryBranch/library/link/ABCDEF",
  ]);
  expect(requests[0].body).toEqual({ token: "ABCDEF" });
  // Both programs need the English translations: fetched once
  expect(names.filter((name) => name.includes("/translations/"))).toHaveLength(1);
});

test("a JW Stream program plays from its presigned address", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs({ linkArray }) });
  await waitForStartup(page);
  const requests = await fakeStream(page);
  await page.keyboard.press("a");
  await expect(page.locator(".streamingVideos .tile-cover")).toHaveCount(3);

  await page.keyboard.press("b");
  await expect(page.locator("#videoPlayer source")).toHaveAttribute("src", MEDIA + "signed.mp4");
  const presigns = requests.filter((r) => r.name.endsWith("/presignURL"));
  expect(presigns.map((r) => r.body.url)).toEqual([MEDIA + "g1.mp4", MEDIA + "g1_720.mp4"]);
  expect(presigns[1].body).toMatchObject({ guid: "g1", specialtyGuid: "sp1", quality: "720", size: 5 });
});

test("a JW Stream link that is refused is flagged in Settings", async ({ launchApp }) => {
  const { page } = await launchApp({ prefs: setUpPrefs({ linkArray }) });
  await waitForStartup(page);
  await fakeStream(page, { loginStatus: 404 });
  await page.keyboard.press("a");
  await expect(page.locator("#overlaySettings")).toBeVisible();
  await expect(page.locator(".links .streamUrl")).toHaveClass(/is-invalid/);
  await expect(page.locator("#noticeText")).toHaveText(
    "JW Stream refused this link. Check it in Settings.",
  );
});
