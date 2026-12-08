// System actions: joining Zoom, shutting down and starting at login.
const path = require("node:path");

// The zoommtg: link that makes Zoom join a meeting. Built here from a fixed
// template; the page never supplies a URL. The passcode is optional: without
// one, Zoom asks for it if the meeting has one, rather than trying it empty.
function zoomJoinUrl(meetingId, password, name) {
  const confno = String(meetingId ?? "").replaceAll(/\D+/g, "");
  if (!confno) throw new Error("Missing Zoom meeting ID");
  const pwd = String(password ?? "");
  return (
    "zoommtg://zoom.us/join?confno=" +
    confno +
    (pwd ? "&pwd=" + encodeURIComponent(pwd) : "") +
    "&uname=" +
    encodeURIComponent(String(name ?? ""))
  );
}

// The commands that shut the computer down, tried in order until one works.
// - macOS: same as Apple menu > Shut Down. The first use asks for permission
//   to control System Events.
// - Linux: systemd-logind lets the logged-in user power off; older systems
//   may still allow shutdown(8).
// (power-control used `shutdown -h now` on macOS and Linux, which needs root.)
function powerOffCommands(platform) {
  if (platform === "win32") return [["shutdown", ["-s", "-t", "0"]]];
  if (platform === "darwin") {
    return [
      ["osascript", ["-e", "tell application \"System Events\" to shut down"]],
    ];
  }
  return [
    ["systemctl", ["poweroff"]],
    ["shutdown", ["-h", "now"]],
  ];
}

// Runs powerOffCommands() with `run(command, args)`, which returns a promise.
// Rejects with the last error if every command fails.
async function powerOff(run, platform = process.platform) {
  let lastError = new Error("No shutdown command for " + platform);
  for (const [command, args] of powerOffCommands(platform)) {
    try {
      await run(command, args);
      return;
    } catch (e) {
      console.warn(command + " failed:", e.message);
      lastError = e;
    }
  }
  throw lastError;
}

// Linux has no login items: an XDG autostart entry starts the app instead
function autostartFile(env, homedir) {
  return path.posix.join(
    env.XDG_CONFIG_HOME || path.posix.join(homedir, ".config"),
    "autostart",
    "jw-launcher.desktop",
  );
}

// An AppImage runs from a temporary mount, so `execPath` should be the
// AppImage file itself. Quoted for the Exec key of a .desktop file.
function autostartEntry(execPath) {
  const exec = String(execPath).replaceAll(/["`$\\]/g, String.raw`\$&`);
  return [
    "[Desktop Entry]",
    "Type=Application",
    "Name=JW Launcher",
    `Exec="${exec}"`,
    "X-GNOME-Autostart-enabled=true",
    "",
  ].join("\n");
}

module.exports = {
  zoomJoinUrl,
  powerOffCommands,
  powerOff,
  autostartFile,
  autostartEntry,
};
