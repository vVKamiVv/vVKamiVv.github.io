/* Runs first in the editor's preview of the site (served on the preview host only): starts a new visitor when asked,
   types the commands the editor sends into the terminal, and reports errors back to the editor. */
(() => {
  const EDITOR = "%EDITOR_ORIGIN%";
  // a new visitor keeps only these (the GitHub cache spares the API's rate limit)
  const KEEP = ["vvkami-theme", "vvkami-view", "vvkami-speed", "vvkami-gh-live"];
  const query = new URLSearchParams(location.search);
  try {
    if (query.has("fresh")) Object.keys(localStorage).filter((k) => k.startsWith("vvkami-") && !KEEP.includes(k)).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem("vvkami-motion", "on"); // effects play only with motion on
  } catch (e) { /* storage blocked: the site copes */ }
  history.replaceState(history.state, "", location.pathname + location.hash);

  const log = (level, text) => parent.postMessage({ type: "log", level, text: String(text).slice(0, 400) }, EDITOR);
  addEventListener("error", (e) => {
    if (/^ResizeObserver loop/.test(e.message)) return; // the browser's harmless layout notice
    log("error", e.message + (e.filename && e.filename.endsWith("/app.js") ? ` (app.js line ${e.lineno})` : ""));
  });
  for (const k of ["warn", "error"]) {
    const f = console[k].bind(console);
    console[k] = (...a) => {
      log(k, a.map((x) => (x && x.message) || x).join(" "));
      f(...a);
    };
  }
  addEventListener("message", (e) => {
    if (e.source !== parent || e.origin !== EDITOR || !e.data || e.data.type !== "run") return;
    if (document.getElementById("sos-terminal").hidden) document.getElementById("sos-toggle").click();
    document.getElementById("sos-input").value = String(e.data.line);
    document.getElementById("sos-form").requestSubmit();
  });
})();
