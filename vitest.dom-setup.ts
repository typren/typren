// jsdom 31.2 runs every animation frame off one shared timer. A test that
// fakes timers and then restores them drops that timer while jsdom still
// counts it as scheduled, so no frame ever runs again in the file (Base UI
// positions popups in a frame, so later selects never show their options).
// One timer per frame, from whichever setTimeout is current, firing on the
// next 60 Hz frame boundary as a browser would.
const FRAME_MS = 1000 / 60;
window.requestAnimationFrame = (callback) =>
  setTimeout(() => callback(performance.now()), FRAME_MS - (performance.now() % FRAME_MS)) as unknown as number;
window.cancelAnimationFrame = (handle) => clearTimeout(handle);
