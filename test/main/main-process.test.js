// main.js run against fake Electron modules (see test/helpers/fake-electron.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startMain } = require("../helpers/fake-electron");

const nextTick = () => new Promise((resolve) => setImmediate(resolve));
const quiet = (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
};

test("the window is sandboxed and loads index.html", async (t) => {
  const main = await startMain(t);
  const { webPreferences } = main.window.options;
  assert.equal(webPreferences.contextIsolation, true);
  assert.equal(webPreferences.nodeIntegration, false);
  assert.equal(webPreferences.sandbox, true);
  assert.equal(path.basename(webPreferences.preload), "preload.js");
  assert.equal(path.basename(main.window.loadedFile), "index.html");
  assert.deepEqual(main.window.webContents.windowOpenHandler(), {
    action: "deny",
  });
  let prevented = false;
  main.window.webContents["will-navigate"]({
    preventDefault: () => (prevented = true),
  });
  assert.equal(prevented, true);
});

test("every handler refuses messages from other frames and pages", async (t) => {
  const main = await startMain(t);
  assert.ok(main.handlers.size >= 9);
  for (const channel of main.handlers.keys()) {
    for (const event of [main.fromIframe, main.fromOtherPage, {}]) {
      assert.throws(
        () => main.invoke(channel, event, "x"),
        /untrusted sender/,
        channel,
      );
    }
  }
  assert.deepEqual(main.calls.execFile, []);
});

test("one-way messages from other frames and pages are ignored", async (t) => {
  const main = await startMain(t);
  main.emit("app:quit", main.fromIframe);
  main.emit("app:quit", main.fromOtherPage);
  main.emit("shell:openReleasesPage", main.fromOtherPage);
  assert.equal(main.calls.quit, 0);
  assert.deepEqual(main.calls.openExternal, []);
  main.emit("app:quit", main.trusted);
  assert.equal(main.calls.quit, 1);
});

test("app:getVersion returns the app version", async (t) => {
  const main = await startMain(t);
  assert.equal(await main.invoke("app:getVersion", main.trusted), "1.2.3");
});

test("prefs:write saves the settings, and prefs:read returns them", async (t) => {
  const main = await startMain(t);
  assert.equal(await main.invoke("prefs:read", main.trusted), null);
  assert.equal(
    await main.invoke("prefs:write", main.trusted, "{\"username\":\"A\"}"),
    true,
  );
  assert.equal(
    await main.invoke("prefs:read", main.trusted),
    "{\"username\":\"A\"}",
  );
  assert.equal(await main.invoke("prefs:write", main.trusted, { a: 1 }), false);
  assert.equal(
    fs.readFileSync(main.prefsFile, "utf8"),
    "{\"username\":\"A\"}",
  );
});

test("prefs:write reports a file that can't be written", async (t) => {
  quiet(t);
  const main = await startMain(t);
  fs.mkdirSync(main.prefsFile + ".tmp");
  assert.equal(await main.invoke("prefs:write", main.trusted, "{}"), false);
});

test("prefs:export writes the file the user chose", async (t) => {
  const main = await startMain(t);
  assert.equal(await main.invoke("prefs:export", main.trusted, "{}"), false);
  const target = path.join(main.userData, "export.json");
  main.behaviour.saveDialog = { canceled: false, filePath: target };
  assert.equal(await main.invoke("prefs:export", main.trusted, 42), false);
  assert.equal(
    await main.invoke("prefs:export", main.trusted, "{\"linkArray\":\"[]\"}"),
    true,
  );
  assert.equal(fs.readFileSync(target, "utf8"), "{\"linkArray\":\"[]\"}");
});

test("prefs:import only accepts JW Launcher settings files", async (t) => {
  quiet(t);
  const main = await startMain(t);
  assert.equal(await main.invoke("prefs:import", main.trusted), "canceled");

  const pick = (name, content) => {
    const file = path.join(main.userData, name);
    if (content !== undefined) fs.writeFileSync(file, content);
    main.behaviour.openDialog = { canceled: false, filePaths: [file] };
  };
  pick("missing.json");
  assert.equal(await main.invoke("prefs:import", main.trusted), "invalid");
  pick("package.json", "{\"name\":\"x\"}");
  assert.equal(await main.invoke("prefs:import", main.trusted), "invalid");
  assert.equal(fs.existsSync(main.prefsFile), false);
  assert.equal(main.calls.reload, 0);

  pick("good.json", "{\"username\":\"B\",\"linkArray\":\"[]\"}");
  assert.equal(await main.invoke("prefs:import", main.trusted), "imported");
  assert.deepEqual(JSON.parse(fs.readFileSync(main.prefsFile, "utf8")), {
    username: "B",
    linkArray: "[]",
  });
  await nextTick();
  assert.equal(main.calls.reload, 1);
});

test("zoom:join opens a zoommtg: link built in the main process", async (t) => {
  const main = await startMain(t);
  await main.invoke("zoom:join", main.trusted, "123 456 789", "p w", "Ann");
  assert.deepEqual(main.calls.openExternal, [
    "zoommtg://zoom.us/join?confno=123456789&pwd=p%20w&uname=Ann",
  ]);
  assert.throws(
    () => main.invoke("zoom:join", main.trusted, "", "pw", "Ann"),
    /Missing Zoom meeting ID/,
  );
});

test("shell:openReleasesPage opens the latest release", async (t) => {
  const main = await startMain(t);
  main.emit("shell:openReleasesPage", main.trusted);
  assert.deepEqual(main.calls.openExternal, [
    "https://github.com/sircharlo/jw-launcher/releases/latest",
  ]);
});

