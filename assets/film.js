/* film.js — which copy of the film to play. Each player names two: the full one, and a light one for a phone or a slow
   line (data-lite). A phone takes the light one from the start; elsewhere the full one plays until it has been kept
   waiting for two seconds, then the light one goes on from the same place. */
(() => {
  document.querySelectorAll('video[data-lite]').forEach((v) => {
    const lite = v.dataset.lite, net = navigator.connection;
    const phone = matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
    const slow = !!net && (net.saveData || /2g|3g/.test(net.effectiveType || ''));
    let light = false, timer = 0, at = 0;
    const use = () => {
      light = true;
      window.clearTimeout(timer);
      if (v.dataset.src) v.dataset.src = lite;           // (a player that is given its film only when it is opened)
      if (v.hasAttribute('src')) v.setAttribute('src', lite);
    };
    if (phone || slow) { use(); return; }
    const change = () => {
      if (light || v.paused || v.ended || v.readyState > 2) return;
      const t = Math.max(at, v.currentTime), rate = v.playbackRate;
      use();
      v.addEventListener('loadedmetadata', () => { if (t > .3) v.currentTime = t; v.playbackRate = rate; }, { once: true });
      const p = v.play();
      if (p) p.catch(() => {});
    };
    const wait = () => { if (light) return; window.clearTimeout(timer); timer = window.setTimeout(change, 2000); };
    ['play', 'waiting', 'stalled', 'seeking'].forEach((n) => v.addEventListener(n, () => { if (!v.paused && v.readyState < 3) wait(); }));
    ['playing', 'canplay', 'pause', 'ended'].forEach((n) => v.addEventListener(n, () => window.clearTimeout(timer)));
    v.addEventListener('timeupdate', () => { if (!light) at = v.currentTime; });
  });
})();
