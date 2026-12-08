const test = require("node:test");
const assert = require("node:assert/strict");
const { isIndexUrl, isMainFrame } = require("../../main/ipc-guard");

test("isIndexUrl matches Windows paths whatever the drive letter case", () => {
  const index = String.raw`C:\Program Files\JW Launcher\resources\app.asar\index.html`;
  for (const url of [
    "file:///C:/Program%20Files/JW%20Launcher/resources/app.asar/index.html",
    "file:///c:/Program%20Files/JW%20Launcher/resources/app.asar/index.html",
    "file:///C:/Program%20Files/JW%20Launcher/resources/app.asar/index.html#x",
  ]) {
    assert.equal(isIndexUrl(url, index, "win32"), true, url);
  }
  assert.equal(
    isIndexUrl("file:///C:/Other/index.html", index, "win32"),
    false,
  );
});

test("isIndexUrl is case-sensitive on macOS and Linux", () => {
  const index = "/opt/JW Launcher/resources/app.asar/index.html";
  const url = "file:///opt/JW%20Launcher/resources/app.asar/index.html";
  assert.equal(isIndexUrl(url, index, "linux"), true);
  assert.equal(isIndexUrl(url.toLowerCase(), index, "linux"), false);
  assert.equal(isIndexUrl(url, index, "darwin"), true);
});

test("isIndexUrl rejects anything that isn't our file", () => {
  const index = "/app/index.html";
  for (const url of [
    "https://example.com/index.html",
    "file:///app/other.html",
    "not a url",
    undefined,
  ]) {
    assert.equal(isIndexUrl(url, index, "linux"), false, String(url));
  }
});

test("isMainFrame compares the process and routing ids", () => {
  const main = { processId: 4, routingId: 1 };
  assert.equal(isMainFrame({ processId: 4, routingId: 1 }, main), true);
  assert.equal(isMainFrame({ processId: 4, routingId: 2 }, main), false);
  assert.equal(isMainFrame({ processId: 5, routingId: 1 }, main), false);
  assert.equal(isMainFrame(null, main), false);
  assert.equal(isMainFrame(main, undefined), false);
});
