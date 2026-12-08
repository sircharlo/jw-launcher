// Loaded with --require before main.js when the end-to-end tests start the
// app, so its window doesn't cover the screen or take the keyboard focus
// while they run. The window still renders normally: it is shown, but
// off-screen, inactive, not focusable and out of the taskbar. Playwright
// drives the page directly, so it doesn't need the window to be on screen.
// Set E2E_SHOW_WINDOW=1 to watch the tests instead.
const Module = require("node:module");

function offscreenElectron(electron) {
  // Named BrowserWindow: BrowserWindow.getAllWindows() and friends only list
  // windows whose constructor has that name
  const OffscreenWindow = class BrowserWindow extends electron.BrowserWindow {
    constructor(options = {}) {
      super({
        ...options,
        show: false,
        fullscreen: false,
        x: -32000,
        y: -32000,
        width: Math.max(options.minWidth ?? 0, 1366),
        height: Math.max(options.minHeight ?? 0, 768),
        skipTaskbar: true,
        focusable: false,
        webPreferences: {
          ...options.webPreferences,
          // An off-screen window counts as hidden: keep timers and
          // animations running at full speed anyway
          backgroundThrottling: false,
        },
      });
      super.showInactive();
    }
    show() {
      this.showInactive();
    }
    focus() {
      // Never take the focus from the user's own windows
    }
    maximize() {
      // Stay off-screen at the size given above
    }
    setFullScreen() {
      // Stay off-screen at the size given above
    }
  };
  return new Proxy(electron, {
    get: (target, name) =>
      name === "BrowserWindow" ? OffscreenWindow : target[name],
  });
}

if (!process.env.E2E_SHOW_WINDOW) {
  const originalLoad = Module._load;
  let patched = null;
  Module._load = function (request, ...rest) {
    const loaded = originalLoad.call(this, request, ...rest);
    if (request !== "electron" || typeof loaded?.BrowserWindow !== "function") {
      return loaded;
    }
    patched ??= offscreenElectron(loaded);
    return patched;
  };
}
