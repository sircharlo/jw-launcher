const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { writeFileAtomic, parsePrefsFile } = require("../../main/prefs-file");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jwl-prefs-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("writeFileAtomic replaces the file and leaves no temp file", (t) => {
  const file = path.join(tempDir(t), "prefs.json");
  fs.writeFileSync(file, "old");
  writeFileAtomic(file, "{\"a\":1}");
  assert.equal(fs.readFileSync(file, "utf8"), "{\"a\":1}");
  assert.equal(fs.existsSync(file + ".tmp"), false);
});

test("writeFileAtomic writes directly when the rename fails", (t) => {
  t.mock.method(console, "warn", () => {});
  const file = path.join(tempDir(t), "prefs.json");
  const fakeFs = {
    ...fs,
    renameSync: () => {
      throw new Error("EPERM: file is locked");
    },
  };
  writeFileAtomic(file, "data", fakeFs);
  assert.equal(fs.readFileSync(file, "utf8"), "data");
  assert.equal(fs.existsSync(file + ".tmp"), false);
});

test("writeFileAtomic closes the temp file when the write fails", () => {
  const closed = [];
  const fakeFs = {
    openSync: () => 42,
    writeSync: () => {
      throw new Error("ENOSPC");
    },
    fsyncSync: () => {},
    closeSync: (fd) => closed.push(fd),
  };
  assert.throws(() => writeFileAtomic("x", "data", fakeFs), /ENOSPC/);
  assert.deepEqual(closed, [42]);
});

test("parsePrefsFile accepts exported settings", () => {
  const prefs = { username: "A", linkArray: "[]", scheduleArray: "[]" };
  assert.deepEqual(parsePrefsFile(JSON.stringify(prefs)), prefs);
  assert.deepEqual(parsePrefsFile("{\"linkArray\":\"[]\"}"), { linkArray: "[]" });
});

test("parsePrefsFile refuses anything else", () => {
  for (const text of [
    "",
    "not json",
    "null",
    "42",
    "[\"linkArray\"]",
    "{\"name\":\"some-package\",\"version\":\"1.0.0\"}",
  ]) {
    assert.equal(parsePrefsFile(text), null, text);
  }
});
