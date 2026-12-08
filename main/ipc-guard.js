// Checks that an IPC message comes from the app's own window and page.
const path = require("node:path");
const { fileURLToPath } = require("node:url");

// Is this the file:// URL of our index.html? Compared as paths, not strings:
// Chromium normalises file URLs (e.g. upper-cases the Windows drive letter,
// percent-encodes differently), so a string match blocked every IPC call when
// the app was started from a path like c:\...
function isIndexUrl(url, indexPath, platform = process.platform) {
  const windows = platform === "win32";
  const paths = windows ? path.win32 : path.posix;
  try {
    const file = paths.normalize(
      fileURLToPath(String(url).split("#")[0], { windows }),
    );
    const index = paths.normalize(indexPath);
    return windows
      ? file.toLowerCase() === index.toLowerCase()
      : file === index;
  } catch {
    return false;
  }
}

// Is this frame the window's main frame (and not, say, an iframe)?
function isMainFrame(frame, mainFrame) {
  return (
    !!frame &&
    !!mainFrame &&
    frame.processId === mainFrame.processId &&
    frame.routingId === mainFrame.routingId
  );
}

module.exports = { isIndexUrl, isMainFrame };
