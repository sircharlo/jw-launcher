const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isEscapeButton,
  shortcutLetter,
  supportKey,
  letterFor,
  actionShortcuts,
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

// Each case: [description, keyup event properties, expected shortcutLetter]
const SHORTCUT_CASES = [
  // Latin layouts use the typed letter, wherever the key physically is
  ["QWERTY a", { key: "a", code: "KeyA" }, "a"],
  ["upper-case letter", { key: "B", code: "KeyB" }, "b"],
  ["AZERTY a (QWERTY Q position)", { key: "a", code: "KeyQ" }, "a"],
  ["QWERTZ z (QWERTY Y position)", { key: "z", code: "KeyY" }, "z"],
  // Non-Latin layouts fall back to the physical key
  ["Russian", { key: "ф", code: "KeyA" }, "a"],
  ["Greek", { key: "α", code: "KeyA" }, "a"],
  ["Hebrew", { key: "ש", code: "KeyA" }, "a"],
  // Escape
  ["Escape", { key: "Escape", code: "Escape" }, "escape"],
  ["legacy Esc", { key: "Esc", code: "Escape" }, "escape"],
  // Modifiers
  ["Alt/Option", { key: "z", code: "KeyZ", altKey: true }, null],
  ["macOS Option dead key", { key: "Dead", code: "KeyE", altKey: true }, null],
  ["Windows AltGr (Ctrl+Alt)", { key: "€", code: "KeyE", ctrlKey: true, altKey: true }, null],
  ["Shift", { key: "A", code: "KeyA", shiftKey: true }, null],
  ["Meta", { key: "a", code: "KeyA", metaKey: true }, null],
  ["Shift+Escape", { key: "Escape", code: "Escape", shiftKey: true }, null],
  // Dead keys and IME composition
  ["dead key", { key: "Dead", code: "BracketLeft" }, null],
  ["IME process key", { key: "Process", code: "KeyK" }, null],
  ["IME composing", { key: "k", code: "KeyK", isComposing: true }, null],
  // Non-letter keys
  ["digit", { key: "1", code: "Digit1" }, null],
  ["Enter", { key: "Enter", code: "Enter" }, null],
  ["Space", { key: " ", code: "Space" }, null],
  ["accented letter on a digit key", { key: "é", code: "Digit2" }, null],
  ["arrow", { key: "ArrowLeft", code: "ArrowLeft" }, null],
  // Incomplete events
  ["no code", { key: "a" }, "a"],
  ["no key or code", { key: undefined, code: undefined }, null],
];

test("isEscapeButton matches Escape and Esc", () => {
  assert.equal(isEscapeButton({ key: "Escape" }), true);
  assert.equal(isEscapeButton({ key: "Esc" }), true);
  assert.equal(isEscapeButton({ key: "Enter" }), false);
});

for (const [description, props, expected] of SHORTCUT_CASES) {
  test(`shortcutLetter: ${description}`, () => {
    assert.equal(shortcutLetter(key(props)), expected);
  });

  test(`supportKey agrees with shortcutLetter: ${description}`, () => {
    assert.equal(supportKey(key(props)), expected !== null);
  });
}

test("shortcutLetter tolerates a missing event", () => {
  assert.equal(shortcutLetter(undefined), null);
});

test("letterFor gives the n-th letter", () => {
  assert.deepEqual([0, 1, 25].map(letterFor), ["a", "b", "z"]);
});

test("actionShortcuts gives letters from z backwards, in a fixed order", () => {
  const all = {
    enableClose: true,
    enableShortcutClose: true,
    enableShortcutSettings: true,
    enableRemoteAssistance: true,
    enableShortcutRemoteAssistance: true,
    enableShutdown: true,
    enableShortcutShutdown: true,
  };
  assert.deepEqual([...actionShortcuts(all)], [
    ["z", "#btnClose"],
    ["y", "#btnSettings"],
    ["x", "#btnRemoteAssistance"],
    ["w", "#btnShutdown"],
  ]);
});

test("actionShortcuts skips hidden buttons and buttons without a shortcut", () => {
  assert.deepEqual([...actionShortcuts({})], []);
  assert.deepEqual(
    [
      ...actionShortcuts({
        enableClose: false,
        enableShortcutClose: true,
        enableShutdown: true,
        enableShortcutShutdown: true,
      }),
    ],
    [["z", "#btnShutdown"]],
  );
  // Settings is always shown, so its shortcut setting is enough
  assert.deepEqual([...actionShortcuts({ enableShortcutSettings: true })], [
    ["z", "#btnSettings"],
  ]);
});
