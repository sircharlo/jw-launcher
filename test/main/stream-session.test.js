const test = require("node:test");
const assert = require("node:assert/strict");
const {
  streamRequestHeaders,
  rememberStreamCookies,
} = require("../../main/stream-session");

const request = (overrides = {}) => ({
  url: "https://stream.jw.org/api/v1/libraryBranch/home/category",
  method: "GET",
  requestHeaders: {},
  ...overrides,
});

test("streamRequestHeaders turns X-Referer into Referer", () => {
  const headers = streamRequestHeaders(
    request({ requestHeaders: { "X-Referer": "https://stream.jw.org/t/abc" } }),
    new Map(),
  );
  assert.equal(headers.Referer, "https://stream.jw.org/t/abc");
  assert.equal("X-Referer" in headers, false);
});

test("streamRequestHeaders defaults the Referer and JSON headers", () => {
  const headers = streamRequestHeaders(request(), new Map());
  assert.equal(headers.Referer, "https://stream.jw.org/home");
  assert.equal(headers.accept, "application/json");
  assert.equal(headers["x-requested-with"], "XMLHttpRequest");
  assert.equal(headers["oidc-domain"], "jworg");
  assert.equal("Cookie" in headers, false);
  assert.equal("content-type" in headers, false);
});

test("streamRequestHeaders sends the stored cookies and xsrf token", () => {
  const jar = new Map([
    ["session", "s1"],
    ["xsrf-token-stream", "t1"],
  ]);
  const headers = streamRequestHeaders(request({ method: "PUT" }), jar);
  assert.equal(headers.Cookie, "session=s1; xsrf-token-stream=t1");
  assert.equal(headers["xsrf-token-stream"], "t1");
  assert.equal(headers["content-type"], "application/json");
});

test("streamRequestHeaders leaves the auth API without oidc-domain", () => {
  const headers = streamRequestHeaders(
    request({ url: "https://stream.jw.org/api/v1/auth/login/share" }),
    new Map(),
  );
  assert.equal("oidc-domain" in headers, false);
});

test("streamRequestHeaders doesn't change the original headers", () => {
  const original = { "X-Referer": "r" };
  streamRequestHeaders(request({ requestHeaders: original }), new Map());
  assert.deepEqual(original, { "X-Referer": "r" });
});

test("rememberStreamCookies stores cookies and the session expiry", () => {
  const jar = new Map();
  rememberStreamCookies(
    {
      "Set-Cookie": [
        "session=abc=def; Path=/; Max-Age=3600; HttpOnly",
        "xsrf-token-stream=t2; Path=/",
      ],
    },
    jar,
    1_000_000,
  );
  assert.equal(jar.get("session"), "abc=def");
  assert.equal(jar.get("xsrf-token-stream"), "t2");
  assert.equal(jar.get("stream-session-expiry"), String(1000 + 3600));
});

test("rememberStreamCookies ignores responses without usable cookies", () => {
  const jar = new Map();
  rememberStreamCookies({}, jar);
  rememberStreamCookies(undefined, jar);
  rememberStreamCookies({ "set-cookie": "=nameless; Max-Age=soon" }, jar);
  assert.equal(jar.size, 0);
});
