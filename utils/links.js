// Link helpers, kept free of DOM access so they can be unit tested.

// Zoom meeting IDs have 9 to 12 digits; people type them with spaces or dashes
function zoomIdDigits(value) {
  return String(value ?? "").replaceAll(/[\s-]/g, "");
}

function isValidZoomId(value) {
  return /^\d{9,12}$/.test(zoomIdDigits(value));
}

// "1234567890" -> "123 456 7890", the grouping Zoom itself uses
function formatZoomId(value) {
  const digits = zoomIdDigits(value);
  if (!/^\d+$/.test(digits)) return String(value ?? "").trim();
  return [
    digits.slice(0, 3),
    digits.slice(3, 6),
    digits.slice(6, 10),
    digits.slice(10),
  ]
    .filter(Boolean)
    .join(" ");
}

// jw-cdn strings may contain markup such as <em>; the app only shows text.
// Stray angle brackets left by nested or broken tags are dropped as well.
function plainText(value) {
  return String(value ?? "")
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/[<>]/g, "")
    .trim();
}

// Page titles from jw-cdn read like "JW Broadcasting—TV Online | Jehovah's
// Witnesses"; keep the part before the " | "
function shortBroadcastTitle(title) {
  return plainText(plainText(title).split("|")[0]) || "JW Broadcasting";
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    zoomIdDigits,
    isValidZoomId,
    formatZoomId,
    plainText,
    shortBroadcastTitle,
  };
}
