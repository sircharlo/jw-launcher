const test = require("node:test");
const assert = require("node:assert/strict");

const {
  zoomIdDigits,
  isValidZoomId,
  formatZoomId,
  plainText,
  shortBroadcastTitle,
} = require("../utils/links");

test("isValidZoomId accepts 9 to 12 digits, with or without separators", () => {
  for (const ok of [
    "123456789",
    "123 456 789",
    "123-456-7890",
    "123 456 7890 12",
    " 123456789012 ",
  ]) {
    assert.equal(isValidZoomId(ok), true, ok);
  }
});

test("isValidZoomId rejects short, long and non-numeric input", () => {
  for (const bad of [
    "",
    "12345678",
    "1234567890123",
    "abc 456 789",
    "123 456 78a",
    null,
  ]) {
    assert.equal(isValidZoomId(bad), false, String(bad));
  }
});

test("formatZoomId groups digits the way Zoom does", () => {
  assert.equal(formatZoomId("123456789"), "123 456 789");
  assert.equal(formatZoomId("1234567890"), "123 456 7890");
  assert.equal(formatZoomId("12345678901"), "123 456 7890 1");
  assert.equal(formatZoomId(" 123-456-7890 "), "123 456 7890");
});

test("formatZoomId keeps half-typed or odd input instead of wiping it", () => {
  assert.equal(formatZoomId("12345"), "123 45");
  assert.equal(formatZoomId(" abc "), "abc");
  assert.equal(formatZoomId(undefined), "");
});

test("zoomIdDigits strips spaces and dashes only", () => {
  assert.equal(zoomIdDigits("123 456-789"), "123456789");
  assert.equal(zoomIdDigits("12a"), "12a");
  assert.equal(zoomIdDigits(undefined), "");
});

test("plainText drops markup and surrounding spaces", () => {
  assert.equal(plainText(" <em>JW</em> Broadcasting "), "JW Broadcasting");
  assert.equal(plainText(null), "");
});

test("plainText leaves no angle brackets behind from nested tags", () => {
  for (const nasty of ["<scr<script>ipt>alert(1)", "a <b", "1 > 0", "<<b>>x"]) {
    assert.doesNotMatch(plainText(nasty), /[<>]/, nasty);
  }
});

test("shortBroadcastTitle keeps the part before the site name", () => {
  assert.equal(
    shortBroadcastTitle("JW Broadcasting—TV Online | Jehovah's Witnesses"),
    "JW Broadcasting—TV Online",
  );
  assert.equal(shortBroadcastTitle("<em>JW</em> Broadcasting"), "JW Broadcasting");
});

test("shortBroadcastTitle falls back to JW Broadcasting", () => {
  for (const empty of ["", " | Jehovah's Witnesses", "<b></b>", undefined]) {
    assert.equal(shortBroadcastTitle(empty), "JW Broadcasting", String(empty));
  }
});