test("power:off runs the system's shutdown command (faked)", async (t) => {
  quiet(t);
  const main = await startMain(t);
  assert.equal(await main.invoke("power:off", main.trusted), true);
  assert.ok(main.calls.execFile.length >= 1);
  assert.match(main.calls.execFile[0][0], /^(shutdown|osascript|systemctl)$/);

  main.behaviour.execFileError = new Error("refused");
  assert.equal(await main.invoke("power:off", main.trusted), false);
});

test("app:setOpenAtLogin sets the login item (or the Linux autostart entry)", async (t) => {
  const main = await startMain(t);
  if (process.platform === "linux") {
    main.electron.app.isPackaged = true;
    const saved = { ...process.env };
    t.after(() => {
      process.env.XDG_CONFIG_HOME = saved.XDG_CONFIG_HOME;
      process.env.APPIMAGE = saved.APPIMAGE;
      if (saved.XDG_CONFIG_HOME === undefined) delete process.env.XDG_CONFIG_HOME;
      if (saved.APPIMAGE === undefined) delete process.env.APPIMAGE;
    });
    process.env.XDG_CONFIG_HOME = main.userData;
    process.env.APPIMAGE = "/apps/JW.AppImage";
    const file = path.join(main.userData, "autostart", "jw-launcher.desktop");
    main.emit("app:setOpenAtLogin", main.trusted, true);
    assert.match(fs.readFileSync(file, "utf8"), /Exec="\/apps\/JW.AppImage"/);
    main.emit("app:setOpenAtLogin", main.trusted, false);
    assert.equal(fs.existsSync(file), false);
  } else {
    main.emit("app:setOpenAtLogin", main.trusted, 1);
    main.emit("app:setOpenAtLogin", main.trusted, 0);
    assert.deepEqual(main.calls.loginItems, [
      { openAtLogin: true },
      { openAtLogin: false },
    ]);
  }
});

test("quickSupport:run downloads QuickSupport and opens it", async (t) => {
  const main = await startMain(t);
  const chunks = [Uint8Array.of(1, 2), Uint8Array.of(3)];
  main.behaviour.fetch = async () => ({
    ok: true,
    headers: { get: () => "3" },
    body: {
      getReader: () => ({
        read: async () =>
          chunks.length
            ? { done: false, value: chunks.shift() }
            : { done: true },
      }),
    },
  });
  const sender = { sent: [], send: (...args) => sender.sent.push(args) };
  assert.equal(await main.invoke("quickSupport:run", { ...main.trusted, sender }), true);
  assert.equal(main.calls.openPath.length, 1);
  assert.deepEqual([...fs.readFileSync(main.calls.openPath[0])], [1, 2, 3]);
  assert.deepEqual(sender.sent.at(-1), ["quickSupport:progress", 100]);
});

test("quickSupport:run reports a failed download", async (t) => {
  quiet(t);
  const main = await startMain(t);
  assert.equal(await main.invoke("quickSupport:run", main.trusted), false);
  main.behaviour.fetch = async () => ({ ok: false, status: 503 });
  assert.equal(await main.invoke("quickSupport:run", main.trusted), false);
  assert.deepEqual(main.calls.openPath, []);
});

test("JW Stream requests get the session's cookies and headers", async (t) => {
  const main = await startMain(t);
  const { beforeSendHeaders, headersReceived } = main.webRequest;
  assert.deepEqual(beforeSendHeaders.filter, {
    urls: ["https://stream.jw.org/*"],
  });
  const responseHeaders = { "set-cookie": ["sid=1; Max-Age=60"] };
  headersReceived.listener({ responseHeaders }, (result) => {
    assert.equal(result.responseHeaders, responseHeaders);
  });
  let sent;
  beforeSendHeaders.listener(
    {
      url: "https://stream.jw.org/api/v1/program/x",
      method: "GET",
      requestHeaders: {},
    },
    (result) => (sent = result.requestHeaders),
  );
  assert.match(sent.Cookie, /^sid=1; stream-session-expiry=\d+$/);
  assert.equal(sent.Referer, "https://stream.jw.org/home");
});

test("an update check that finds nothing lets the app start", async (t) => {
  const main = await startMain(t);
  main.emit("autoUpdate", main.trusted);
  await nextTick();
  assert.equal(main.calls.checkForUpdates, 1);
  assert.deepEqual(main.calls.sent.map(([channel]) => channel), [
    "hideThenShow",
    "goAhead",
  ]);
});

test("a failed update check still lets the app start", async (t) => {
  quiet(t);
  const main = await startMain(t);
  main.behaviour.updateCheck = () => Promise.reject(new Error("offline"));
  main.emit("autoUpdate", main.trusted);
  await nextTick();
  assert.deepEqual(main.calls.sent.at(-1), ["goAhead"]);
  main.updaterEvents.get("error")();
  assert.deepEqual(main.calls.sent.at(-1), ["goAhead"]);
});

test("an available update is downloaded, or offered on macOS", async (t) => {
  quiet(t);
  const main = await startMain(t);
  main.updaterEvents.get("update-available")();
  if (process.platform === "darwin") {
    assert.deepEqual(main.calls.sent, [["goAhead"], ["macUpdate"]]);
    return;
  }
  assert.equal(main.calls.downloadUpdate, 1);
  main.updaterEvents.get("download-progress")({ percent: 50 });
  assert.deepEqual(main.calls.sent.at(-1), ["updateDownloadProgress", [50]]);
  main.updaterEvents.get("update-downloaded")();
  await nextTick();
  assert.equal(main.calls.quitAndInstall, 1);

  main.behaviour.updateDownload = () => Promise.reject(new Error("broken"));
  main.updaterEvents.get("update-available")();
  await nextTick();
  assert.deepEqual(main.calls.sent.at(-1), ["goAhead"]);
});
