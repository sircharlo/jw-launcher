const { app, BrowserWindow, dialog, ipcMain, net, shell } = require("electron"),
  { autoUpdater } = require("electron-updater"),
  { execFile } = require("node:child_process"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { createConnection } = require("node:net"),
  { fileURLToPath } = require("node:url");
let win = null;
const cookieJar = new Map();
const indexPath = path.join(__dirname, "index.html");
const prefsFile = path.join(app.getPath("userData"), "prefs.json");
const quickSupportUrls = {
  darwin: "https://download.teamviewer.com/download/TeamViewerQS.dmg",
  linux:
    "https://download.teamviewer.com/download/version_11x/teamviewer_qs.tar.gz",
  win32: "https://download.teamviewer.com/download/TeamViewerQS.exe",
};
// Is this the file:// URL of our index.html? Compared as paths, not strings:
// Chromium normalises file URLs (e.g. upper-cases the Windows drive letter,
// percent-encodes differently), so a string match blocked every IPC call when
// the app was started from a path like c:\...
function isIndexUrl(url) {
  try {
    const file = path.normalize(fileURLToPath(String(url).split("#")[0]));
    return process.platform === "win32"
      ? file.toLowerCase() === indexPath.toLowerCase()
      : file === indexPath;
  } catch {
    return false;
  }
}
// Only answer IPC from our window's main frame showing our own page
function fromApp(event) {
  const frame = event.senderFrame;
  if (!frame || !win || win.isDestroyed()) return false;
  const main = win.webContents.mainFrame;
  return (
    frame.processId === main.processId &&
    frame.routingId === main.routingId &&
    isIndexUrl(frame.url)
  );
}
// Messages to the renderer; a no-op before the window exists or after it closed
function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}
function handle(channel, listener) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error("Blocked IPC from untrusted sender");
    return listener(event, ...args);
  });
}
function on(channel, listener) {
  ipcMain.on(channel, (event, ...args) => {
    if (fromApp(event)) listener(event, ...args);
  });
}
function isOnline() {
  return new Promise((resolve) => {
    const client = createConnection(443, "www.jw.org");
    client.setTimeout(5000);
    client.on("timeout", () => {
      client.destroy();
      resolve(false);
    });
    client.on("connect", () => {
      client.destroy();
      resolve(true);
    });
    client.on("error", (e) => {
      console.error(e);
      resolve(false);
    });
  });
}
const QUICKSUPPORT_TIMEOUT_MS = 5 * 60 * 1000;
async function runQuickSupport(event) {
  const url = quickSupportUrls[process.platform];
  if (!url) return false;
  try {
    // A stalled download would otherwise keep the wait overlay up forever
    const response = await net.fetch(url, {
      signal: AbortSignal.timeout(QUICKSUPPORT_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      if (total) event.sender.send("quickSupport:progress", (loaded / total) * 100);
    }
    const destPath = path.join(app.getPath("userData"), path.basename(url));
    try {
      fs.writeFileSync(destPath, Buffer.concat(chunks));
    } catch (e) {
      // On Windows a QuickSupport that is still running locks its .exe:
      // open the copy we already have instead of failing
      if (!fs.existsSync(destPath)) throw e;
      console.warn("Reusing existing QuickSupport download:", e.message);
    }
    const err = await shell.openPath(destPath);
    if (err) throw new Error(err);
    return true;
  } catch (e) {
    console.error("Failed to run TeamViewer QuickSupport:", e);
    return false;
  }
}
// Write to a temp file, flush it, then rename over the target, so a power
// cut mid-write can't leave a truncated prefs.json (which reset all settings)
function writeFileAtomic(file, data) {
  const tmp = file + ".tmp";
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // e.g. the target is briefly locked on Windows: fall back to a plain write
    console.warn("Atomic rename failed, writing directly:", e.message);
    fs.writeFileSync(file, data);
    fs.rmSync(tmp, { force: true });
  }
}
const PREFS_FILE_FILTERS = [
  { name: "JW Launcher settings", extensions: ["json"] },
];
// Keys every exported settings file has, to reject unrelated JSON files
const PREFS_MARKER_KEYS = ["linkArray", "scheduleArray", "username"];
// Replaces prefs.json with a file the user picks (typically one made with
// Export settings on another computer), then reloads the window so the new
// settings take effect. Resolves to "imported", "canceled" or "invalid".
async function importPrefs() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    properties: ["openFile"],
    filters: PREFS_FILE_FILTERS,
  });
  if (canceled || !filePaths?.length) return "canceled";
  let imported;
  try {
    imported = JSON.parse(fs.readFileSync(filePaths[0], "utf8"));
  } catch (e) {
    console.error("Could not read the settings file:", e);
    return "invalid";
  }
  const isPrefs =
    !!imported &&
    typeof imported === "object" &&
    !Array.isArray(imported) &&
    PREFS_MARKER_KEYS.some((key) => key in imported);
  if (!isPrefs) return "invalid";
  writeFileAtomic(prefsFile, JSON.stringify(imported, null, 2));
  setImmediate(() => {
    if (win && !win.isDestroyed()) win.webContents.reload();
  });
  return "imported";
}
function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (err) => {
      if (err) reject(err instanceof Error ? err : new Error(String(err)));
      else resolve();
    });
  });
}
// power-control ran `shutdown -h now` on macOS and Linux, which needs root,
// and ignored its errors, so Shutdown silently did nothing there.
async function powerOff() {
  if (process.platform === "win32") {
    await runCommand("shutdown", ["-s", "-t", "0"]);
  } else if (process.platform === "darwin") {
    // Same as Apple menu > Shut Down. The first use asks for permission to
    // control System Events.
    await runCommand("osascript", [
      "-e",
      'tell application "System Events" to shut down',
    ]);
  } else {
    // systemd-logind lets the logged-in user power off; older systems may
    // still allow shutdown(8)
    try {
      await runCommand("systemctl", ["poweroff"]);
    } catch (e) {
      console.warn("systemctl poweroff failed, trying shutdown:", e.message);
      await runCommand("shutdown", ["-h", "now"]);
    }
  }
}
// Electron's login items only exist on Windows and macOS; on Linux, use an
// XDG autostart entry instead.
function setOpenAtLogin(openAtLogin) {
  if (process.platform !== "linux") {
    app.setLoginItemSettings({ openAtLogin });
    return;
  }
  if (!app.isPackaged) return;
  const dir = path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
    "autostart",
  );
  const file = path.join(dir, "jw-launcher.desktop");
  try {
    if (openAtLogin) {
      // An AppImage runs from a temporary mount: start the AppImage itself
      const exec = (process.env.APPIMAGE || process.execPath).replaceAll(
        /["`$\\]/g,
        String.raw`\$&`,
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        file,
        [
          "[Desktop Entry]",
          "Type=Application",
          "Name=JW Launcher",
          `Exec="${exec}"`,
          "X-GNOME-Autostart-enabled=true",
          "",
        ].join("\n"),
      );
    } else {
      fs.rmSync(file, { force: true });
    }
  } catch (e) {
    console.error("Could not update the autostart entry:", e);
  }
}
function registerIpc() {
  handle("app:getVersion", () => app.getVersion());
  handle("net:isOnline", () => isOnline());
  handle("prefs:read", () =>
    fs.existsSync(prefsFile) ? fs.readFileSync(prefsFile, "utf8") : null,
  );
  // Resolves to false when the file could not be written
  handle("prefs:write", (_event, json) => {
    if (typeof json !== "string") return false;
    try {
      writeFileAtomic(prefsFile, json);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  });
  handle("prefs:export", async (_event, json) => {
    if (typeof json !== "string") return false;
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: "prefs.json",
      filters: PREFS_FILE_FILTERS,
    });
    if (canceled || !filePath) return false;
    fs.writeFileSync(filePath, json);
    return true;
  });
  handle("prefs:import", () => importPrefs());
  on("app:setOpenAtLogin", (_event, openAtLogin) => {
    setOpenAtLogin(!!openAtLogin);
  });
  // URLs are built here from fixed templates; the renderer never supplies one
  handle("zoom:join", (_event, meetingId, password, name) => {
    const confno = String(meetingId ?? "").replace(/\D+/g, "");
    if (!confno) throw new Error("Missing Zoom meeting ID");
    return shell.openExternal(
      "zoommtg://zoom.us/join?confno=" +
        confno +
        "&pwd=" +
        encodeURIComponent(String(password ?? "")) +
        "&uname=" +
        encodeURIComponent(String(name ?? "")),
    );
  });
  on("shell:openReleasesPage", () => {
    shell
      .openExternal("https://github.com/sircharlo/jw-launcher/releases/latest")
      .catch(console.error);
  });
  handle("quickSupport:run", (event) => runQuickSupport(event));
  handle("power:off", () =>
    powerOff().then(
      () => true,
      (e) => {
        console.error("Shutdown failed:", e);
        return false;
      },
    ),
  );
  on("app:quit", () => app.quit());
}
function createUpdateWindow() {
  win = new BrowserWindow({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    minWidth: 1366,
    minHeight: 768,
    fullscreen: true,
    //  alwaysOnTop: true,
    title: "JW Launcher",
  });
  const ses = win.webContents.session;
  ses.clearCache();
  ses.clearStorageData();
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://stream.jw.org/*'] }, (details, callback) => {
    const headers = details.requestHeaders;
    // Set Referer
    if (headers['X-Referer']) {
      headers['Referer'] = headers['X-Referer'];
      delete headers['X-Referer'];
    } else {
      headers['Referer'] = 'https://stream.jw.org/home';
    }
    // Set Cookie
    if (cookieJar.size > 0) {
      headers['Cookie'] = Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }
    // Set xsrf-token-stream
    const xsrf = cookieJar.get('xsrf-token-stream');
    if (xsrf) {
      headers['xsrf-token-stream'] = xsrf;
    }
    // Set default headers
    headers['accept'] = headers['accept'] || 'application/json';
    headers['x-requested-with'] = headers['x-requested-with'] || 'XMLHttpRequest';
    if (details.method === 'PUT') {
      headers['content-type'] = headers['content-type'] || 'application/json';
    }
    if ((details.url.includes('/api/v1/libraryBranch/') || details.url.includes('/api/v1/program/')) && !details.url.includes('/auth/')) {
      headers['oidc-domain'] = headers['oidc-domain'] || 'jworg';
    }
    callback({ requestHeaders: headers });
  });
  ses.webRequest.onHeadersReceived({ urls: ['https://stream.jw.org/*'] }, (details, callback) => {
    // Update cookies from set-cookie
    const setCookie = details.responseHeaders['set-cookie'];
    if (setCookie) {
      const sc = Array.isArray(setCookie) ? setCookie : [setCookie];
      for (const c of sc) {
        const parts = c.split(";").map(s => s.trim());
        const pair = parts[0];
        const eq = pair.indexOf("=");
        if (eq > 0) cookieJar.set(pair.substring(0, eq).trim(), pair.substring(eq + 1));
        const maxAgeAttr = parts.find(p => /^Max-Age=/i.test(p));
        if (maxAgeAttr) {
          const maxAge = parseInt(maxAgeAttr.split("=")[1]);
          if (!isNaN(maxAge)) {
            const exp = Math.floor(Date.now() / 1000) + maxAge;
            cookieJar.set("stream-session-expiry", String(exp));
          }
        }
      }
    }
    callback({ responseHeaders: details.responseHeaders });
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.setMenuBarVisibility(false);
  win.loadFile("index.html");
  win.maximize();
  win.on("show", () => {
    win.focus();
  });
  win.show();
}
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  registerIpc();
  // electron-updater emits "error" AND rejects the promise when a check or a
  // download fails. The error event drives the UI; the catches only keep the
  // rejection from going unhandled (the renderer ignores duplicate goAheads).
  on("autoUpdate", () => {
    send("hideThenShow", ["InternetCheck", "UpdateCheck"]);
    autoUpdater
      .checkForUpdates()
      .then((result) => {
        if (!result) send("goAhead");
      })
      .catch((err) => {
        console.error("Update check failed:", err);
        send("goAhead");
      });
  });
  autoUpdater.on("error", () => {
    send("goAhead");
  });
  autoUpdater.on("update-not-available", () => {
    send("goAhead");
  });
  autoUpdater.on("update-available", () => {
    if (process.platform == "darwin") {
      send("goAhead");
      send("macUpdate");
    } else {
      send("hideThenShow", ["UpdateCheck", "UpdateAvailable"]);
      autoUpdater.downloadUpdate().catch((err) => {
        console.error("Update download failed:", err);
        send("goAhead");
      });
    }
  });
  autoUpdater.on("download-progress", (prog) => {
    send("updateDownloadProgress", [prog.percent]);
  });
  autoUpdater.on("update-downloaded", () => {
    send("hideThenShow", ["UpdateAvailable", "UpdateDownloaded"]);
    setImmediate(() => {
      autoUpdater.quitAndInstall();
    });
  });
  autoUpdater.logger = console;
  autoUpdater.autoDownload = false;
  app.whenReady().then(createUpdateWindow);
  app.on("window-all-closed", () => {
    app.quit();
  });
}
