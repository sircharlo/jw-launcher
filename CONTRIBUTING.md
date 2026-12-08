# Contributing to JW Launcher

Thanks for helping. This page explains how to run the app from source, how the code is laid out, and how changes get merged and released.

For bugs and ideas, open an [issue](https://github.com/sircharlo/jw-launcher/issues) or start a [discussion](https://github.com/sircharlo/jw-launcher/discussions) first, so we can agree on the approach before you write the code.

## Set up

You need [Node.js](https://nodejs.org/) 22.8 or later, and Git.

```sh
git clone https://github.com/sircharlo/jw-launcher.git
cd jw-launcher
npm ci
npm start
```

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app from source |
| `npm test` | Runs the unit tests in `test/` with Node's built-in test runner |
| `npm run coverage` | Runs the unit tests and fails if they cover less than 90% of `utils/`, `main/` and `main.js` |
| `npm run test:e2e` | Runs the end-to-end tests in `e2e/`, which drive the real app (see [Tests](#tests)) |
| `npm run lint` | Runs ESLint on the whole repository |
| `npx electron-builder --dir` | Builds an unpacked app for your system in `dist/`, without an installer |

When you run from source, the app skips the update check, and **Start JW Launcher when the computer starts** has no effect on Linux.

Settings are kept in `prefs.json` in the app's data folder. Back it up before you test with your real settings. The folder is listed in the [user guide](https://sircharlo.github.io/jw-launcher/#export-and-import).

## Project layout

| Path | What it is |
| --- | --- |
| `main.js` | Electron main process: the window, IPC handlers, the settings file, updates, Zoom, QuickSupport and shutdown |
| `main/` | Main-process logic that doesn't need a window, so it can be tested: IPC sender checks, the settings file, system commands, JW Stream cookies |
| `preload.js` | The bridge that exposes `window.launcher` to the page |
| `index.html` | The whole interface: home screen, video screens, Settings and the overlays |
| `launcher.js` | The page's logic (jQuery) |
| `theme.js` | Follows the system's light or dark mode |
| `styles.css` | Styles on top of Bootstrap 5.3 |
| `utils/` | Logic with no DOM access, shared by the page and the tests: schedules, shortcuts, links, settings and JW Stream programs |
| `test/` | Unit tests for `utils/`, `main/` and `main.js` |
| `e2e/` | End-to-end tests with [Playwright](https://playwright.dev/docs/api/class-electron) |
| `docs/` | The user guide, published to GitHub Pages |
| `build/` | App icons |
| `screenshots/` | Screenshots used in the README and the user guide |

The page loads Bootstrap, jQuery, select2, axios and Font Awesome straight from `node_modules`. There is no bundler.

## Tests

**Unit tests** (`npm test`) run in Node, without Electron. `test/main/main-process.test.js` loads the real `main.js` against a fake Electron (`test/helpers/fake-electron.js`). That fake also replaces `child_process`, so no test can shut the computer down or start a program.

**End-to-end tests** (`npm run test:e2e`) start the real app with a fresh settings folder, then click and type the way a user would. Each test leaves nothing behind on your computer:

- **The network is faked.** JW Broadcasting answers come from `e2e/jw-cdn.js`, and the page's other requests are blocked.
- **Actions outside the app are recorded instead of run.** That covers opening Zoom or a file, and the file dialogs.
- **Shutdown and remote assistance are never clicked.**
- **The window stays out of your way.** It opens off-screen and never takes the focus, so you can keep working while the tests run. `e2e/offscreen-window.js` does this. To watch a test, set `E2E_SHOW_WINDOW=1`.

On Linux the tests need a display. In CI they run under `xvfb-run`.

## Conventions

### Security

The window runs with `contextIsolation` and `sandbox` turned on, and without Node.js. Keep it that way.

- **The page can't use Node or Electron.** Anything privileged goes through `window.launcher`, defined in `preload.js`.
- **To add a privileged action:**
  1. Add a handler in `main.js` with the `handle()` or `on()` helpers. They drop messages that don't come from the app's own window.
  2. Check the arguments in the main process.
  3. Expose a single method for it in `preload.js`. Never expose `ipcRenderer` itself.
- **The Content-Security-Policy** in `index.html` allows only local scripts and styles:
  - no inline `<script>`
  - no `style="…"` attributes or `<style>` blocks; put styles in `styles.css`, or set them from code with jQuery's `.css()`
  - no `eval`
- **Text from the network goes in as text.** Titles and descriptions from JW Broadcasting and JW Stream are untrusted. Insert them with `.text()` or `.attr()`, never by building HTML strings.

### Code

- Put logic that doesn't need the DOM in `utils/`, and add tests for it in `test/`. Each `utils/` file works both as a plain `<script>` in the page and with `require()` in tests.
- Likewise, put main-process logic that doesn't need a window in `main/`, with tests in `test/main/`.
- Don't leave promises floating: `await` them or add a `.catch()`.
- Tell the user when something fails, with `showNotice()` in `launcher.js`. Logging to the console isn't enough.
- Element ids in `index.html` are used by `launcher.js` and by saved settings, so don't rename them lightly.
- The page loads its libraries straight from `node_modules`, and the built app leaves out the parts it doesn't use (`build.files` in `package.json`). If the page starts loading another file from a library, check it isn't excluded there. `npm start` and the tests run from the source folder, so they won't notice; only the built app will.
- A library the page loads must be in `dependencies`. A package npm installs on its own (such as a peer dependency) isn't packaged.

## Pull requests

1. Branch from `main`.
2. Keep each pull request to one change, and say how you tested it.
3. Run `npm run lint`, `npm test` and `npm run test:e2e` before you push.
4. If the change affects users, add a line to the `Unreleased` section of [CHANGELOG.md](CHANGELOG.md).

Every pull request runs these checks:

- **lint**, and **test** (unit tests with the 90% coverage threshold)
- **e2e** on Windows, macOS and Linux
- **release** builds on Windows, macOS and Linux, without publishing
- **CodeQL**, **SonarCloud** and **Aikido** code analysis

SonarCloud fails a pull request that adds a bug, or too much duplicated code, in the lines it changes. CodeQL posts any alert it finds as a review comment.

[Mergify](https://mergify.com/) merges a pull request by itself (squash) once all of these are true:

- it is from the maintainer, or a Dependabot update within the same major version
- every check has passed
- every review comment is resolved
- no review requests changes

The rules are in [.mergify.yml](.mergify.yml).

## Releases

The version number has the form `YY.M.patch`, for example `26.1.1`.

1. In a pull request:
   - bump `version` in `package.json`
   - in `CHANGELOG.md`, rename `Unreleased` to the new version and add the release date
2. Once it is merged into `main`, the build workflow builds the app on all three systems and uploads it to a **draft** GitHub release for that version. A version that is already published is not touched.
3. Check the draft on the [releases page](https://github.com/sircharlo/jw-launcher/releases), copy the changelog entry into it, and publish it.

Installed apps on Windows and Linux update themselves from the latest published release. On macOS the app shows a download button.

## License

By contributing, you agree that your contributions are licensed under the [ISC license](LICENSE).
