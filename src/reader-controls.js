const defaultReader = {
  zoom: 1, imageWidth: 0, night: false, warmth: 30, autoNext: false, prefetch: true, scrollSpeed: 155,
};

function readerValues(values) {
  const number = (key, minimum, maximum) => typeof values?.[key] === 'number' &&
    Number.isFinite(values[key]) && values[key] >= minimum && values[key] <= maximum;
  const fields = {
    zoom: number('zoom', 0.5, 2), imageWidth: values?.imageWidth === 0 || number('imageWidth', 320, 2000),
    warmth: number('warmth', 0, 100), scrollSpeed: number('scrollSpeed', 40, 650),
    night: typeof values?.night === 'boolean', autoNext: typeof values?.autoNext === 'boolean',
    prefetch: typeof values?.prefetch === 'boolean',
  };
  return Object.fromEntries(Object.keys(fields).filter(key => fields[key]).map(key => [key, values[key]]));
}

function readerCSS(prefs) {
  const width = prefs.imageWidth ?
    'main img, article img, [data-reader] img, .reading-content img { max-width: ' +
      Math.round(prefs.imageWidth) + 'px !important; margin-inline: auto !important; display: block !important; }' : '';
  const tint = prefs.night && prefs.warmth ?
    'html::after { content: "" !important; display: block !important; position: fixed !important; inset: 0 !important; ' +
    'pointer-events: none !important; z-index: 2147483647 !important; mix-blend-mode: multiply !important; ' +
    'background: rgba(130, 110, 84, ' + (prefs.warmth * 0.008).toFixed(3) + ') !important; }' : '';
  return width + tint;
}

function editFocused() {
  const active = document.activeElement;
  return Boolean(active?.isContentEditable || active?.matches('input, textarea, select, [role="textbox"]'));
}

function scrollReader(speed) {
  globalThis.keTruyenScroll?.stop();
  if (!speed) return false;
  const root = document.scrollingElement;
  if (!root) return false;
  const events = ['wheel', 'keydown', 'pointerdown', 'touchstart'];
  let animation;
  let previous = performance.now();
  let remainder = 0;
  const stop = () => {
    cancelAnimationFrame(animation);
    for (const event of events) window.removeEventListener(event, stop, true);
    delete globalThis.keTruyenScroll;
  };
  const advance = now => {
    remainder += speed * Math.min(100, now - previous) / 1000;
    previous = now;
    const pixels = Math.floor(remainder);
    remainder -= pixels;
    if (pixels) window.scrollBy({ top: pixels, behavior: 'instant' });
    animation = requestAnimationFrame(advance);
  };
  for (const event of events) window.addEventListener(event, stop, { capture: true, passive: true });
  globalThis.keTruyenScroll = { stop };
  animation = requestAnimationFrame(advance);
  return true;
}

function shortcutFor(input) {
  if (input.type !== 'keyDown' || input.alt || input.meta || input.isAutoRepeat) return '';
  const key = input.key.toLowerCase();
  if (input.control) {
    return { l: 'paste-link', r: 'retry-read', '=': 'zoom-in', '+': 'zoom-in', '-': 'zoom-out', '0': 'zoom-reset' }[key] || '';
  }
  return { arrowleft: 'previous', arrowright: 'next', f11: 'fullscreen', escape: 'escape-reader', f5: 'retry-read', f1: 'reader-help' }[key] || '';
}

module.exports = { defaultReader, readerValues, readerCSS, editFocused, scrollReader, shortcutFor };
