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

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    isEscapeButton,
    shortcutLetter,
    supportKey,
  };
}
