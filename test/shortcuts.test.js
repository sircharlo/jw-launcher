const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isEscapeButton,
  shortcutLetter,
  supportKey,
} = require("../utils/shortcuts");

// A keyup event with no modifiers unless overridden
const key = (props) => ({
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  isComposing: false,
  ...props,
});

test("isEscapeButton matches Escape and Esc", () => {
  assert.equal(isEscapeButton({ key: "Escape" }), true);
  assert.equal(isEscapeButton({ key: "Esc" }), true);
  assert.equal(isEscapeButton({ key: "Enter" }), false);
});

test("supportKey accepts letters without modifiers", () => {
  assert.equal(supportKey(key({ key: "a", code: "KeyA" })), true);
  assert.equal(supportKey(key({ key: "Escape", code: "Escape" })), true);
});

test("supportKey rejects modifier combinations and unsupported keys", () => {
  assert.equal(supportKey(key({ key: "a", code: "KeyA", ctrlKey: true })), false);
  assert.equal(supportKey(key({ key: "1", code: "Digit1" })), false);
});

test("shortcutLetter returns the typed Latin letter", () => {
  assert.equal(shortcutLetter(key({ key: "a", code: "KeyA" })), "a");
  assert.equal(shortcutLetter(key({ key: "B", code: "KeyB" })), "b");
  // AZERTY: the key labelled A sits where QWERTY has Q
  assert.equal(shortcutLetter(key({ key: "a", code: "KeyQ" })), "a");
  // QWERTZ: the key labelled Z sits where QWERTY has Y
  assert.equal(shortcutLetter(key({ key: "z", code: "KeyY" })), "z");
});

test("shortcutLetter falls back to the physical key on non-Latin layouts", () => {
  assert.equal(shortcutLetter(key({ key: "ф", code: "KeyA" })), "a"); // Russian
  assert.equal(shortcutLetter(key({ key: "α", code: "KeyA" })), "a"); // Greek
  assert.equal(shortcutLetter(key({ key: "ש", code: "KeyA" })), "a"); // Hebrew
});

test("shortcutLetter recognises Escape", () => {
  assert.equal(shortcutLetter(key({ key: "Escape", code: "Escape" })), "escape");
  assert.equal(shortcutLetter(key({ key: "Esc", code: "Escape" })), "escape");
});

test("shortcutLetter ignores Alt/Option, AltGr and other modifiers", () => {
  assert.equal(shortcutLetter(key({ key: "z", code: "KeyZ", altKey: true })), null);
  // macOS Option+E starts a dead key
  assert.equal(shortcutLetter(key({ key: "Dead", code: "KeyE", altKey: true })), null);
  // Windows AltGr reports Ctrl+Alt
  assert.equal(
    shortcutLetter(key({ key: "€", code: "KeyE", ctrlKey: true, altKey: true })),
    null,
  );
  assert.equal(shortcutLetter(key({ key: "A", code: "KeyA", shiftKey: true })), null);
  assert.equal(shortcutLetter(key({ key: "a", code: "KeyA", metaKey: true })), null);
  assert.equal(
    shortcutLetter(key({ key: "Escape", code: "Escape", shiftKey: true })),
    null,
  );
});

test("shortcutLetter ignores dead keys and IME composition", () => {
  assert.equal(shortcutLetter(key({ key: "Dead", code: "BracketLeft" })), null);
  assert.equal(shortcutLetter(key({ key: "Process", code: "KeyK" })), null);
  assert.equal(
    shortcutLetter(key({ key: "k", code: "KeyK", isComposing: true })),
    null,
  );
});

test("shortcutLetter ignores non-letter keys", () => {
  assert.equal(shortcutLetter(key({ key: "1", code: "Digit1" })), null);
  assert.equal(shortcutLetter(key({ key: "Enter", code: "Enter" })), null);
  assert.equal(shortcutLetter(key({ key: " ", code: "Space" })), null);
  assert.equal(shortcutLetter(key({ key: "é", code: "Digit2" })), null);
  assert.equal(shortcutLetter(key({ key: "ArrowLeft", code: "ArrowLeft" })), null);
});

test("shortcutLetter tolerates incomplete events", () => {
  assert.equal(shortcutLetter(undefined), null);
  assert.equal(shortcutLetter(key({ key: "a" })), "a");
  assert.equal(shortcutLetter(key({ key: undefined, code: undefined })), null);
});
