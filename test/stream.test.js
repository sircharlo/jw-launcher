const test = require("node:test");
const assert = require("node:assert/strict");
const {
  streamCategoryType,
  streamSpecialtyKeys,
  streamPrograms,
  preferredDownload,
  streamPlayUrl,
  streamThumbnail,
  streamThemeKey,
  streamTileData,
  presignedUrlOf,
} = require("../utils/stream");

test("streamCategoryType reads a bare or wrapped list, with a default", () => {
  assert.equal(streamCategoryType([{}, { categoryType: "convention" }]), "convention");
  assert.equal(streamCategoryType({ items: [null, { categoryType: "x" }] }), "x");
  for (const answer of [[], {}, null, undefined, "oops", { items: "no" }]) {
    assert.equal(streamCategoryType(answer), "theocraticProgram");
  }
});

test("streamSpecialtyKeys gathers the keys of every sub-category", () => {
  assert.deepEqual(
    streamSpecialtyKeys([
      { specialties: [{ key: "a" }, { key: "" }, null] },
      { specialties: [{ key: "b" }] },
      {},
      null,
    ]),
    ["a", "b"],
  );
  assert.deepEqual(streamSpecialtyKeys({ items: [{ specialties: [{ key: "c" }] }] }), ["c"]);
  assert.deepEqual(streamSpecialtyKeys(null), []);
});

test("streamPrograms reads a bare list, .items or .programs", () => {
  assert.deepEqual(streamPrograms([1]), [1]);
  assert.deepEqual(streamPrograms({ items: [2] }), [2]);
  assert.deepEqual(streamPrograms({ programs: [3] }), [3]);
  assert.deepEqual(streamPrograms({ items: null, programs: [4] }), [4]);
  assert.deepEqual(streamPrograms(null), []);
});

test("preferredDownload takes the first quality found, else the first download", () => {
  const downloads = [
    { quality: "360", url: "a" },
    { quality: "540", url: "b" },
    { quality: "720", url: "c" },
  ];
  assert.equal(preferredDownload(downloads).url, "c");
  assert.equal(preferredDownload(downloads.slice(0, 2)).url, "b");
  assert.equal(preferredDownload([{ quality: "1080", url: "d" }]).url, "d");
  assert.equal(preferredDownload(downloads, ["360"]).url, "a");
  assert.equal(preferredDownload([]), null);
  assert.equal(preferredDownload(undefined), null);
});

test("streamPlayUrl prefers the play address, then the best download", () => {
  assert.equal(
    streamPlayUrl({ playUrl: { url: "p" }, downloadUrls: [{ url: "d" }] }),
    "p",
  );
  assert.equal(
    streamPlayUrl({ playUrl: { url: "" }, downloadUrls: [{ quality: "720", url: "d" }] }),
    "d",
  );
  assert.equal(streamPlayUrl({ downloadUrls: [{ quality: "720" }] }), null);
  assert.equal(streamPlayUrl({}), null);
  assert.equal(streamPlayUrl(null), null);
});

test("streamThumbnail completes paths on stream.jw.org", () => {
  assert.equal(streamThumbnail({ thumbnail: "/t.jpg" }), "https://stream.jw.org/t.jpg");
  assert.equal(streamThumbnail({ thumbnail: "https://cdn/t.jpg" }), "https://cdn/t.jpg");
  for (const program of [{ thumbnail: "" }, { thumbnail: 3 }, {}, null]) {
    assert.equal(streamThumbnail(program), "");
  }
});

test("streamThemeKey reads additionalFields, and ignores what it can't read", () => {
  assert.equal(
    streamThemeKey({ additionalFields: JSON.stringify({ themeAndSession: "k" }) }),
    "k",
  );
  for (const program of [{ additionalFields: "{" }, { additionalFields: "{}" }, {}, null]) {
    assert.equal(streamThemeKey(program), null);
  }
});

test("streamTileData keeps what playing the program needs", () => {
  assert.deepEqual(
    streamTileData(
      { key: "k", guid: "g", playUrl: { guid: "pg", specialtyGuid: "s", audioUrl: "au", quality: "720" } },
      "u",
    ),
    { url: "u", playurl: "u", guid: "k", specialty: "s", audiourl: "au", quality: "720" },
  );
  assert.deepEqual(streamTileData({ playUrl: { guid: "pg" }, specialtyGuid: "s2" }, "u"), {
    url: "u",
    playurl: "u",
    guid: "pg",
    specialty: "s2",
    audiourl: "",
    quality: "undefined",
  });
  assert.equal(streamTileData({ guid: "g" }, "u").guid, "g");
  assert.equal(streamTileData(null, "u").guid, "");
});

test("presignedUrlOf falls back to the unsigned address", () => {
  assert.equal(presignedUrlOf({ presignedUrl: "p", url: "u" }, "f"), "p");
  assert.equal(presignedUrlOf({ url: "u" }, "f"), "u");
  assert.equal(presignedUrlOf({}, "f"), "f");
  assert.equal(presignedUrlOf(null, "f"), "f");
});
