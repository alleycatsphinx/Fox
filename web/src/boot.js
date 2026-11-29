import { selectFoxMode } from "./pocket-profile.js?v=20261022-pocket1";

const mode = selectFoxMode({
  search: window.location.search,
  userAgent: navigator.userAgent,
  coarsePointer: window.matchMedia("(pointer: coarse)").matches,
  viewportWidth: window.innerWidth,
});
if (mode === "pocket") {
  document.documentElement.classList.add("fox-pocket");
  document.querySelector("#fox-startup-title").textContent = "FOX POCKET";
  window.__foxStartup?.update("Preparing the small universe…", 8);
}
try {
  if (mode === "pocket") await import("./pocket.js?v=20261022-pocket1");
  else await import("./main.js?v=20261129-crystal1");
} catch (error) {
  console.error("FOX " + mode + " startup failed", error);
  window.__foxStartup?.fail();
  const panel = document.querySelector("#error");
  panel.style.display = "block";
  if (mode === "pocket") {
    panel.style.inset = "auto 12px 88px 12px";
    panel.style.maxHeight = "34vh";
    panel.style.padding = "12px";
    panel.style.border = "1px solid #777";
    panel.style.overflowWrap = "anywhere";
  }
  panel.textContent = "FOX startup failed: " + (error?.message ?? error);
  // The Pocket toolbar (including Full FOX) stays accessible.
}
