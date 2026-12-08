// Settings helpers, kept free of DOM access so they can be unit tested.

// prefs.json with its keys sorted, so the file stays easy to compare
function prefsToJson(prefs) {
  return JSON.stringify(
    Object.fromEntries(
      Object.keys(prefs)
        .sort((a, b) => a.localeCompare(b, "en"))
        .map((key) => [key, prefs[key]]),
    ),
    null,
    2,
  );
}

// linkArray and scheduleArray are stored as JSON strings of row arrays.
// Returns the rows ([] when empty), or null when the text can't be read.
function parseRows(text) {
  if (!text) return [];
  try {
    const rows = JSON.parse(text);
    return Array.isArray(rows) ? rows.filter(Array.isArray) : [];
  } catch {
    return null;
  }
}

// The CSS height of each row when `count` tiles are laid out `perRow` to a row
function rowHeight(count, perRow) {
  return 100 / Math.max(1, Math.ceil(count / perRow)) + "%";
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = { prefsToJson, parseRows, rowHeight };
}
