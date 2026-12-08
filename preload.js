const { contextBridge, ipcRenderer } = require("electron");

const listen = (channel) => (callback) => {
  ipcRenderer.on(channel, (_event, ...args) => callback(...args));
};

contextBridge.exposeInMainWorld("launcher", {
  getVersion: () => ipcRenderer.invoke("app:getVersion"),
  isOnline: () => ipcRenderer.invoke("net:isOnline"),
  readPrefs: () => ipcRenderer.invoke("prefs:read"),
  // Resolves to false if prefs.json could not be written
  writePrefs: (json) => ipcRenderer.invoke("prefs:write", json),
  exportPrefs: (json) => ipcRenderer.invoke("prefs:export", json),
  // Resolves to "imported" (the window then reloads), "canceled" or "invalid"
  importPrefs: () => ipcRenderer.invoke("prefs:import"),
  setOpenAtLogin: (openAtLogin) =>
    ipcRenderer.send("app:setOpenAtLogin", !!openAtLogin),
  openZoom: (meetingId, password, name) =>
    ipcRenderer.invoke("zoom:join", meetingId, password, name),
  openReleasesPage: () => ipcRenderer.send("shell:openReleasesPage"),
  runQuickSupport: () => ipcRenderer.invoke("quickSupport:run"),
  // Resolves to false if the system refused to shut down
  powerOff: () => ipcRenderer.invoke("power:off"),
  quit: () => ipcRenderer.send("app:quit"),
  autoUpdate: () => ipcRenderer.send("autoUpdate"),
  onHideThenShow: listen("hideThenShow"),
  onUpdateDownloadProgress: listen("updateDownloadProgress"),
  onMacUpdate: listen("macUpdate"),
  onGoAhead: listen("goAhead"),
  onQuickSupportProgress: listen("quickSupport:progress"),
});
