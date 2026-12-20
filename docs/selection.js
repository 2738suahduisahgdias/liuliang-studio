(() => {
  const video = document.getElementById('feature');
  const choices = [...document.querySelectorAll('[data-shot]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  function select(index) {
    current = index;
    const item = choices[index];
    const title = item.lastChild.textContent;
    choices.forEach(b => b.setAttribute('aria-pressed', String(b === item)));
    document.getElementById('shotName').textContent = title;
    document.getElementById('shotBy').textContent = item.dataset.by;
    video.setAttribute('aria-label', item.dataset.shot + ' ' + title);
    video.removeAttribute('poster');
    video.src = 'catalog/pick' + item.dataset.shot + '.mp4';
    video.play().catch(() => {});
  }
  choices.forEach((b, i) => b.addEventListener('click', () => select(i)));
  video.addEventListener('ended', () => {
    if (!reduced.matches) select((current + 1) % choices.length);
  });
  let resume = !reduced.matches;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      if (resume) video.play().catch(() => {});
      resume = false;
    } else if (!video.paused) {
      resume = true;
      video.pause();
    }
  }, {threshold: 0.2}).observe(video);
})();
