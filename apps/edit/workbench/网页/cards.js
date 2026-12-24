/* Shared motion for silent in-card previews. User-initiated playback stays in native players. */
const cardMotion = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const ease = 'cubic-bezier(.19,.78,.22,1)';
  let active;
  function stop() {
    if (active) active.stop();
    active = null;
  }
  const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting && active?.target === entry.target) stop();
    }
  });
  // Never hold onto removed gallery tiles. Only one video can preview at a time.
  function attach(target, key, host = target) {
    const video = document.createElement('video');
    video.muted = video.defaultMuted = video.playsInline = true;
    video.preload = 'none';
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    host.querySelector('img').after(video);
    let timer;
    const disabled = () => reduce.matches || document.hidden || !target.isConnected ||
      document.querySelector('dialog[open]') || navigator.connection?.saveData;
    const state = { target, stop() {
      clearTimeout(timer);
      observer?.unobserve(target);
      video.pause();
      host.classList.remove('on');
    }};
    function start() {
      if (active === state || disabled()) return;
      stop();
      active = state;
      observer?.observe(target);
      timer = setTimeout(() => {
        if (disabled() || active !== state) return;
        if (!video.src) video.src = 'media/' + key + '.mp4';
        if (video.readyState) video.currentTime = 0;
        video.play().catch(() => {});
      }, 125);
    }
    function leave() { if (active === state) stop() }
    video.onplaying = () => {
      if (active !== state || disabled()) { video.pause(); return }
      host.classList.add('on');
    };
    video.ontimeupdate = () => {
      if (video.duration && active === state)
        host.style.setProperty('--played', String(video.currentTime / video.duration));
    };
    video.onended = () => { timer = setTimeout(leave, 200) };
    target.addEventListener('pointerenter', e => { if (fine.matches && e.pointerType === 'mouse') start() });
    target.addEventListener('pointerleave', leave);
    target.addEventListener('focusin', e => { if (e.target === host && host.matches(':focus-visible')) start() });
    target.addEventListener('focusout', leave);
  }
  function animate(el, frames, duration=280, delay=0) {
    if (reduce.matches || !el.animate) return;
    return el.animate(frames, {duration, easing:ease, delay, fill:'backwards'});
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop() });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.save')) stop() }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') stop() });
  document.addEventListener('toggle', e => { if (e.target.matches?.('dialog[open]')) stop() }, true);
  reduce.addEventListener('change', stop);
  fine.addEventListener('change', stop);
  return {attach, stop, reduce, fine, animate};
})();

/* A 6 fps contact sheet provides visual scrubbing without decoding the 20 s reel on hover. */
function wireStrip() {
  const strip = $('#stills'), track = strip.parentElement, bubble = document.createElement('div');
  bubble.className = 'skim';
  bubble.setAttribute('aria-hidden','true');
  bubble.innerHTML = '<div></div><span></span>';
  track.append(bubble);
  const image = bubble.firstElementChild, title = bubble.lastElementChild;
  let frame, shot = -1, raf;
  function hide() {
    cancelAnimationFrame(raf);
    shot = -1;
    bubble.classList.remove('visible');
    if (!pop.open) mark(0);
  }
  function show(btn, index, x) {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (pop.open) return;
      const box = btn.getBoundingClientRect(), bounds = track.getBoundingClientRect();
      const fraction = Math.max(0,Math.min(1, (x - box.left) / box.width || 0));
      frame = Math.min(points[index+1]-1, points[index] + Math.floor(fraction*(points[index+1]-points[index])));
      const pos = box.left - bounds.left + box.width * fraction;
      const px = Math.min(bounds.width-100, Math.max(100,pos));
      const cell = Math.min(119,Math.floor(frame / 4));
      if (shot !== index) title.textContent = shots[index];
      shot = index;
      mark(frame, pos);
      if (cardMotion.reduce.matches) return;
      image.style.backgroundPosition = (cell % 12 * 100 / 11) + '% ' + (Math.floor(cell / 12)*100/9) + '%';
      bubble.style.transform = 'translate3d(' + (px-100) + 'px,0,0)';
      bubble.classList.add('visible');
    });
  }
  $$('#stills button').forEach((b,i) => {
    b.onpointermove = e => { if(e.pointerType === 'mouse' && cardMotion.fine.matches) show(b,i,e.clientX) };
    b.onfocus = () => {if (b.matches(':focus-visible')) show(b,i)};
    b.onblur = hide;
    b.onclick = e => {
      const f = shot===i && e.detail && e.pointerType!=='touch' ? frame : points[i];
      hide();
      reel(i, f);
    };
  });
  strip.onpointerleave = hide;
  document.addEventListener('keydown', e => {if(e.key==='Escape' && shot>=0)hide()});
  $('#reel').onclick = () => reel();
}
