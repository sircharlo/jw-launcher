// JW Stream's API expects the headers and cookies its own web player sends.
// The page can't set Referer or Cookie itself, so the main process adds them
// to every request to stream.jw.org and keeps the cookies it receives.

// The headers to send with a request to stream.jw.org.
// `request` is Electron's onBeforeSendHeaders details; `cookieJar` is a Map.
function streamRequestHeaders({ url, method, requestHeaders }, cookieJar) {
  const headers = { ...requestHeaders };
  // The page asks for a Referer through X-Referer
  if (headers["X-Referer"]) {
    headers.Referer = headers["X-Referer"];
    delete headers["X-Referer"];
  } else {
    headers.Referer = "https://stream.jw.org/home";
  }
  if (cookieJar.size > 0) {
    headers.Cookie = Array.from(cookieJar, ([k, v]) => `${k}=${v}`).join("; ");
  }
  const xsrf = cookieJar.get("xsrf-token-stream");
  if (xsrf) headers["xsrf-token-stream"] = xsrf;
  headers.accept = headers.accept || "application/json";
  headers["x-requested-with"] =
    headers["x-requested-with"] || "XMLHttpRequest";
  if (method === "PUT") {
    headers["content-type"] = headers["content-type"] || "application/json";
  }
  const isLibraryApi =
    url.includes("/api/v1/libraryBranch/") || url.includes("/api/v1/program/");
  if (isLibraryApi && !url.includes("/auth/")) {
    headers["oidc-domain"] = headers["oidc-domain"] || "jworg";
  }
  return headers;
}

// Stores the cookies from a stream.jw.org response in `cookieJar`.
// A Max-Age is also kept as "stream-session-expiry" (seconds since 1970).
function rememberStreamCookies(responseHeaders, cookieJar, now = Date.now()) {
  const name = Object.keys(responseHeaders || {}).find(
    (key) => key.toLowerCase() === "set-cookie",
  );
  if (!name) return;
  const values = [responseHeaders[name]].flat();
  for (const cookie of values) {
    const parts = String(cookie)
      .split(";")
      .map((s) => s.trim());
    const eq = parts[0].indexOf("=");
    if (eq > 0) {
      cookieJar.set(parts[0].slice(0, eq).trim(), parts[0].slice(eq + 1));
    }
    const maxAge = parts.find((p) => /^Max-Age=/i.test(p));
    if (maxAge) {
      const seconds = Number.parseInt(maxAge.split("=")[1], 10);
      if (!Number.isNaN(seconds)) {
        const expiry = Math.floor(now / 1000) + seconds;
        cookieJar.set("stream-session-expiry", String(expiry));
      }
    }
  }
}

module.exports = { streamRequestHeaders, rememberStreamCookies };
