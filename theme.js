// Follows the system light/dark setting through Bootstrap's colour modes.
// Loaded in <head>, before the stylesheets, so the page never flashes the
// wrong colours.
(() => {
  const query = globalThis.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    document.documentElement.dataset.bsTheme = query.matches ? "dark" : "light";
  };
  apply();
  query.addEventListener("change", apply);
})();
