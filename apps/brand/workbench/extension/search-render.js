'use strict';
// Waterfall layout is scheduled with animation frames. Keep those frames moving
// only while this extension is executing a search in a hidden tab.
(() => {
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  const pending = new Map();
  let nextId = 0;

  window.requestAnimationFrame = callback => {
    const id = ++nextId;
    const frame = {callback, native: null};
    pending.set(id, frame);
    frame.native = request(time => {
      if (!pending.delete(id)) return;
      callback(time);
    });
    return id;
  };

  window.cancelAnimationFrame = id => {
    const frame = pending.get(id);
    if (!frame) return;
    pending.delete(id);
    cancel(frame.native);
  };

  setInterval(() => {
    if (!document.hidden || !document.documentElement?.hasAttribute('data-xhs-search-executing')) return;
    for (const [id, frame] of [...pending.entries()]) {
      if (!pending.delete(id)) continue;
      cancel(frame.native);
      try { frame.callback(performance.now()); }
      catch (error) { console.error('Background search layout failed', error); }
    }
  }, 200);
})();
