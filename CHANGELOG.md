# Changelog

<!-- markdownlint-disable MD024 -->

## Unreleased

### Fixes

- **Startup**: The app no longer waits for jw.org while starting. When jw.org is slow or doesn't answer, the links, schedules and keyboard shortcuts are ready at once, and the JW Broadcasting button appears when its videos arrive.
- **JW Broadcasting**: When jw.org can't be reached, the app tries again every minute, instead of hiding the button until a setting is changed. An empty button no longer shows while the videos load.

## v26.12.0

Release date: 2026-12-08

### Features

- **Settings**: Added **Import settings**, next to Export settings.
- **Settings**: Added a label setting for the JW Broadcasting button. By default it now reads "JW Broadcasting—TV Online" instead of the full page title.
- **Settings**: JW Broadcasting can be hidden by clearing its language.
- **Settings**: Links and schedules can be reordered with up and down buttons as well as by dragging.
- **Settings**: Zoom meeting IDs are checked (9 to 12 digits) and shown as `123 456 7890`.
- **Settings**: Schedule times use the system's time picker.
- **Settings**: The first start opens Settings with a welcome message. A "Saved" confirmation shows after each change.
- **Interface**: Follows the system's light or dark mode, and switches when the system does.
- **Interface**: Every waiting screen says what it is doing. Downloading an update shows its progress.
- **Interface**: When something fails, a message at the bottom of the screen says what happened.
- **Interface**: Without an internet connection, a **Close JW Launcher** button appears after 10 seconds.
- **Interface**: **Esc** cancels a scheduled launch's countdown.
- **Interface**: Confirmation questions are clearer. Shutdown and Close have **No** selected by default.
- **Shutdown**: New installs ask before shutting down.
- **Linux**: "Start JW Launcher when the computer starts" now works.

### Fixes

- **Startup**: The app no longer gets stuck on a startup screen when jw.org can't be reached, an update fails to download, or the settings file is damaged.
- **Startup**: Fixed the app staying on the "No internet connection" screen when started from a path with a lowercase drive letter on Windows.
- **Scheduling**: Schedules keep pointing at the right link after links are reordered or deleted.
- **Scheduling**: When several schedules are due at once, only the nearest one opens. Cancelling stops the right one.
- **Scheduling**: Schedules around midnight now open.
- **Keyboard shortcuts**: Shortcuts now work on non-Latin keyboard layouts. Modifier keys, dead keys and input methods no longer trigger buttons.
- **JW Stream**: A brief network problem no longer marks a link as bad and opens Settings.
- **JW Stream**: Fixed a program being requested twice on each click.
- **JW Broadcasting**: Duplicate videos are removed. The tile has its colour back.
- **Zoom**: Passcodes containing a comma are saved correctly.
- **Zoom**: The passcode is optional, for meetings without one. An empty passcode is outlined in amber with a reminder, in case it was forgotten; if the meeting does have one, Zoom asks for it.
- **Shutdown**: Now works on macOS and Linux, and reports when the system refuses.
- **Settings**: The settings file is written safely, so a power cut can't erase it.
- **Remote assistance**: The QuickSupport download times out after 5 minutes. On Windows, it no longer fails while QuickSupport is already open.
- **Security**: Videos only play from secure (https) addresses. Titles from jw.org and JW Stream can no longer insert markup.

### Code improvements

- **Dependencies**: Updated Electron from 44 to 45, and refreshed the other dependencies.
- **Dependencies**: Removed `power-control`, `inputmask` and `bootstrap-dark-5`.
- **Dependencies**: Removed `@popperjs/core` (Bootstrap's bundle already includes it) and `path` (built into Node.js).
- **Package**: The installed app is 37 MB smaller. It no longer ships the parts of its libraries the page doesn't load, such as Font Awesome's SVGs and metadata, and source maps.
- **Tests**: Scheduling, keyboard shortcut and link logic moved into tested helpers.
- **CI**: Pull requests only merge automatically when every check has passed and every review comment is resolved.
- **Documentation**: Rewrote the README and the user guide. Added contributing guidelines and a license file.

## v26.1.1

Release date: 2026-10-05

### Breaking changes

- **macOS**: macOS 13 (Ventura) or later is now required. v26.1.0 is the last release that runs on macOS 12 (Monterey).

### Fixes

- **Linux**: Fixed the desktop entry category and description so the AppImage is listed correctly in application menus.
- **Security**: Isolated the app window from Node.js and Electron internals (context isolation, sandbox, Content-Security-Policy); privileged actions now go through a restricted, validated bridge.
- **Security**: Updated `http-cache-semantics` to address GHSA-ch52-4w7c-c8xp.

### Code improvements

- **Dependencies**: Updated Electron from 42 to 44.
- **Dependencies**: Removed `@electron/remote` and `graceful-fs`.
- **Dependencies**: Routine dependency updates.

## v26.1.0

Release date: 2026-01-07

### Fixes

- **Scheduling**: Fixed various issues that were preventing scheduled tasks from running correctly.

## v25.11.2

Release date: 2025-11-07

### Features

- **JW Stream**: Added support for displaying program descriptions.

### Fixes

- **UI**: Improved styling consistency across video tiles.

## v25.11.1

Release date: 2025-11-02

### Fixes

- **Dependencies**: Fixed missing dependency that prevented app from starting.

## v25.11.0

Release date: 2025-11-01

### Fixes

- **JW Stream links**: Corrected handling of JW Stream links.

### Code improvements

- **Refactoring**: Destructured module imports (e.g., `fs`, `remote.app`, `shell`) and replaced `os.platform()` with native `process.platform()` for cleaner, more efficient code.
- **Code style**: Standardized variable declarations (`const`/`let`) and removed trailing semicolons in select places for consistency.
- **Dependencies**: Removed unused packages `@popperjs/core` and `loudness` to reduce bundle size.
- **Dependencies**: Routine dependency updates.

## v25.10.0

Release date: 2025-10-14

### Features

- **Action confirmations**: Optional confirmation prompt before triggering action buttons.
- **Keyboard indicators**: Visual shortcut key badges on action buttons.
- **Close application action**: Added a Close button with optional shortcut.
- **Navigation**: Press Escape to return home.

### Fixes

- **Action settings UI**: Visual bugfixes in Action buttons settings.
- **TeamViewer QS**: Resolved QuickSupport download failure.
- **Shortcuts**: Fixed various shortcut key glitches.
- **Miscellaneous**: General fixes improving stability.
- **JW Stream links**: Corrected handling of JW Stream links.
- **Build**: Fixed build script issues.
- **Input masking**: Restored non-working Zoom meeting input mask.

### Chores and Docs

- **Docs**: Revamped documentation.
- **Lockfile**: Updated `package-lock.json`.
- **Dependencies**: Routine dependency updates.
