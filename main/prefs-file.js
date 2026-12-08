// Reading and writing the settings file (prefs.json).
const fs = require("node:fs");

const PREFS_FILE_FILTERS = [
  { name: "JW Launcher settings", extensions: ["json"] },
];
// Keys every exported settings file has, to reject unrelated JSON files
const PREFS_MARKER_KEYS = ["linkArray", "scheduleArray", "username"];

// Write to a temp file, flush it, then rename over the target, so a power
// cut mid-write can't leave a truncated prefs.json (which reset all settings)
function writeFileAtomic(file, data, fsImpl = fs) {
  const tmp = file + ".tmp";
  const fd = fsImpl.openSync(tmp, "w");
  try {
    fsImpl.writeSync(fd, data);
    fsImpl.fsyncSync(fd);
  } finally {
    fsImpl.closeSync(fd);
  }
  try {
    fsImpl.renameSync(tmp, file);
  } catch (e) {
    // e.g. the target is briefly locked on Windows: fall back to a plain write
    console.warn("Atomic rename failed, writing directly:", e.message);
    fsImpl.writeFileSync(file, data);
    fsImpl.rmSync(tmp, { force: true });
  }
}

// The settings in an imported file, or null if it isn't a settings file
function parsePrefsFile(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const isPrefs =
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    PREFS_MARKER_KEYS.some((key) => key in value);
  return isPrefs ? value : null;
}

module.exports = {
  PREFS_FILE_FILTERS,
  PREFS_MARKER_KEYS,
  writeFileAtomic,
  parsePrefsFile,
};
