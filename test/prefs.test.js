const test = require("node:test");
const assert = require("node:assert/strict");

const { prefsToJson, parseRows, rowHeight } = require("../utils/prefs");

test("prefsToJson sorts the keys", () => {
  const json = prefsToJson({ username: "A", broadcastLang: "E", autoRunAtBoot: true });
  assert.deepEqual(Object.keys(JSON.parse(json)), [
    "autoRunAtBoot",
    "broadcastLang",
    "username",
  ]);
  assert.match(json, /^\{\n {2}"autoRunAtBoot": true,/);
});

test("parseRows reads row arrays and drops anything else", () => {
  assert.deepEqual(parseRows("[[\"zoom\",\"A\"],\"junk\",[\"stream\",\"B\"]]"), [
    ["zoom", "A"],
    ["stream", "B"],
  ]);
  assert.deepEqual(parseRows("{\"a\":1}"), []);
  assert.deepEqual(parseRows(""), []);
  assert.deepEqual(parseRows(undefined), []);
});

test("parseRows returns null for text it can't read", () => {
  assert.equal(parseRows("[[\"zoom\""), null);
});

test("rowHeight shares the height between the rows", () => {
  assert.equal(rowHeight(3, 3), "100%");
  assert.equal(rowHeight(4, 3), "50%");
  assert.equal(rowHeight(16, 5), "25%");
  assert.equal(rowHeight(0, 3), "100%");
});
