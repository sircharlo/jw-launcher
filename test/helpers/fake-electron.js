// Loads main.js with fake `electron`, `electron-updater` and `child_process`
// modules, so its IPC handlers can be tested without starting Electron.
// The fake execFile only records commands: nothing is ever run, so tests of
// "power:off" can't shut the computer down.
const Module = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..", "..");
const MAIN = path.join(ROOT, "main.js");
const INDEX_URL = pathToFileURL(path.join(ROOT, "index.html")).href;

function createFakes(userData) {
  const handlers = new Map();
  const listeners = new Map();
  const updaterEvents = new Map();
  const calls = {
    openExternal: [],
    openPath: [],
    execFile: [],
    loginItems: [],
    sent: [],
    quit: 0,
    reload: 0,
    checkForUpdates: 0,
    downloadUpdate: 0,
    quitAndInstall: 0,
  };
  // What the fakes return; tests change these
  const behaviour = {
    execFileError: null,
    openDialog: { canceled: true, filePaths: [] },
    saveDialog: { canceled: true },
    fetch: () => Promise.reject(new Error("offline")),
    updateCheck: () => Promise.resolve(null),
    updateDownload: () => Promise.resolve(),
  };
  const mainFrame = { processId: 1, routingId: 1, url: INDEX_URL };
  const webRequest = {};
  const webContents = {
    mainFrame,
    session: {
      clearCache: () => Promise.resolve(),
      clearStorageData: () => Promise.resolve(),
      webRequest: {
        onBeforeSendHeaders: (filter, listener) => {
          webRequest.beforeSendHeaders = { filter, listener };
        },
        onHeadersReceived: (filter, listener) => {
          webRequest.headersReceived = { filter, listener };
        },
      },
    },
    setWindowOpenHandler: (handler) => {
      webContents.windowOpenHandler = handler;
    },
    on: (event, listener) => {
      webContents[event] = listener;
    },
    send: (...args) => calls.sent.push(args),
    reload: () => calls.reload++,
  };
  class BrowserWindow {
    constructor(options) {
      this.options = options;
      this.webContents = webContents;
      fakes.window = this;
    }
    isDestroyed() {
      return false;
    }
    isMinimized() {
      return false;
    }
    // What main.js does to its window doesn't matter to these tests
    setMenuBarVisibility() {
      // no window to change
    }
    loadFile(file) {
      this.loadedFile = file;
    }
    maximize() {
      // no window to change
    }
    on() {
      // no window events
    }
    show() {
      // no window to change
    }
    focus() {
      // no window to change
    }
    restore() {
      // no window to change
    }
  }
  const app = {
    isPackaged: false,
    getPath: () => userData,
    getVersion: () => "1.2.3",
    requestSingleInstanceLock: () => true,
    on: () => {},
    whenReady: () => Promise.resolve(),
    quit: () => calls.quit++,
    setLoginItemSettings: (settings) => calls.loginItems.push(settings),
  };
  const fakes = {
    calls,
    behaviour,
    handlers,
    listeners,
    updaterEvents,
    mainFrame,
    webRequest,
    userData,
    electron: {
      app,
      BrowserWindow,
      dialog: {
        showOpenDialog: async () => behaviour.openDialog,
        showSaveDialog: async () => behaviour.saveDialog,
      },
      ipcMain: {
        handle: (channel, listener) => handlers.set(channel, listener),
        on: (channel, listener) => listeners.set(channel, listener),
      },
      net: { fetch: (...args) => behaviour.fetch(...args) },
      shell: {
        openExternal: async (url) => {
          calls.openExternal.push(url);
        },
        openPath: async (file) => {
          calls.openPath.push(file);
          return "";
        },
      },
    },
    updater: {
      autoUpdater: {
        on: (event, listener) => updaterEvents.set(event, listener),
        checkForUpdates: () => {
          calls.checkForUpdates++;
          return behaviour.updateCheck();
        },
        downloadUpdate: () => {
          calls.downloadUpdate++;
          return behaviour.updateDownload();
        },
        quitAndInstall: () => calls.quitAndInstall++,
      },
    },
    childProcess: {
      execFile: (command, args, callback) => {
        calls.execFile.push([command, args]);
        setImmediate(() => callback(behaviour.execFileError));
      },
    },
  };
  return fakes;
}

function loadMain(fakes) {
  const originalLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === "electron") return fakes.electron;
    if (request === "electron-updater") return fakes.updater;
    if (request === "node:child_process" || request === "child_process") {
      fakes.childProcessFaked = true;
      return fakes.childProcess;
    }
    return originalLoad.call(this, request, ...rest);
  };
  try {
    delete require.cache[MAIN];
    require(MAIN);
  } finally {
    Module._load = originalLoad;
  }
}

// Starts main.js against fresh fakes and a temporary user-data folder,
// and waits for the window to be created
async function startMain(t) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "jwl-main-"));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true }));
  const fakes = createFakes(userData);
  loadMain(fakes);
  if (!fakes.childProcessFaked) {
    throw new Error("child_process was not faked: refusing to go on");
  }
  await new Promise((resolve) => setImmediate(resolve));
  const event = (frame) => ({ senderFrame: frame });
  return {
    ...fakes,
    prefsFile: path.join(userData, "prefs.json"),
    // An IPC event from the app's own page, and from elsewhere
    trusted: event(fakes.mainFrame),
    fromIframe: event({ ...fakes.mainFrame, routingId: 2 }),
    fromOtherPage: event({ ...fakes.mainFrame, url: "https://example.com/" }),
    invoke: (channel, event, ...args) =>
      fakes.handlers.get(channel)(event, ...args),
    emit: (channel, event, ...args) =>
      fakes.listeners.get(channel)(event, ...args),
  };
}

module.exports = { startMain };
