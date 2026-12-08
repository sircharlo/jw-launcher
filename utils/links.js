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
// One pass over the characters: anything from a "<" to the next ">" is a tag
// and is dropped, so no angle bracket survives, whatever the nesting.
function plainText(value) {
  let text = "";
  let inTag = false;
  for (const char of String(value ?? "")) {
    if (char === "<") inTag = true;
    else if (char === ">") inTag = false;
    else if (!inTag) text += char;
  }
  return text.trim();
}

// Page titles from jw-cdn read like "JW Broadcasting—TV Online | Jehovah's
// Witnesses"; keep the part before the " | "
function shortBroadcastTitle(title) {
  return plainText(plainText(title).split("|")[0]) || "JW Broadcasting";
}

// The JW Stream field already shows the https://fle.stream.jw.org/ prefix,
// so a pasted full link is cut down to its last part
function streamLinkInput(value) {
  const text = String(value ?? "").trim();
  return text.startsWith("https://") ? text.split("/").pop() : text;
}

// The share token JW Stream's API expects: the last part of the link
function streamLinkToken(value) {
  let text = String(value ?? "");
  try {
    text = decodeURIComponent(text);
  } catch {
    // A stray "%" isn't an escape: use the text as typed
  }
  return text.split("/").at(-1);
}

// The connection details stored on a link button, as an array of strings
// (JSON, so a comma in a password survives); [] if unreadable
function parseLinkDetails(text) {
  try {
    const details = JSON.parse(text || "[]");
    return Array.isArray(details) ? details : [];
  } catch {
    return [];
  }
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    zoomIdDigits,
    isValidZoomId,
    formatZoomId,
    plainText,
    shortBroadcastTitle,
    streamLinkInput,
    streamLinkToken,
    parseLinkDetails,
  };
}
