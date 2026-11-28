let handedOff = false;
let scheduled = false;

/**
 * Cross-fade the static HTML boot splash away after React (or the intro
 * overlay) has painted. The splash lives outside #root so createRoot() cannot
 * remove it before the first React frame.
 */
export function handOffBootSplash(options: { immediate?: boolean } = {}): void {
  if (handedOff || scheduled) return;
  const splash = document.getElementById("boot-splash");
  if (!splash) {
    handedOff = true;
    return;
  }
  scheduled = true;
  const remove = () => {
    handedOff = true;
    splash.remove();
  };
  const start = () => {
    splash.classList.add("boot-splash--out");
    window.setTimeout(remove, options.immediate ? 200 : 380);
  };

  // Wait for the browser to paint the React/intro frame underneath before
  // beginning the fade. requestAnimationFrame is enough and avoids a layout
  // flash on the first frame.
  if (options.immediate) {
    window.requestAnimationFrame(start);
  } else {
    window.requestAnimationFrame(() => window.requestAnimationFrame(start));
  }
}
