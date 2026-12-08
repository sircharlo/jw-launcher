function isEscapeButton(event) {
  return event.key === "Escape" || event.key === "Esc";
}

// The shortcut a key event stands for: "a".."z", "escape", or null.
// - Uses the typed letter, so the key labelled "A" works on AZERTY/QWERTZ too.
// - On non-Latin layouts (Cyrillic, Greek, ...) the typed letter can't match
//   the on-screen Latin letters, so the physical key (event.code) is used.
// - Modifier combinations (including Alt/Option and AltGr), dead keys and IME
//   composition are not shortcuts.
function shortcutLetter(event) {
  if (!event) return null;
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return null;
  }
  if (isEscapeButton(event)) return "escape";
  if (event.isComposing) return null;
  const key = String(event.key ?? "");
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  const physical = /^Key([A-Z])$/.exec(String(event.code ?? ""));
  if (physical && key.length === 1 && /\p{L}/u.test(key)) {
    return physical[1].toLowerCase();
  }
  return null;
}

function supportKey(event) {
  return shortcutLetter(event) !== null;
}

// The shortcut letter of the n-th button on a screen: 0 -> "a"
function letterFor(index) {
  return String.fromCodePoint(97 + index);
}

// Action buttons, in the order they get shortcut letters. `shown` is the
// setting that shows the button (Settings is always shown).
const ACTION_BUTTONS = [
  { selector: "#btnClose", shown: "enableClose", shortcut: "enableShortcutClose" },
  { selector: "#btnSettings", shown: null, shortcut: "enableShortcutSettings" },
  {
    selector: "#btnRemoteAssistance",
    shown: "enableRemoteAssistance",
    shortcut: "enableShortcutRemoteAssistance",
  },
  { selector: "#btnShutdown", shown: "enableShutdown", shortcut: "enableShortcutShutdown" },
];

// Letter -> button selector for the action buttons that are shown and have
// their shortcut turned on. They get letters from "z" backwards, so they
// don't collide with the link buttons, which start at "a".
function actionShortcuts(prefs) {
  const shortcuts = new Map();
  const withShortcut = ACTION_BUTTONS.filter(
    (button) =>
      (!button.shown || prefs[button.shown]) && prefs[button.shortcut],
  );
  withShortcut.forEach((button, index) => {
    shortcuts.set(letterFor(25 - index), button.selector);
  });
  return shortcuts;
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    isEscapeButton,
    shortcutLetter,
    supportKey,
    letterFor,
    actionShortcuts,
  };
}
