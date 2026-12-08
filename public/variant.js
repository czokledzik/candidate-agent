// Runs before the stylesheet applies, so there is no flash.
// UI language (see i18n.js): Polish pages stay hidden until app.js swaps in the Polish text, so English never flashes.
// The theme is light unless the visitor picked dark with the toggle (system dark mode is not followed).
(() => {
  let lang = null, theme = null;
  try {
    lang = new URLSearchParams(location.search).get("lang") || localStorage.getItem("candidate-agent-lang");
    theme = localStorage.getItem("candidate-agent-theme");
    localStorage.removeItem("candidate-agent-variant"); // a second design existed during development
  } catch { /* storage blocked */ }
  if (lang !== "en") document.documentElement.dataset.i18nPending = "";
  document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
})();
