// Applied before first paint to avoid a theme flash.
try {
  const t = localStorage.getItem("litetube-theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch { /* storage unavailable */ }
