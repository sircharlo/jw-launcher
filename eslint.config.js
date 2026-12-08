const js = require("@eslint/js");
const globals = require("globals");

// The utils/ scripts are loaded before launcher.js as plain <script>s, so
// their functions are globals in the page. Read the list from their exports.
const readonly = (names) =>
  Object.fromEntries(names.map((name) => [name, "readonly"]));
const utilsGlobals = readonly(
  ["links", "prefs", "schedule", "shortcuts", "stream"].flatMap((name) =>
    Object.keys(require(`./utils/${name}`)),
  ),
);

module.exports = [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  {
    // Node: the main process, the preload bridge, tests and tooling
    files: [
      "main.js",
      "main/**/*.js",
      "preload.js",
      "test/**/*.js",
      "e2e/**/*.js",
      "*.config.js",
    ],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "commonjs",
      globals: globals.node,
    },
  },
  {
    // Shared by the page (as scripts) and the tests (with require())
    files: ["utils/**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "commonjs",
      globals: globals.browser,
    },
  },
  {
    // The page's own scripts
    files: ["launcher.js", "theme.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...utilsGlobals,
        $: "readonly",
        axios: "readonly",
        bootstrap: "readonly",
        launcher: "readonly",
      },
    },
  },
  {
    rules: {
      indent: ["error", 2, { SwitchCase: 1 }],
      quotes: ["error", "double", { avoidEscape: true }],
      semi: ["error", "always"],
    },
  },
];
