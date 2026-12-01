/* hero-draw.js — the film's cover picture draws itself inside the film card, then stays quietly alive.
   Plain globals, no dependencies:  HeroDraw.mount(el, { lang })  .play(el)  .finish(el)  .setLang(el, lang)  .seek(el, seconds)
   The drawn state is the markup itself (hero-draw.svg.html + hero-draw.css): this file only holds strokes back and lets them go. */
(function (g) {
'use strict';

/* ------------------------------------------------------------------ the timeline (seconds from the start of the drawing)
   A pen draws its strokes one after another (the order is in the markup: data-p="<pen><order>"), at one speed, eased over the whole run. */
var PENS = {            /* pen: [start, duration, blue tip] */
  /* the street: pale construction lines, growing out of the shop front's corner (its foot line, its corner, the panes, the far building, the bench) */
  sb: [0.00, 0.46], sa: [0.02, 0.36], sc: [0.10, 0.28], sd: [0.10, 0.44], sg: [0.22, 0.36], se: [0.32, 0.26], sf: [0.32, 0.26], si: [0.36, 0.42], sh: [0.50, 0.24],
  /* the walker: six pens at once (head, torso, near arm, far arm, near leg, far leg) */
  ha: [0.42, 0.60, 1], hb: [0.48, 0.62, 1], hd: [0.62, 0.46, 1], hc: [0.72, 0.50, 1], he: [0.78, 0.56, 1], hf: [0.86, 0.54, 1],
  /* the phone in his hand, then the thread up to the cloud */
  ph: [1.30, 0.28, 1], th: [1.60, 0.42, 1],
  /* the cloud: two pens leave from where the thread arrives and meet at the right end; meanwhile the cloudlet and the far mass (cloud.js TL) */
  ca: [2.00, 0.60, 1], cb: [2.00, 0.26, 1], cc: [2.18, 0.28, 1], cf: [2.26, 0.30, 1],
  cd: [2.50, 0.16], cg: [2.60, 0.14], ct: [2.60, 0.14], cu: [2.65, 0.14], cv: [2.70, 0.14]
};
var FILLS = {           /* fill group: [start, duration, mode]   mode 1 = the colour flows in from the paper's own tone */
  pane0: [0.48, 0.40], pane1: [0.54, 0.40], bench: [0.74, 0.30],
  skin: [1.34, 0.22, 1], blue: [1.36, 0.30, 1], grey: [1.44, 0.30, 1], hair: [1.40, 0.26, 1], shoe: [1.48, 0.26, 1], shadow: [1.44, 0.40],
  phone: [1.56, 0.20, 1],
  let: [2.44, 0.22], far: [2.54, 0.24], cloud: [2.56, 0.24]
};
var CLOSE = 0.07;        /* a walker's fill first closes over what is behind it (paper on paper), then takes its colour */
var NAMES = [2.70, 0.085, 0.22, 0.10, 0.16];   /* first name, step between names, a name's fade, its dots' delay, the dots' fade */
var SLOGAN = [3.00, 0.42], PLAY = [3.14, 0.40], END = 3.56;
var PAPER = [245, 245, 246];
var TIP_R = 4.4;         /* the blue dot at a pen's tip (user units: 1.2 px on a 450 px card) */
var LABEL = { zh: '播放 Agent Team 介绍短片', en: 'Play the Agent Team film' };
/* en names: each row is centred where the film's row is (user units); zh names stand where the film sets them */
var FAR_W = 420, FAR_S = 1.7;   /* card narrower than FAR_W px: dots alone, FAR_S times larger */
var ROWS = [[0, 1], [2, 3, 4]], ROW_C = [738.3, 730.2], ROW_GAP = 30, ROW_MAX = [330, 420], DOT_GAP = 11.4, DOT_W = 19.5;

var NS = 'http://www.w3.org/2000/svg', all = [], seq = 0, bound = false;
var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
var sm = function (u) { u = clamp(u); return u * u * (3 - 2 * u); };
var pen = function (u) { u = clamp(u); return 0.3 * u + 0.7 * u * u * (3 - 2 * u); };     /* a pen: starts and stops, never a uniform wipe */
var out = function (u) { u = clamp(u); return 1 - (1 - u) * (1 - u) * (1 - u); };
var reduced = function (st) { return st.reduced === undefined ? !!(g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches) : st.reduced; };

function ids(root, n) {                       /* two cards on one page: every id of this copy gets its own suffix */
  var map = {}, i, j, els = root.querySelectorAll('[id]');
  for (i = 0; i < els.length; i++) { map[els[i].id] = els[i].id + '-' + n; els[i].id = map[els[i].id]; }
  els = root.querySelectorAll('[clip-path],[fill^="url("],[href]');
  for (i = 0; i < els.length; i++) for (j = 0; j < els[i].attributes.length; j++) {
    var a = els[i].attributes[j], v = a.value.replace(/#([\w-]+)/g, function (m, id) { return map[id] ? '#' + map[id] : m; });
    if (v !== a.value) a.value = v;
  }
}

/* ------------------------------------------------------------------ measuring (once, when the card has a layout) */
function prepare(st) {
  if (st.ready) return true;
  var svg = st.svg, nodes = svg.querySelectorAll('[data-p]'), pens = {}, i, j, k, seen = 0;
  try {
    for (i = 0; i < nodes.length; i++) {
      var n = nodes[i], m = /^([a-z]+)(\d*)$/.exec(n.getAttribute('data-p')), kids = n.tagName === 'g' ? n.children : [n];
      var p = pens[m[1]] || (pens[m[1]] = { id: m[1], items: [] });
      for (j = 0; j < kids.length; j++) {
        var el = kids[j], L = el.getTotalLength(), v = el.getAttribute('data-v'), runs = [], len = 0;
        if (!(L > 0)) continue;
        seen++;
        if (v) { v = v.split(' '); for (k = 0; k + 1 < v.length; k += 2) if (+v[k + 1] > +v[k]) runs.push([v[k] / 1e4 * L, v[k + 1] / 1e4 * L]); } else runs.push([0, L]);
        if (n.getAttribute('data-r')) { runs.reverse(); for (k = 0; k < runs.length; k++) runs[k].reverse(); }
        for (k = 0; k < runs.length; k++) len += Math.abs(runs[k][1] - runs[k][0]);
        p.items.push({ el: el, L: L, runs: runs, len: len, o: (+m[2] || 0) * 1000 + j, q: -1 });
      }
    }
  } catch (e) { return false; }
  if (!seen) return false;                    /* no layout yet (the card is not displayed): try again when it is */
  st.pens = [];
  for (var id in pens) {
    var P = pens[id], T = PENS[id]; if (!T) continue;
    P.items.sort(function (a, b) { return a.o - b.o; });
    var at = 0, prev = null;
    for (i = 0; i < P.items.length; i++) {
      var it = P.items[i];
      if (prev && it.runs.length && prev.runs.length) {     /* the pen is lifted and set down again: that takes a moment */
        var a0 = prev.el.getPointAtLength(prev.runs[prev.runs.length - 1][1]), b0 = it.el.getPointAtLength(it.runs[0][0]), d = Math.hypot(a0.x - b0.x, a0.y - b0.y);
        if (d > 2) at += Math.min(26, 6 + d * 0.3);
      }
      it.a = at; at += it.len; if (it.len > 0) prev = it;
    }
    P.total = at; P.t0 = T[0]; P.dur = T[1]; P.state = -1;
    if (T[2]) { P.tip = document.createElementNS(NS, 'circle'); P.tip.setAttribute('r', TIP_R); P.tip.style.display = 'none'; st.tips.appendChild(P.tip); }
    st.pens.push(P);
  }
  st.fills = [];
  nodes = svg.querySelectorAll('[data-f]');
  for (i = 0; i < nodes.length; i++) {
    var f = nodes[i], F = FILLS[f.getAttribute('data-f')]; if (!F) continue;
    var o = { el: f, t0: F[0], dur: F[1], flow: !!F[2], both: f.classList.contains('b'), q: -1 };
    if (o.flow) { var c = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(f).fill); o.c = c ? [+c[1], +c[2], +c[3]] : [0, 0, 0]; }
    st.fills.push(o);
  }
  st.ready = true;
  return true;
}

/* how much of a stroke shows after the pen has drawn `q` of its visible length; returns the tip's place along the path */
function stroke(it, q) {
  var s = it.el.style;
  if (q === it.q) return it.tipAt;
  it.q = q;
  if (q <= 0 || !it.runs.length) { s.visibility = 'hidden'; return (it.tipAt = -1); }
  var segs = [], left = q, i, tip = -1;
  for (i = 0; i < it.runs.length && left > 0; i++) {
    var a = it.runs[i][0], b = it.runs[i][1], d = Math.min(left, Math.abs(b - a)), e = a + (b > a ? d : -d);
    segs.push(a < e ? [a, e] : [e, a]); left -= d; tip = e;
  }
  segs.sort(function (x, y) { return x[0] - y[0]; });
  var arr = [];
  for (i = 0; i < segs.length; i++) arr.push((segs[i][1] - segs[i][0]).toFixed(2), i + 1 < segs.length ? (segs[i + 1][0] - segs[i][1]).toFixed(2) : (it.L + 10).toFixed(0));
  s.visibility = ''; s.strokeDasharray = arr.join(' '); s.strokeDashoffset = (-segs[0][0]).toFixed(2);
  return (it.tipAt = tip);
}

/* ------------------------------------------------------------------ one moment of the drawing: everything is a function of t */
function render(st, t) {
  var i, j, P, it;
  for (i = 0; i < st.pens.length; i++) {
    P = st.pens[i];
    var u = (t - P.t0) / P.dur, state = u <= 0 ? 0 : u >= 1 ? 2 : 1;
    if (state === P.state && state !== 1) continue;
    P.state = state;
    var at = pen(u) * P.total, tipEl = null, tipAt = -1;
    for (j = 0; j < P.items.length; j++) {
      it = P.items[j];
      var q = Math.max(0, Math.min(it.len, at - it.a)), ta = stroke(it, q);
      if (q > 0 && q < it.len) { tipEl = it; tipAt = ta; }
    }
    if (P.tip) {
      if (state === 1 && tipEl && tipAt >= 0) { var pt = tipEl.el.getPointAtLength(tipAt); P.tip.setAttribute('cx', pt.x.toFixed(1)); P.tip.setAttribute('cy', pt.y.toFixed(1)); P.tip.style.display = ''; }
      else P.tip.style.display = 'none';
    }
  }
  for (i = 0; i < st.fills.length; i++) {
    var f = st.fills[i], k, s = f.el.style;
    if (f.flow) {
      var kc = clamp((t - f.t0) / CLOSE), kk = sm((t - f.t0 - CLOSE) / f.dur), key = kc + kk;
      if (key === f.q) continue; f.q = key;
      s[f.both ? 'fillOpacity' : 'opacity'] = kc.toFixed(3);
      s.fill = 'rgb(' + Math.round(PAPER[0] + (f.c[0] - PAPER[0]) * kk) + ',' + Math.round(PAPER[1] + (f.c[1] - PAPER[1]) * kk) + ',' + Math.round(PAPER[2] + (f.c[2] - PAPER[2]) * kk) + ')';
    } else {
      k = sm((t - f.t0) / f.dur); if (k === f.q) continue; f.q = k;
      s[f.both ? 'fillOpacity' : 'opacity'] = k.toFixed(3);
    }
  }
  for (i = 0; i < st.names.length; i++) {
    var nm = st.names[i], idx = i % 5, t0 = NAMES[0] + idx * NAMES[1], a = out((t - t0) / NAMES[2]), b = sm((t - t0 - NAMES[3]) / NAMES[4]);
    nm.text.style.opacity = a.toFixed(3); nm.text.style.transform = 'translateY(' + ((1 - a) * 5).toFixed(2) + 'px)';
    nm.dots.style.opacity = b.toFixed(3);
  }
  var ks = out((t - SLOGAN[0]) / SLOGAN[1]);
  for (i = 0; i < st.slog.length; i++) { st.slog[i].style.opacity = ks.toFixed(3); st.slog[i].style.transform = 'translateY(' + ((1 - ks) * 9).toFixed(2) + 'px)'; }
  if (st.playEl) st.playEl.style.opacity = sm((t - PLAY[0]) / PLAY[1]).toFixed(3);
}

function clear(st) {                           /* back to the markup's own, drawn state */
  var i, j, s;
  if (st.pens) for (i = 0; i < st.pens.length; i++) {
    st.pens[i].state = -1; if (st.pens[i].tip) st.pens[i].tip.style.display = 'none';
    for (j = 0; j < st.pens[i].items.length; j++) { s = st.pens[i].items[j]; s.q = -1; s = s.el.style; s.visibility = s.strokeDasharray = s.strokeDashoffset = ''; }
  }
  if (st.fills) for (i = 0; i < st.fills.length; i++) { st.fills[i].q = -1; s = st.fills[i].el.style; s.opacity = s.fillOpacity = s.fill = ''; }
  for (i = 0; i < st.names.length; i++) { s = st.names[i]; s.text.style.opacity = s.text.style.transform = s.dots.style.opacity = ''; }
  for (i = 0; i < st.slog.length; i++) st.slog[i].style.opacity = st.slog[i].style.transform = '';
  if (st.playEl) st.playEl.style.opacity = '';
}

function setState(st, name) {                  /* blank | run | idle */
  st.state = name;
  var c = st.el.classList;
  c.toggle('hd-live', name !== 'blank'); c.toggle('hd-idle', name === 'idle'); c.toggle('hd-blank', name === 'blank');
}

function tick(st) {
  st.raf = 0;
  if (st.state !== 'run') return;
  if (st.paused) return;                       /* resumed from sync() */
  var now = g.performance.now();
  st.t += Math.min(0.1, (now - st.last) / 1000); st.last = now;
  if (st.t >= END) { finish(st.el); return; }
  render(st, st.t);
  st.raf = g.requestAnimationFrame(function () { tick(st); });
}

function sync(st) {                            /* nothing runs while the card cannot be seen */
  var paused = !st.visible || document.hidden;
  st.paused = paused;
  st.el.classList.toggle('hd-paused', paused);
  if (!paused) {
    if (st.want && st.near) { st.want = false; play(st.el); }
    else if (st.state === 'run' && !st.raf) { st.last = g.performance.now(); st.raf = g.requestAnimationFrame(function () { tick(st); }); }
  }
}

/* ------------------------------------------------------------------ the names: the dots stand after each name, whatever font the page has */
function layout(st) {
  var grp = st.svg.querySelector('.nm.hd-' + st.lang); if (!grp) return;
  var texts = grp.querySelectorAll('text'), dots = grp.querySelectorAll('.dt'), w = [], i, r, ok = true;
  try { for (i = 0; i < texts.length; i++) { w[i] = texts[i].getComputedTextLength(); if (!(w[i] > 0)) ok = false; } } catch (e) { ok = false; }
  if (!ok) return;
  var cw = st.el.clientWidth, far = cw > 0 && cw < FAR_W;
  st.far = far; st.el.classList.toggle('hd-far', far);
  var place = function (i, x) { texts[i].setAttribute('x', x.toFixed(1)); var y = dots[i].transform.baseVal.getItem(0).matrix.f.toFixed(1);
    dots[i].setAttribute('transform', far ? 'translate(' + (x + (w[i] + DOT_GAP + DOT_W) / 2).toFixed(1) + ' ' + y + ') scale(' + FAR_S + ') translate(-8.4 0)' : 'translate(' + (x + w[i] + DOT_GAP).toFixed(1) + ' ' + y + ')'); };
  if (st.lang === 'zh') { for (i = 0; i < texts.length; i++) place(i, +texts[i].getAttribute('x')); return; }
  for (r = 0; r < ROWS.length; r++) {
    var row = ROWS[r], total = (row.length - 1) * ROW_GAP, x;
    for (i = 0; i < row.length; i++) total += w[row[i]] + DOT_GAP + DOT_W;
    if (total > ROW_MAX[r] && !st.shrunk) {     /* a wide font: set the names a little smaller, once */
      st.shrunk = true; grp.setAttribute('font-size', (parseFloat(grp.getAttribute('font-size')) * ROW_MAX[r] / total).toFixed(1)); return layout(st);
    }
    x = ROW_C[r] - total / 2;
    for (i = 0; i < row.length; i++) { place(row[i], x); x += w[row[i]] + DOT_GAP + DOT_W + ROW_GAP; }
  }
}

/* ------------------------------------------------------------------ the API */
function get(el) { return el && el.__hd; }

function mount(el, opt) {
  opt = opt || {};
  var st = get(el);
  if (st) { if (opt.lang) setLang(el, opt.lang); return st.api; }
  if (!el.querySelector('.hd-svg')) {          /* the markup is either already inside the button or in <template id="hero-draw-tpl"> */
    var tpl = document.getElementById(opt.template || 'hero-draw-tpl');
    if (!tpl) throw new Error('HeroDraw: no .hd-svg inside the element and no <template id="hero-draw-tpl">');
    el.appendChild(tpl.content.cloneNode(true));
  }
  st = el.__hd = { el: el, svg: el.querySelector('.hd-svg'), playEl: el.querySelector('.hd-play'), t: 0, raf: 0, visible: true, near: true, want: false,
    reduced: opt.reduced, label: opt.label, names: [], slog: [] };
  el.classList.add('hd');
  ids(st.svg, ++seq);
  st.tips = st.svg.querySelector('.tips');
  var grp = st.svg.querySelectorAll('.nm'), i, j;
  for (i = 0; i < grp.length; i++) { var tx = grp[i].querySelectorAll('text'), dt = grp[i].querySelectorAll('.dt'); for (j = 0; j < tx.length; j++) st.names.push({ text: tx[j], dots: dt[j] }); }
  st.slog = [].slice.call(st.svg.querySelectorAll('.sl'));
  setLang(el, opt.lang || (/^zh/i.test(document.documentElement.getAttribute('data-lang') || document.documentElement.lang || '') ? 'zh' : 'en'));
  all.push(st);
  if (!bound) { bound = true; document.addEventListener('visibilitychange', function () { all.forEach(sync); }); }
  if (g.IntersectionObserver) {
    st.near = false; st.visible = false;
    st.io = new IntersectionObserver(function (es) { var e = es[es.length - 1]; st.visible = e.isIntersecting; st.near = e.intersectionRatio >= 0.3; sync(st); }, { threshold: [0, 0.3] });
    st.io.observe(el);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(st); });
  if (g.ResizeObserver) { st.ro = new ResizeObserver(function () { var cw = el.clientWidth; if (cw > 0 && (cw < FAR_W) !== !!st.far) layout(st); }); st.ro.observe(el); }
  el.classList.add('hd-on');
  if (reduced(st)) finish(el);                             /* reduced motion: the drawn picture, at once */
  else { setState(st, 'blank'); if (opt.autoplay !== false) { st.want = true; sync(st); } }
  /* autoplay (default): the drawing starts when 30 % of the card is on screen. autoplay: false = the paper stays empty until the host calls play() or finish() */
  st.api = { play: function () { play(el); }, finish: function () { finish(el); }, setLang: function (l) { setLang(el, l); } };
  return st.api;
}

function play(el) {
  var st = get(el); if (!st) return;
  st.want = false;
  if (st.raf) { g.cancelAnimationFrame(st.raf); st.raf = 0; }
  if (reduced(st) || !prepare(st)) { if (!st.ready && !reduced(st)) st.want = true; finishNow(st); return; }
  layout(st);
  clear(st); st.t = 0; setState(st, 'run'); render(st, 0);
  st.last = g.performance.now();
  if (!st.paused) st.raf = g.requestAnimationFrame(function () { tick(st); });
}

function finishNow(st) {
  if (st.raf) { g.cancelAnimationFrame(st.raf); st.raf = 0; }
  clear(st); layout(st); setState(st, 'idle');
}
function finish(el) { var st = get(el); if (st) { st.want = false; finishNow(st); } }

function seek(el, t) {                         /* a still of the drawing at t seconds (checks and screenshots) */
  var st = get(el); if (!st) return;
  st.want = false;
  if (st.raf) { g.cancelAnimationFrame(st.raf); st.raf = 0; }
  if (t >= END || !prepare(st)) { finishNow(st); return; }
  layout(st); clear(st); st.t = t; setState(st, 'run'); st.state = 'seek'; render(st, t);
}

function setLang(el, lang) {
  var st = get(el); if (!st) return;
  st.lang = lang === 'zh' ? 'zh' : 'en';
  el.setAttribute('data-lang', st.lang);
  var lb = st.label; el.setAttribute('aria-label', typeof lb === 'string' ? lb : (lb && lb[st.lang]) || LABEL[st.lang]);
  layout(st);
}

function setReduced(el, on) { var st = get(el); if (!st) return; st.reduced = on; el.classList.toggle('hd-still', !!on); if (on) finish(el); }

g.HeroDraw = { mount: mount, play: play, finish: finish, seek: seek, setLang: setLang, setReduced: setReduced, END: END, PENS: PENS, FILLS: FILLS };
})(window);
;
(() => {
  /* ---------- ?debug: an on-screen log of what moves the page (for chasing a jump seen only on a phone) ---------- */
  if (/[?&]debug\b/.test(window.location.search)) {
    const t0 = window.performance.now();
    const lines = [];
    const box = document.createElement('pre');
    box.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:9999;max-height:46vh;overflow:auto;margin:0;padding:8px;' +
      'font:10px/1.35 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.78);border-radius:10px;white-space:pre-wrap;pointer-events:auto';
    const scene = () => document.documentElement.dataset.scene || '';
    const cls = () => document.documentElement.className.replace(/\bjs\b|\bpinned\b/g, '').trim().replace(/\s+/g, ',');
    const log = (what) => {
      lines.push(`${String(Math.round(window.performance.now() - t0)).padStart(5)} y${Math.round(window.scrollY)} ${window.innerWidth}x${window.innerHeight} ${scene()} [${cls()}] ${what}`);
      if (lines.length > 80) lines.shift();
      box.textContent = lines.join('\n');
      box.scrollTop = box.scrollHeight;
    };
    const where = () => { const st = (new Error().stack || '').split('\n').slice(2, 4).map((l) => l.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+/, '')).join(' < '); return st; };
    const origScrollTo = window.scrollTo.bind(window);
    window.scrollTo = function (...a) { log('scrollTo(' + JSON.stringify(a[0] && a[0].top !== undefined ? a[0].top : a[1]) + ') ' + where()); return origScrollTo(...a); };
    const origSIV = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...a) { log('scrollIntoView ' + (this.id || this.className) + ' ' + where()); return origSIV.apply(this, a); };
    const origFocus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...a) { log('focus ' + (this.id || this.tagName) + ' ' + JSON.stringify(a[0] || {})); return origFocus.apply(this, a); };
    let lastY = -1;
    window.addEventListener('scroll', () => { const y = Math.round(window.scrollY); if (Math.abs(y - lastY) >= 20 || y === 0) { log('scroll'); lastY = y; } }, { passive: true, capture: true });
    ['resize', 'orientationchange', 'popstate', 'hashchange', 'pageshow', 'load', 'touchstart', 'touchend', 'focusin'].forEach((t) =>
      window.addEventListener(t, (e) => log(t + (t === 'pageshow' ? ' persisted=' + e.persisted : '') + (t === 'focusin' ? ' ' + (e.target.id || e.target.tagName) : '')), { passive: true, capture: true }));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => log('vv ' + Math.round(window.visualViewport.height)));
    new MutationObserver(() => log('class')).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-scene'] });
    const nav = window.performance.getEntriesByType && window.performance.getEntriesByType('navigation')[0];
    log('start nav=' + (nav && nav.type) + ' ua=' + navigator.userAgent.replace(/.*\) /, '').slice(0, 60) + ' hash=' + window.location.hash);
    document.addEventListener('DOMContentLoaded', () => document.body.appendChild(box));
    if (document.body) document.body.appendChild(box);
  }
  const root = document.documentElement;
  const nav = document.getElementById('nav');
  const menu = nav.querySelector('.menu');
  const links = document.getElementById('links');
  const navLinks = Array.from(links.querySelectorAll('a'));
  const langButtons = Array.from(nav.querySelectorAll('.lang button'));
  const scenes = Array.from(document.querySelectorAll('.scene'));
  const chapter = document.querySelector('.chapter');
  const chapterT = chapter.querySelector('.chapter-t');
  const drawing = document.querySelector('.backdrop .diagram');
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const shortQuery = window.matchMedia('(max-height: 760px)');
  const EASE = 'cubic-bezier(.16, 1, .3, 1)';
  const GROUP = { w1: 'g-nac', w2: 'g-sbx', w3: 'g-fw', w4: 'g-team' };
  // viewBox crops of the drawing for narrow screens:
  // [viewBox, smallest label size on screen in px, largest label size in drawing units so labels fit their boxes]
  const CROPS = {
    hero: ['122 54 732 714', 12, 18],   // the whole drawing, every block shut (the road runs in and out at the sides)
    w1: ['-8 40 668 417.5', 12, 17],   // (with the sandboxes faded beside it, as the other chapters show their neighbours)
    w2: ['356 54 440 352', 12, 18],      // (each crop holds its block's whole frame and its name)
    w3: ['560 8 400 398', 12, 19],
    w4: ['116 452 744 322.5', 12, 18],   // the whole team panel: entries, pool, control plane, VMs, credentials, compute
  };
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  let reduced = rmQuery.matches;
  let pinned = root.classList.contains('pinned');
  let paged = false;                    // touch screens that flow: one swipe, one scene (see 'One swipe, one page')
  let active = null;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  const store = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };
  const canAnimate = () => !reduced && typeof Element.prototype.animate === 'function';
  const lang = () => (root.getAttribute('data-lang') === 'zh' ? 'zh' : 'en');

  // seek every loop animation under an svg that belongs to a part of it (sel), in one call (asking each element for
  // its own animations costs about 50 ms for the Agent Team alone: a visible stall on arriving at a chapter)
  function seekLoop(svg, sel, t) {
    svg.getAnimations({ subtree: true }).forEach((a) => {
      const el = a.effect && a.effect.target;
      if (el && el.classList && el.classList.contains('fx') && el.closest(sel)) a.currentTime = typeof t === 'function' ? t(a) : t;
    });
  }

  /* ---------- Narrow screens: the hero and each chapter carry their own crop of the drawing ---------- */
  const minis = [];
  if (drawing) {
    scenes.forEach((s) => {
      const crop = CROPS[s.dataset.scene];
      if (!crop) return;
      const box = document.createElement('div');
      box.className = s.dataset.scene === 'hero' ? 'mini hero-mini' : 'mini r';
      box.dataset.hl = s.dataset.scene;
      box.setAttribute('aria-hidden', 'true');
      const svg = drawing.cloneNode(true);
      svg.setAttribute('viewBox', crop[0]);
      // a crop keeps only its own loop (the others lie outside its view, and each would cost a few hundred animations)
      const hl = s.dataset.scene;
      svg.querySelectorAll('.cl').forEach((g) => { if (!g.classList.contains('cl-' + hl)) g.remove(); });
      if (hl !== 'w4') svg.querySelectorAll('.g-team .fx').forEach((n) => n.remove());
      box.appendChild(svg);
      if (hl === 'hero') {
        // the first screen on narrow screens: the same drawing as wide screens show there, still, under the text.
        // Its frames are too narrow at that size for the full names: each goes by its own word
        svg.querySelectorAll('.cl').forEach((g) => g.remove());
        svg.querySelectorAll('.pname').forEach((t) => { t.textContent = t.textContent.replace(/^North /, ''); });
        const film = s.querySelector('.film');
        if (film) film.insertBefore(box, film.firstChild);
        minis.push({ box, svg, width: parseFloat(crop[0].split(' ')[2]), height: parseFloat(crop[0].split(' ')[3]), px: crop[1], cap: crop[2], hero: true });
        return;
      }
      const col = s.querySelector('.col');
      // chapters: the drawing sits between the subtitle and the points, so the scene starts at its heading
      const list = col.querySelector('ul');
      if (list) col.insertBefore(box, list);
      else col.insertBefore(box, col.firstChild);
      minis.push({ box, svg, width: parseFloat(crop[0].split(' ')[2]), height: parseFloat(crop[0].split(' ')[3]), px: crop[1], cap: crop[2] });
    });
  }
  // the paged layout (phones) shows the work chapters' drawing as one drawing that runs through them, as the wide
  // backdrop does: a camera over the whole drawing that pans and zooms from one chapter's part to the next while
  // the text changes (see 'Paged layout: one drawing through the work chapters')
  let pcam = null;
  if (drawing) {
    const box = document.createElement('div');
    box.className = 'mini pcam';
    box.setAttribute('aria-hidden', 'true');
    box.appendChild(drawing.cloneNode(true));
    document.body.appendChild(box);
    pcam = { box, svg: box.firstChild, vb: null, hl: null, raf: 0, shown: false };
  }
  // the chapter-04 crop runs its loop while most of it is on screen (not while its chapter is current: on phones the
  // chapter changes when its top passes 30% of the screen, so the crop can be in view under another chapter). Each
  // time it comes into view the story opens at its start, as chapter 04 does on wider screens (restartStory).
  const teamMini = minis.find((m) => m.box.dataset.hl === 'w4');
  const FX_ENTRY_MS = drawing ? parseFloat(drawing.getAttribute('data-fx-entry') || '0') * 1000 : 0;
  // a crop runs its loop, from its start, while it is on screen (while it does not run, its moving parts fade out
  // rather than stand frozen mid-message: site.css)
  function runMini(m, on) {
    if (on === m.box.classList.contains('run')) return;
    m.box.classList.toggle('run', on);
    if (on) {
      if (m.box.dataset.hl === 'w4') seekLoop(m.svg, '.g-team', FX_ENTRY_MS);
      else seekLoop(m.svg, '.cl-' + m.box.dataset.hl, 0);
    }
    wakeShakes();
  }
  // (the paged layout runs the crop of the current scene instead: its scenes all lie on the screen, one on top)
  function runMinisOf(scene) {
    minis.forEach((m) => runMini(m, m.box.closest('.scene') === scene && !(paged && pcam && /^w[1-4]$/.test(m.box.dataset.hl))));
  }
  if (teamMini) {
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => es.forEach((e) => {
        if (paged) return;
        runMini(teamMini, e.isIntersecting && e.intersectionRatio >= 0.599);
      }), { threshold: 0.6 })
        .observe(teamMini.box);
    } else teamMini.box.classList.add('run');
  }
  // chapters 01-03 and the hero: each crop runs its own loop the same way, from the loop's start
  minis.filter((m) => /^w[123]$/.test(m.box.dataset.hl)).forEach((m) => {
    if (!('IntersectionObserver' in window)) { m.box.classList.add('run'); return; }
    new IntersectionObserver((es) => es.forEach((e) => {
      if (paged) return;
      runMini(m, e.isIntersecting && e.intersectionRatio >= 0.599);
    }), { threshold: 0.6 }).observe(m.box);
  });
  function sizeMiniLabels() {
    minis.forEach((m) => {
      const r = m.svg.getBoundingClientRect();
      if (!r.width) return;
      const scale = Math.min(r.width / m.width, r.height / m.height);   // (a crop set shorter than its shape: by its height)
      m.svg.style.setProperty('--lbl', Math.min(m.cap, Math.max(13, m.px / scale)).toFixed(1) + 'px');
      // (the first screen's names: about 12 px, as far as the narrowest frame holds its word)
      if (m.hero) m.svg.style.setProperty('--pname', Math.min(30, 12 / scale).toFixed(1) + 'px');
    });
  }

  // the wide drawing's labels: up to 16.5 px on screen for a box's name in its chapter (the hero shows the whole drawing
  // a little smaller, and its labels with it: as large as their boxes allow), in drawing units and per
  // panel (chapters 01-03 see the runtime environment at 1.3x, chapter 04 the team panel at 1.175x, 1x below 1280 px:
  // site.css), up to the size the phone crops showed still fits the boxes
  function sizeBackdropLabels() {
    if (!drawing) return;
    const cs = getComputedStyle(drawing);
    const w = parseFloat(cs.width);
    const h = parseFloat(cs.height);
    if (!w || !h) return;
    const unit = Math.min(w / 916, h / 768);
    const lbl = (zoom, cap) => Math.min(cap, Math.max(13, 14 / (unit * zoom))).toFixed(1) + 'px';
    drawing.style.setProperty('--lbl', lbl(1.3, 17));
    drawing.querySelectorAll('.g-team').forEach((g) => g.style.setProperty('--lbl', lbl(window.innerWidth >= 1280 ? 1.175 : 1, 18)));
    drawing.querySelectorAll('.g-nac').forEach((g) => g.style.setProperty('--lbl', lbl(1.22, 17)));
  }

  /* ---------- The hero (wide screens): the whole drawing beside the text, the four products named on it ---------- */
  // The drawing takes the room right of the hero's text, as large as it fits whole: first with only its panels clear
  // of the text (the client's box, alone left of them, may reach in beside the name if nothing is in its way), else
  // all of it. The result is a transform for the hero (--hero-tf; the chapters keep theirs, so going on to 01 is one
  // camera move over the same drawing), the drawing's left end for the backdrop's soft edge (--hero-left), and the
  // place of each product's name (.ptags a: data-at, in the drawing's units).
  const ptags = document.querySelector('.ptags');
  const VB = { x: -4, y: 4, w: 916, h: 768 };          // the drawing's viewBox (gen.py)
  const HERO_BOX = { x0: 98, x1: 906, y0: 52, y1: 768 };   // what the first screen shows: the shut blocks, the road, the threads
  function frameHero() {
    if (!drawing || getComputedStyle(drawing.parentNode).display === 'none') return;
    const cs = getComputedStyle(drawing);
    const w = parseFloat(cs.width);
    const h = parseFloat(cs.height);
    if (!w || !h) return;
    const vw = drawing.parentNode.clientWidth;
    const vh = drawing.parentNode.clientHeight;
    const unit = Math.min(w / VB.w, h / VB.h);
    const ox = (w - VB.w * unit) / 2;
    const oy = (h - VB.h * unit) / 2;
    const cx = vw - parseFloat(cs.right) - w / 2;       // the drawing's centre before any transform
    const cy = parseFloat(cs.top) + h / 2;
    // the hero's text, where it would stand with its layer at rest (the layer may be mid-zoom, or scrolled away)
    const layer = layerOf(scenes[0]);
    const lr = layer.getBoundingClientRect();
    const k = layer.offsetWidth ? lr.width / layer.offsetWidth : 1;
    const texts = [];
    layer.querySelectorAll('#name .w, #name .alt > span, .lede > span, .role > span, .proof b, .proof li > span, .proof-note > span, .hero-cta .film-btn').forEach((el) => {
      if (!el.getClientRects().length) return;
      let r = el.getBoundingClientRect();
      if (!/^(B|BUTTON)$/.test(el.tagName) && !el.classList.contains('w')) { textRange.selectNodeContents(el); r = textRange.getBoundingClientRect(); }
      if (!r.width) return;
      texts.push({ l: (r.left - lr.left) / k, r: (r.right - lr.left) / k, t: (r.top - lr.top) / k, b: (r.bottom - lr.top) / k });
    });
    if (!texts.length) return;
    const A = { l: Math.max(...texts.map((t) => t.r)) + 30, r: vw - 30, t: 66, b: vh - 30 };
    const fit = (x0) => {
      const rw = (HERO_BOX.x1 - x0) * unit;
      const rh = (HERO_BOX.y1 - HERO_BOX.y0) * unit;
      const S = Math.max(0.2, Math.min((A.r - A.l) / rw, (A.b - A.t) / rh));
      const left = A.l + Math.max(0, (A.r - A.l - rw * S) / 2);
      const top = A.t + Math.max(0, (A.b - A.t - rh * S) / 2);
      return { S, sx: (u) => left + (u - x0) * unit * S, sy: (v) => top + (v - HERO_BOX.y0) * unit * S };
    };
    const f = fit(HERO_BOX.x0);
    const tx = f.sx(0) - cx - f.S * (ox + (0 - VB.x) * unit - w / 2);
    const ty = f.sy(0) - cy - f.S * (oy + (0 - VB.y) * unit - h / 2);
    root.style.setProperty('--hero-tf', 'translate(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px) scale(' + f.S.toFixed(4) + ')');
    root.style.setProperty('--hero-left', f.sx(HERO_BOX.x0).toFixed(0) + 'px');
    // the About screen's text stands left of the same drawing
    root.style.setProperty('--about-w', Math.max(280, f.sx(HERO_BOX.x0) - 44 - Math.min(...texts.map((t) => t.l))).toFixed(0) + 'px');
    // the products' names: 15 px or more on the first screen (as far as the narrowest frame holds its name), in the
    // drawing's units; each block's hit area lies over its frame
    drawing.parentNode.style.setProperty('--pname', Math.min(20, Math.max(14, 15.6 / (unit * f.S))).toFixed(1) + 'px');
    if (ptags) ptags.querySelectorAll('a').forEach((a) => {
      const [x, y, w2, h2] = a.dataset.box.split(',').map(Number);
      a.style.left = f.sx(x).toFixed(1) + 'px';
      a.style.top = (f.sy(y) - 12).toFixed(1) + 'px';
      a.style.width = (w2 * unit * f.S).toFixed(1) + 'px';
      a.style.height = (h2 * unit * f.S + 12).toFixed(1) + 'px';
    });
  }
  // In a chapter the shut blocks around the open one are dimmed and may leave the screen through its soft edges. A
  // name caught by an edge would be half a word: such a block goes without its name (.cut-*). Where the names will
  // stand is read from a still copy of them that takes each scene's framing at once (the drawing itself is on its way).
  let nameProbe = null;
  let edgeProbe = null;
  if (drawing) {
    nameProbe = document.createElementNS(drawing.namespaceURI, 'svg');
    nameProbe.setAttribute('class', 'diagram probe');
    nameProbe.setAttribute('viewBox', drawing.getAttribute('viewBox'));
    nameProbe.setAttribute('preserveAspectRatio', drawing.getAttribute('preserveAspectRatio'));
    drawing.querySelectorAll('.grp.pn').forEach((g) => nameProbe.appendChild(g.cloneNode(true)));
    drawing.parentNode.appendChild(nameProbe);
    edgeProbe = document.createElement('i');
    edgeProbe.className = 'edge-probe';
    drawing.parentNode.appendChild(edgeProbe);
  }
  function trimNames() {
    if (!nameProbe) return;
    const scene = root.getAttribute('data-scene') || '';
    const own = GROUP[scene];
    const vw = nameProbe.parentNode.clientWidth;
    const vh = nameProbe.parentNode.clientHeight;
    const bottom = /^w[123]$/.test(scene) ? 112 : 6;
    const right = /^w[123]$/.test(scene) ? 58 : 30;
    nameProbe.querySelectorAll('.grp.pn').forEach((g) => {
      const key = Array.from(g.classList).find((c) => /^g-/.test(c));
      const r = g.querySelector('text').getBoundingClientRect();
      const cut = Boolean(own) && key !== own && r.width > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw &&
        (r.left < edgeProbe.offsetWidth || r.right > vw - right || r.top < 122 || r.bottom > vh - bottom);
      root.classList.toggle('cut-' + key.slice(2), cut);
    });
  }

  // Every block of the drawing leads to its chapter wherever the drawing shows, not only on the first screen (owner,
  // 2026-11-27: from a chapter, a click on another block did nothing). The drawing lies behind the page and takes no
  // pointer events, so a click or a move on the page is tested against the four frames where they stand on screen.
  const blockAt = (ev) => {
    if (!drawing || !ptags || introOn || (ev.target.closest && ev.target.closest('a, button, input, .col, .nav, .film-layer'))) return null;
    const scene = root.getAttribute('data-scene') || '';
    if (!/^(hero|about|w[1-4])$/.test(scene) || getComputedStyle(drawing.parentNode).display === 'none') return null;
    const edge = scene === 'hero' || scene === 'about' ? 0 : (edgeProbe ? edgeProbe.offsetWidth - 60 : 0);
    if (ev.clientX < edge) return null;
    let hit = null;
    ptags.querySelectorAll('a').forEach((a) => {
      const f = drawing.querySelector('.grp.pf.g-' + a.dataset.g + ' .bound');
      if (!f || GROUP[scene] === 'g-' + a.dataset.g) return;
      const r = f.getBoundingClientRect();
      if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 12 && ev.clientY <= r.bottom) hit = a;
    });
    return hit;
  };
  let hoverBlock = null;
  document.addEventListener('pointermove', (ev) => {
    if (ev.pointerType && ev.pointerType !== 'mouse') return;
    const a = blockAt(ev);
    const key = a ? a.dataset.g : null;
    if (key === hoverBlock) return;
    if (hoverBlock) root.classList.remove('hl-' + hoverBlock, 'blk-hover');
    hoverBlock = key;
    if (key) root.classList.add('hl-' + key, 'blk-hover');
  });
  document.addEventListener('click', (ev) => {
    const a = blockAt(ev);
    if (!a) return;
    if (hoverBlock) { root.classList.remove('hl-' + hoverBlock, 'blk-hover'); hoverBlock = null; }
    go(a.dataset.go, true);
  });

  // a block under the pointer or the keyboard's focus goes blue (site.css .hl-*)
  if (ptags) ptags.querySelectorAll('a').forEach((a) => {
    const on = () => root.classList.add('hl-' + a.dataset.g);
    const off = () => root.classList.remove('hl-' + a.dataset.g);
    a.addEventListener('pointerenter', on); a.addEventListener('pointerleave', off);
    a.addEventListener('focus', on); a.addEventListener('blur', off);
    a.addEventListener('click', off);
  });

  const lines = Array.from(document.querySelectorAll('.scene .r'));
  lines.forEach((el) => { el._scene = el.closest('.scene'); });

  /* ---------- Headings rise letter by letter ---------- */
  // Each display heading is split into letters, each word clipped to its own box: arriving at a scene, its letters
  // rise into place one after another (30 ms apart, on the scene's long settle). Screen readers get the heading's
  // text as its label (the letters are hidden from them: some read separate boxes one letter at a time).
  const heads = [];
  document.querySelectorAll('.work h3, .sec, .contact h2').forEach((h) => {
    const parts = Array.from(h.children).filter((c) => c.matches('.en, .zh'));
    h._label = {};
    (parts.length ? parts : [h]).forEach((el) => {
      if (el.children.length) return;   // (plain text only)
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      const split = document.createElement('span');
      split.className = 'split';
      split.setAttribute('aria-hidden', 'true');
      const letters = [];
      let off = 0;
      let i = 0;
      text.split(' ').forEach((w, k) => {
        if (k) { split.appendChild(document.createTextNode(' ')); off += 1; }
        const sw = document.createElement('span');
        sw.className = 'sw';
        Array.from(w).forEach((c) => {
          const sc = document.createElement('span');
          sc.className = 'sc';
          sc.textContent = c;
          sc.style.setProperty('--i', i++);
          sc._at = off;      // (its offset in the whole text)
          sc._word = k;
          off += c.length;
          sw.appendChild(sc);
          letters.push(sc);
        });
        split.appendChild(sw);
      });
      el.textContent = '';
      el.appendChild(split);
      heads.push({ h, el, text, letters });
      h._label[el.matches('.zh') ? 'zh' : el.matches('.en') ? 'en' : 'all'] = text;
      h.closest('.scene')._heads = true;
    });
  });
  function labelHeads(l) {
    heads.forEach((x) => { const t = x.h._label.all || x.h._label[l]; if (t) x.h.setAttribute('aria-label', t); });
  }
  // Splitting a word into boxes loses the font's kerning between its letters: each letter gets back the space the
  // kerning gave it, measured against the same text set whole (in em, so it holds at every size). Only a shown
  // language can be measured: on load and on each language change.
  function kernHeads() {
    const todo = heads.filter((x) => !x.kerned && x.h.offsetWidth && x.el.getClientRects().length);
    if (!todo.length) return;
    const range = document.createRange();
    const leftOf = (node, a) => { range.setStart(node, a); range.setEnd(node, a + 1); return range.getBoundingClientRect().left; };
    const refs = todo.map((x) => {
      const ref = document.createElement('span');
      ref.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap';
      ref.textContent = x.text;
      x.el.appendChild(ref);
      x.letters.forEach((sc) => { sc.style.marginRight = ''; });
      return ref;
    });
    const set = todo.map((x, n) => {
      const t = refs[n].firstChild;
      const scale = x.h.getBoundingClientRect().width / x.h.offsetWidth || 1;
      const em = parseFloat(getComputedStyle(x.h).fontSize) * scale;
      return x.letters.map((sc, k) => {
        const next = x.letters[k + 1];
        if (!next || next._word !== sc._word) return 0;
        const whole = leftOf(t, next._at) - leftOf(t, sc._at);
        const split = leftOf(next.firstChild, 0) - leftOf(sc.firstChild, 0);
        return (whole - split) / em;
      });
    });
    refs.forEach((r) => r.remove());
    todo.forEach((x, n) => {
      x.kerned = true;
      x.letters.forEach((sc, k) => { if (Math.abs(set[n][k]) > 0.001) sc.style.marginRight = set[n][k].toFixed(4) + 'em'; });
    });
  }
  // Read from the top down: the number above a heading comes with its scene, the heading follows, and the rest
  // below it (line, points, drawing) fades in once the heading is mostly in, one block after another.
  scenes.forEach((sc) => {
    if (!sc._heads) return;
    sc._body = Array.from(sc.querySelectorAll('.r')).filter((el) => !heads.some((x) => x.h === el) && !el.matches('.meta'));
  });
  // delay: when the letters start (after the scene's own delay), null: in place at once; dir: the way the visitor
  // is going (down: the letters come down from above, up: up from below)
  function playHeads(scene, delay, dir) {
    if (!scene._heads) return;
    scene._body.forEach((el) => el.getAnimations().forEach((a) => { if (a.id === 'after') a.cancel(); }));
    scene.classList.remove('split-in');
    if (delay == null || !canAnimate()) { scene.classList.add('split-now', 'split-in'); return; }
    scene.classList.remove('split-now');
    scene.setAttribute('data-from', dir === 'up' ? 'below' : 'above');
    void scene.offsetWidth;   // (back out at once, then in)
    scene.style.setProperty('--sd', Math.round(delay) + 'ms');
    scene.classList.add('split-in');
    const n = Math.max(0, ...heads.filter((x) => x.h.closest('.scene') === scene && x.el.getClientRects().length).map((x) => x.letters.length));
    const after = delay + Math.min(620, 30 * n + 260);
    scene._body.forEach((el, j) => {
      el.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 700, delay: after + j * 80, easing: 'cubic-bezier(.25, .1, .25, 1)', fill: 'backwards' }).id = 'after';
    });
  }

  /* ---------- Scene motion: each scene moves as one block, in depth ---------- */
  // scale and opacity only: a blur on two full-screen layers costs about half the frames
  const IN = { down: 0.9, up: 1.1 };    // where the arriving scene comes from
  const OUT = { down: 1.1, up: 0.9 };   // where the leaving scene goes
  const LEAD = 290;                     // how long a fully visible leaving scene has before the next one starts
  const HEAD_LAG = 80;                  // the heading's letters start as the arriving block begins to show
  function layerOf(scene) { return scene.querySelector('.layer'); }
  function zoomIn(scene, from, delay, duration) {
    if (!canAnimate()) return 0;
    const l = layerOf(scene);
    l._exitAt = 0;
    let first = { opacity: 0, transform: 'scale(' + from + ')' };
    const cs = getComputedStyle(l);
    if (l.getAnimations().length && +cs.opacity > 0.02) {
      // coming back to a scene that has not finished leaving: carry on from where it is, no blink
      first = { opacity: cs.opacity, transform: cs.transform === 'none' ? 'scale(1)' : cs.transform };
      delay = 0;
    }
    l.getAnimations().forEach((x) => x.cancel());
    // the depth move keeps its long settle; the fade is its own, shorter and even, so the new block never snaps in
    l.animate([{ transform: first.transform }, { transform: 'scale(1)' }],
      { duration: duration || 1100, delay, easing: EASE, fill: 'backwards' });
    l.animate([{ opacity: first.opacity }, { opacity: 1 }],
      { duration: 600, delay, easing: 'cubic-bezier(.25, .1, .25, 1)', fill: 'backwards' });
    return delay;
  }
  function zoomOut(scene, to) {
    if (!canAnimate()) return;
    const l = layerOf(scene);
    const cs = getComputedStyle(l);
    const o = +cs.opacity;
    const t0 = cs.transform === 'none' ? 'scale(1)' : cs.transform;
    l.getAnimations().forEach((x) => x.cancel());
    l._exitAt = 0;
    if (o < 0.02) return;
    l._exitAt = window.performance.now();
    l._exitLead = LEAD * Math.min(1, o);
    // the block moves in depth, and fades out on its own shorter clock, gone before the next one is readable
    l.animate(
      [
        { transform: t0, offset: 0 },
        { transform: 'scale(' + (1 + (to - 1) * 0.55) + ')', offset: 0.45 },
        { transform: 'scale(' + to + ')', offset: 1 },
      ],
      { duration: Math.round(560 * Math.max(0.4, o)), easing: 'cubic-bezier(.33, 0, .67, 1)' }
    );
    l.animate([{ opacity: o }, { opacity: 0 }],
      { duration: Math.round(460 * Math.max(0.4, o)), easing: 'cubic-bezier(.4, 0, 1, 1)' });   // (with LEAD 290 and
    // the arrival's 600 ms fade: never both readable, never both gone)
  }
  // the arriving scene waits for whichever scenes are still visibly leaving
  function arrivalDelay(scene) {
    const now = window.performance.now();
    let d = 0;
    scenes.forEach((s) => {
      if (s === scene) return;
      const l = layerOf(s);
      if (+getComputedStyle(l).opacity <= 0.3) return;
      d = Math.max(d, l._exitAt ? Math.max(0, l._exitLead - (now - l._exitAt)) : LEAD);
    });
    return Math.round(d);
  }

  function reveal(scene, animate, baseDelay) {
    if (scene.classList.contains('is-in')) return;
    scene.classList.add('is-in');
    // (the flowing layout's blocks rise in as they scroll into view: exitFade; the pinned one zooms the whole scene)
    const dir = root.getAttribute('data-dir');
    if (animate && pinned) playHeads(scene, zoomIn(scene, 0.94, baseDelay == null ? 60 : baseDelay, 1000) + HEAD_LAG, dir);
    else playHeads(scene, animate && !pinned ? (baseDelay || 0) + 60 : null, dir);
    if (!pinned) requestFrame();
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { reveal(entry.target, true); io.unobserve(entry.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    scenes.forEach((s) => io.observe(s));
  } else {
    scenes.forEach((s) => s.classList.add('is-in'));
  }

  /* ---------- The side bar's slider (pinned desktop): glides to the current scene's word ---------- */
  const thumb = links.querySelector('.thumb');
  let thumbPlaced = false;
  function placeThumb() {
    if (!thumb) return;
    const cur = navLinks.filter((a) => a.getAttribute('aria-current') === 'true');
    const at = cur.find((a) => a.classList.contains('sub')) || cur[0];
    navLinks.forEach((a) => a.classList.toggle('is-thumb', a === at && pinned));
    if (!at || !pinned || !at.offsetHeight) { thumb.classList.remove('on'); return; }
    // the first time (and after the bar was hidden) it appears in place instead of sliding in from the top
    if (!thumbPlaced) thumb.classList.add('jump');
    thumb.style.transform = 'translateY(' + at.offsetTop + 'px)';
    thumb.style.height = at.offsetHeight + 'px';
    thumb.style.left = at.offsetLeft + 'px';
    thumb.classList.add('on');
    if (!thumbPlaced) {
      thumbPlaced = true;
      void thumb.offsetHeight;
      window.requestAnimationFrame(() => thumb.classList.remove('jump'));
    }
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { thumbPlaced = false; placeThumb(); });

  /* ---------- Chapter pill ---------- */
  function labelOf(scene) {
    if (!scene || scene.dataset.scene === 'hero') return null;
    return { part: scene.dataset.num ? (lang() === 'zh' ? '作品' : 'Work') : '', num: scene.dataset.num || '', text: scene.dataset[lang()] || '' };
  }
  function paintChapter() {
    const l = labelOf(active);
    chapter.classList.toggle('show', Boolean(l));
    if (!l) return;
    chapterT.textContent = '';
    if (l.part) {
      const w = document.createElement('span');
      w.className = 'part';
      w.textContent = l.part;
      chapterT.appendChild(w);
    }
    if (l.num) {
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = l.num;
      chapterT.appendChild(n);
    }
    chapterT.appendChild(document.createTextNode(l.text));
  }
  let swapTimer = 0;
  function swapChapter(prev, instant) {
    window.clearTimeout(swapTimer);
    if (instant || reduced || !labelOf(prev)) {
      chapter.classList.remove('swap');
      paintChapter();
      return;
    }
    chapter.classList.add('swap');
    swapTimer = window.setTimeout(() => { paintChapter(); chapter.classList.remove('swap'); }, 260);
  }

  /* ---------- A chapter opens its block: the inner structure is drawn in ---------- */
  // Arriving at a chapter, its block opens (site.css brings its detail .dt in): as the camera lands, each box and line
  // of the detail is traced by a pen, the frames first, then what stands in them, the lines last, and every label
  // comes up as its own box closes. Leaving, the block shuts again (a fade).
  function redraw(scene) {
    const g = GROUP[scene.dataset.scene];
    if (!g || !drawing || !canAnimate() || !root.classList.contains('settled')) return;
    const t0 = 620;                                      // the camera is most of the way there
    drawing.querySelectorAll('.grp.dt.' + g).forEach((grp, gi) => {
      const wire = !grp.querySelector('.n');             // a group of lines only: with the last ones
      const base = t0 + (wire ? 520 : Math.min(gi, 8) * 55);
      let last = base;
      grp.querySelectorAll('.draw').forEach((p, i) => {
        p.getAnimations().forEach((a) => a.cancel());
        const delay = base + Math.min(i, 14) * 28;
        last = Math.max(last, delay);
        p.animate(
          [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }],
          { duration: 620, delay, easing: EASE, fill: 'backwards' }
        );
      });
      grp.querySelectorAll('.lbl, .dash:not(.draw), .leds, .acct-name, .span').forEach((el) => {
        el.getAnimations().forEach((a) => { if (!a.effect || !a.effect.target.classList.contains('fx')) a.cancel(); });
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: Math.min(last, base + 260) + 300, easing: 'ease-out', fill: 'backwards' });
      });
    });
  }

  /* ---------- Chapter 04 opens the Agent Team story at its start ---------- */
  // The loop also runs in the hero and is paused in 01-03, so without this chapter 04 would open anywhere in it.
  // The moving parts fade out for 200 ms (the camera is moving), every loop animation jumps to the loop's last
  // breath of rest (data-fx-entry, written by gen.py) and they fade back in: the first message starts about 1 s later.
  const FX_ENTRY = drawing ? parseFloat(drawing.getAttribute('data-fx-entry') || '0') * 1000 : 0;
  let fxTimer = 0;
  function restartStory() {
    if (!drawing || reduced) return;
    root.classList.add('fx-reset');
    window.clearTimeout(fxTimer);
    fxTimer = window.setTimeout(() => {
      if (root.getAttribute('data-scene') === 'w4') {
        seekLoop(drawing, '.g-team', FX_ENTRY);
      }
      root.classList.remove('fx-reset');
      wakeShakes();
    }, 700);   // (the moving parts come back as the longer pan into 04 lands)
  }

  // chapters 01-03 each have a short loop of their own (gen.py). Arriving at one, its loop starts again from its
  // last moments of rest, so its story begins about as the camera settles rather than somewhere in the middle.
  function restartChapter(ch) {
    if (!drawing || reduced) return;
    // the hero's stream starts empty, from its first request; a chapter's loop from its last breath of rest, so its
    // story begins as the camera lands
    seekLoop(drawing, '.cl-' + ch, ch === 'hero' ? 0 : (a) => {
      const L = a.effect ? a.effect.getComputedTiming().duration : 0;
      return L > 1100 ? L - 1100 : a.currentTime;
    });
  }

  /* ---------- The first screen plays one thing at a time ---------- */
  // Once the drawing is down the first screen is still except for one thing: a request runs the road through the
  // three blocks and out to the Internet, or a bead leaves the cloud along one of the three threads and its product
  // answers; then everything rests for HERO_REST and the other kind takes its turn. gen.py writes how long each takes
  // (data-hero-run; data-built-every / -n / -run: one window of the threads' loop each). The loops only run while
  // their class is on <html> (site.css: .hero-req, .hero-built).
  const HERO_REST = 4200;
  const heroPlay = { timer: 0, n: 0, built: 0, on: false };
  const num = (name) => (drawing ? parseFloat(drawing.getAttribute(name) || '0') : 0);
  const heroReq = { run: num('data-hero-run') * 1000 };
  const heroBuilt = { every: num('data-built-every') * 1000, n: num('data-built-n'), run: num('data-built-run') * 1000 };
  // The build (once, on the first screen): the products start as empty frames and the Agent Team delivers them piece
  // by piece, a bead up a thread for each (gen.py data-build: piece:arrival). A piece is drawn as its bead lands
  // (site.css .pc). Leaving the first screen, or a hidden tab, completes it at once: the chapters need the whole drawing.
  const BUILD = drawing ? (drawing.getAttribute('data-build') || '').split(',').filter(Boolean).map((x) => { const [k, t] = x.split(':'); return [k, parseFloat(t) * 1000]; }) : [];
  const build = { state: 'none', timers: [] };   // none | armed | running | done
  function buildArm() {
    if (build.state !== 'none' || !BUILD.length || !canAnimate() || getComputedStyle(drawing.parentNode).display === 'none') return;
    build.state = 'armed';
    root.classList.add('hero-build');
  }
  function buildFinish(instant) {
    if (build.state !== 'armed' && build.state !== 'running') return;
    build.timers.forEach((t) => window.clearTimeout(t));
    build.timers = [];
    build.state = 'done';
    root.classList.remove('hero-building');
    drawing.querySelectorAll('.pc').forEach((g) => g.classList.add('on'));
    if (instant) root.classList.remove('hero-build');
    else window.setTimeout(() => root.classList.remove('hero-build'), 1200);
  }
  function buildStart(ms) {
    build.state = 'running';
    build.timers.push(window.setTimeout(() => {
      seekLoop(drawing, '.cl-build', 0);
      root.classList.add('hero-building');
      BUILD.forEach(([key, at]) => build.timers.push(window.setTimeout(() => {
        drawing.querySelectorAll('.pc[data-pc="' + key + '"]').forEach((g) => g.classList.add('on'));
      }, at)));
      build.timers.push(window.setTimeout(() => {
        buildFinish(false);
        if (root.getAttribute('data-scene') === 'hero' && !document.hidden) heroStart(HERO_REST);
      }, BUILD[BUILD.length - 1][1] + 1100));
    }, ms));
  }
  function heroStop() {
    window.clearTimeout(heroPlay.timer);
    heroPlay.on = false;
    root.classList.remove('hero-req', 'hero-built');
  }
  function heroNext() {
    if (!heroPlay.on) return;
    root.classList.remove('hero-req', 'hero-built');
    if (root.getAttribute('data-scene') !== 'hero' || reduced || document.hidden) { heroPlay.on = false; return; }
    // (only the threads play: a request running the road went through boxes the shut blocks do not show: owner, 2026-11-27)
    const built = heroBuilt.n > 0;
    heroPlay.n += 1;
    let ms = 0;
    if (built) {
      seekLoop(drawing, '.cl-built', (heroPlay.built % heroBuilt.n) * heroBuilt.every);
      heroPlay.built += 1;
      root.classList.add('hero-built');
      ms = heroBuilt.run;
    } else {
      seekLoop(drawing, '.cl-hero', 0);
      root.classList.add('hero-req');
      ms = heroReq.run;
    }
    heroPlay.timer = window.setTimeout(() => {
      root.classList.remove('hero-req', 'hero-built');
      heroPlay.timer = window.setTimeout(heroNext, HERO_REST);
    }, ms);
  }
  // (ms: the first thing starts this long after the hero has come to rest)
  function heroStart(ms) {
    heroStop();
    if (!drawing || reduced || getComputedStyle(drawing.parentNode).display === 'none') return;
    if (build.state === 'armed') buildStart(ms);
    // (the beads are used once: the build. After it the first screen is still: owner, 2026-11-28)
    return;
    heroPlay.on = true;
    // at rest: nothing on the road, nothing on the threads
    seekLoop(drawing, '.cl-built', 0);
    seekLoop(drawing, '.cl-hero', 0);
    heroPlay.timer = window.setTimeout(heroNext, ms);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { heroStop(); buildFinish(true); }
    else if (root.getAttribute('data-scene') === 'hero' && root.classList.contains('settled')) heroStart(1500);
  });

  /* ---------- The vibration: a card shakes when it sends and the moment the beam reaches it ---------- */
  // Not an animation: each frame, while the loop runs, the loop's own clock (the currentTime of one of its CSS
  // animations) says whether a card is inside one of its vibrations (data-shake, written by gen.py), and the card's
  // group gets that offset as its transform attribute; outside them it has none. So it follows every pause, seek and
  // restart of the loop exactly, never becomes a composited layer (a transform animation would keep one per card for
  // the whole loop and, on 1x screens, rasterise it at the wrong scale after a camera move), and exists only where the
  // loop runs. Its size is set in screen pixels as it starts (data-fx-shake-px), the same on every screen.
  const shakeSets = [];
  let shakeRaf = 0;
  function bezierEase(x1, y1, x2, y2) {
    const f = (t, a, b) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
    return (x) => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m, x1, x2) < x) lo = m; else hi = m; }
      return f((lo + hi) / 2, y1, y2);
    };
  }
  function shakeSet(svg, live, px) {
    const shape = (svg.getAttribute('data-fx-shake') || '').split(';').filter(Boolean).map((p) => p.split(',').map(Number));
    const swing = bezierEase(...(svg.getAttribute('data-fx-swing') || '.37,0,.63,1').split(',').map(Number));
    const peaks = {};
    (svg.getAttribute('data-fx-shake-px') || '').split(',').forEach((p) => { const [k, v] = p.split(':'); peaks[k] = +v; });
    const groups = Array.from(svg.querySelectorAll('.shake')).map((g) => ({ g, times: g.dataset.shake.split(',').map(Number), start: null, amp: 0, x: 0 }));
    if (!shape.length || !groups.length) return;
    const len = shape[shape.length - 1][0];
    const at = (dt) => {
      for (let i = 1; i < shape.length; i++) {
        if (dt <= shape[i][0]) { const [t0, v0] = shape[i - 1], [t1, v1] = shape[i]; return v0 + (v1 - v0) * swing((dt - t0) / (t1 - t0)); }
      }
      return 0;
    };
    const loop = parseFloat(svg.getAttribute('data-fx-loop') || '18000');
    let ref = null;
    shakeSets.push({ svg, groups, live, len, at, loop, peak: () => peaks[px()] || 2,
      clock() {
        if (!ref || !ref.effect || !svg.contains(ref.effect.target) || ref.playState === 'idle') {
          ref = null;
          for (const el of svg.querySelectorAll('.g-team .fx')) { const a = el.getAnimations()[0]; if (a) { ref = a; break; } }
        }
        return ref && ref.currentTime != null ? ((ref.currentTime % loop) + loop) % loop : null;
      } });
  }
  function shakeTick() {
    shakeRaf = 0;
    let again = false;
    for (const set of shakeSets) {
      const on = !reduced && set.live();
      const T = on ? set.clock() : null;
      if (on) again = true;
      for (const s of set.groups) {
        let x = 0;
        if (T != null) {
          for (const t0 of s.times) {
            const dt = T - t0;
            if (dt < 0 || dt >= set.len) continue;
            if (s.start !== t0) { s.start = t0; s.amp = set.peak() / (set.svg.getScreenCTM() || { a: 1 }).a; }
            x = s.amp * set.at(dt);
            break;
          }
        }
        if (!x) s.start = null;
        if (x !== s.x) {
          s.x = x;
          if (x) s.g.setAttribute('transform', 'translate(' + x.toFixed(3) + ' 0)');
          else s.g.removeAttribute('transform');
        }
      }
    }
    if (again) shakeRaf = window.requestAnimationFrame(shakeTick);
  }
  function wakeShakes() { if (!shakeRaf) shakeRaf = window.requestAnimationFrame(shakeTick); }
  if (drawing) {
    // the backdrop: in the hero and chapter 04, not while restartStory fades the moving parts (the loop is jumping)
    shakeSet(drawing, () => root.getAttribute('data-scene') === 'w4' && !root.classList.contains('fx-reset'),
      () => (root.getAttribute('data-scene') === 'w4' ? 'w4' : 'hero'));
  }
  if (teamMini) shakeSet(teamMini.svg, () => teamMini.box.classList.contains('run'), () => 'mini');

  /* ---------- Current scene ---------- */
  const timers = new WeakMap();
  function later(scene, fn, ms) {
    window.clearTimeout(timers.get(scene));
    timers.set(scene, window.setTimeout(fn, ms));
  }

  function setScene(scene, instant) {
    if (scene === active) return;
    const prev = active;
    active = scene;
    const dir = prev && scenes.indexOf(scene) < scenes.indexOf(prev) ? 'up' : 'down';
    root.setAttribute('data-dir', dir);
    // an invisible drawing takes its new framing at once and only fades in
    if (drawing) root.classList.toggle('dg-cut', +getComputedStyle(drawing).opacity < 0.05);
    root.setAttribute('data-scene', scene.dataset.scene);
    trimNames();
    wakeShakes();
    const target = scene.dataset.nav || '';
    navLinks.forEach((a) => {
      // a section, and (in the side bar) the chapter itself
      if (a.dataset.go === target || a.dataset.go === scene.id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    placeThumb();
    if (pinned || paged) {
      if (paged) {
        // arriving from below, a page opens at its top; going back up, at its bottom (where the visitor left it)
        const l = layerOf(scene);
        l.scrollTop = dir === 'up' ? l.scrollHeight : 0;
        runMinisOf(scene);
        camTo(scene, instant);
      }
      if (prev) {
        if (!instant) zoomOut(prev, OUT[dir]); // before the class change: it must start from what is on screen
        prev.classList.remove('is-active', 'is-live');
      }
      scene.classList.add('is-active');
      if (instant) { scene.classList.add('is-live'); playHeads(scene, null); }
      else {
        // (a scene called back while still leaving carries on from where it is: its letters are already up)
        const l = layerOf(scene);
        const carried = l.getAnimations().length && +getComputedStyle(l).opacity > 0.02;
        const delay = zoomIn(scene, IN[dir], arrivalDelay(scene));
        if (!carried) playHeads(scene, delay + HEAD_LAG, dir);
        // clickable once it is about half visible
        later(scene, () => { if (scene === active) scene.classList.add('is-live'); }, delay + 120);
      }
    }
    if (!instant && prev) redraw(scene);
    if (prev && scene === scenes[0]) drawHero(700);   // (a page opened on another scene: drawn on its first visit to the hero)
    if (prev && scene.dataset.scene === 'w4') restartStory();
    if (prev && /^w[123]$/.test(scene.dataset.scene)) restartChapter(scene.dataset.scene);
    // the hero's one-thing-at-a-time play stops when the hero is left and starts over when it is back
    if (prev === scenes[0]) { heroStop(); buildFinish(true); }
    if (prev && scene === scenes[0] && root.classList.contains('settled')) heroStart(2200);
    swapChapter(prev, instant);
  }

  // a scene chosen by a click or a deep link is kept until the visitor scrolls
  let held = null;
  function currentScene() {
    if (held && Math.abs(window.scrollY - held.y) < 4) return held.scene;
    held = null;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY >= max - 2) return scenes[scenes.length - 1];
    const probe = window.innerHeight * (pinned ? 0.5 : 0.3);
    let cur = scenes[0];
    for (const s of scenes) {
      if (s.getBoundingClientRect().top <= probe) cur = s;
    }
    return cur;
  }

  function scrollToScene(scene) {
    window.scrollTo({ top: scene.getBoundingClientRect().top + window.scrollY, behavior: 'instant' });
    held = { scene, y: window.scrollY };
  }

  /* ---------- Flowing layout: text passing under the nav softens and fades ---------- */
  function clearFade(el) {
    if (el._x) { el.style.opacity = ''; el.style.filter = ''; el.style.transform = ''; el._x = false; }
  }
  function exitFade() {
    if (pinned || paged || reduced) { lines.forEach(clearFade); return; }
    const navBottom = nav.getBoundingClientRect().bottom;
    const fadeEnd = navBottom - 4;
    const fadeStart = navBottom + 40;
    for (const el of lines) {
      if (el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom < -40 || r.top > window.innerHeight || !el._scene.classList.contains('is-in')) { clearFade(el); continue; }
      // measured at the block's last line: taller blocks stay sharp while the veil covers their upper lines
      const c = r.bottom - Math.min(r.height, 48) * 0.5;
      let t = (c - fadeEnd) / (fadeStart - fadeEnd);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (t >= 1) { clearFade(el); continue; }
      const e = t * t * (3 - 2 * t);
      el.style.opacity = e.toFixed(3);
      el.style.filter = 'blur(' + ((1 - e) * 5).toFixed(2) + 'px)';
      el._x = true;
    }
  }

  let ticking = false;
  let resizing = false;
  function frame() {
    ticking = false;
    if (resizing) return;
    setScene(currentScene(), false);
    exitFade();
  }
  function requestFrame() {
    if (!ticking) { ticking = true; window.requestAnimationFrame(frame); }
  }
  window.addEventListener('scroll', requestFrame, { passive: true });

  /* ---------- Paged layout: one drawing through the work chapters ---------- */
  // Each work chapter keeps its crop as an invisible placeholder (it holds the space in the text); the camera, one
  // copy of the whole drawing on top, sits over the current chapter's placeholder showing that chapter's part. Moving
  // to another chapter, it pans and zooms across the drawing (its viewBox) and moves to the new placeholder in one
  // 1.1 s ease-in-out while the part in focus cross-fades, so the drawing never leaves the screen; it fades away for
  // a scene without one and fades back in where the next one is.
  const CAM_MS = 1100;
  const camEase = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const cropOf = (hl) => CROPS[hl][0].split(' ').map(Number);
  function camSlot(scene) {
    const m = minis.find((x) => x.box.closest('.scene') === scene && /^w[1-4]$/.test(x.box.dataset.hl));
    if (!m) return null;
    // its place in its layer's own layout (the layer may be mid-zoom: not its transformed box)
    const layer = layerOf(scene);
    let top = 0;
    let left = 0;
    for (let el = m.box; el && el !== layer; el = el.offsetParent) { top += el.offsetTop; left += el.offsetLeft; }
    return { m, top: top - layer.scrollTop, left, width: m.box.offsetWidth, height: m.box.offsetHeight };
  }
  function camApply(vb, r, hl) {
    pcam.vb = vb;
    pcam.svg.setAttribute('viewBox', vb.map((v) => v.toFixed(2)).join(' '));
    const st = pcam.box.style;
    st.transform = 'translate(' + r.left.toFixed(1) + 'px,' + r.top.toFixed(1) + 'px)';
    st.width = r.width.toFixed(1) + 'px';
    st.height = r.height.toFixed(1) + 'px';
    const scale = Math.min(r.width / vb[2], r.height / vb[3]);
    const [, px, cap] = CROPS[hl];
    pcam.svg.style.setProperty('--lbl', Math.min(cap, Math.max(13, px / scale)).toFixed(1) + 'px');
  }
  function camTo(scene, instant) {
    if (!pcam) return;
    const hl = paged ? scene.dataset.scene : '';
    const slot = /^w[1-4]$/.test(hl) ? camSlot(scene) : null;
    window.cancelAnimationFrame(pcam.raf);
    if (!slot) {                                  // a scene without the drawing: it fades away
      pcam.box.classList.remove('on', 'run');
      pcam.shown = false;
      return;
    }
    const to = cropOf(hl);
    const changed = pcam.hl !== hl;
    pcam.hl = hl;
    pcam.box.dataset.hl = hl;
    if (changed) {
      pcam.box.classList.add('run');
      if (hl === 'w4') seekLoop(pcam.svg, '.g-team', FX_ENTRY_MS);
      else seekLoop(pcam.svg, '.cl-' + hl, 0);
      wakeShakes();
    }
    if (instant || !pcam.shown || !pcam.vb || reduced) {
      camApply(to, slot, hl);
      pcam.r = slot;
      pcam.raf = 0;
      pcam.shown = true;
      pcam.box.classList.add('on');
      return;
    }
    const from = pcam.vb.slice();
    const r0 = { top: pcam.r ? pcam.r.top : slot.top, left: pcam.r ? pcam.r.left : slot.left,
      width: pcam.r ? pcam.r.width : slot.width, height: pcam.r ? pcam.r.height : slot.height };
    const t0 = window.performance.now();
    const tick = () => {
      const k = Math.min(1, (window.performance.now() - t0) / CAM_MS);
      const e = camEase(k);
      const r1 = camSlot(scene) || slot;            // (follows the new page if it scrolls meanwhile)
      const r = { top: r0.top + (r1.top - r0.top) * e, left: r0.left + (r1.left - r0.left) * e,
        width: r0.width + (r1.width - r0.width) * e, height: r0.height + (r1.height - r0.height) * e };
      camApply(from.map((v, i) => v + (to[i] - v) * e), r, hl);
      pcam.r = r;
      pcam.raf = k < 1 ? window.requestAnimationFrame(tick) : 0;
    };
    tick();
  }
  // a chapter taller than the screen scrolls inside its layer: the drawing moves with it
  document.addEventListener('scroll', (ev) => {
    if (!paged || !pcam || !pcam.shown || !active || ev.target !== layerOf(active)) return;
    const slot = camSlot(active);
    if (slot && !pcam.raf) { camApply(pcam.vb, slot, pcam.hl); pcam.r = slot; }
  }, { capture: true, passive: true });

  /* ---------- Touch screens: one swipe, one page ---------- */
  // Where the pinned layout cannot be (a phone: narrow, and a scene is often taller than the screen) a touch screen
  // still moves scene by scene, as the pinned layout does with a wheel: the scenes lie on the screen one on top of
  // another (html.paged), a swipe steps to the next or the previous one with the same depth zoom, and a scene taller
  // than the screen is scrolled through first (it scrolls inside its own layer; only a swipe that starts at its end
  // moves on). It does not rely on the browser's scroll snapping, which some phones ignore.
  const coarse = window.matchMedia('(pointer: coarse)');
  let swipe = null;
  window.addEventListener('touchstart', (ev) => {
    swipe = null;
    if (!paged || introOn || filmOpen || ev.touches.length !== 1 || !active) return;
    const l = layerOf(active);
    const t = ev.touches[0];
    swipe = { x: t.clientX, y: t.clientY, t: window.performance.now(), l, top: l.scrollTop,
      atTop: l.scrollTop <= 1, atEnd: l.scrollTop + l.clientHeight >= l.scrollHeight - 1 };
  }, { passive: true });
  window.addEventListener('touchmove', (ev) => {
    if (swipe && ev.touches.length === 1) { swipe.lx = ev.touches[0].clientX; swipe.ly = ev.touches[0].clientY; }
  }, { passive: true });
  // a swipe ends with touchend, or (on iOS, when the browser takes the gesture over to scroll or bounce a scrollable
  // scene) with touchcancel: then its last position decides
  function endSwipe(x, y) {
    const g = swipe;
    swipe = null;
    if (!g || !paged || introOn || x == null) return;
    const dy = g.y - y;
    if (Math.abs(g.x - x) > Math.abs(dy)) return;                // sideways: not a page turn
    // it scrolled the scene's own content (measured within the scrollable range: on iOS a swipe at either end of a
    // scrollable scene bounces it past its ends, which is not scrolling it)
    const max = g.l.scrollHeight - g.l.clientHeight;
    const within = (v) => Math.min(Math.max(v, 0), max);
    const moved = Math.abs(within(g.l.scrollTop) - within(g.top));
    if (moved > 2) {
      // ... but a swipe that brought the content to its end and went on well past it turns the page too (a scene only
      // a little taller than the screen would otherwise take two swipes: one to shift it, one to leave it)
      const ended = dy > 0 ? g.l.scrollTop + g.l.clientHeight >= g.l.scrollHeight - 1 : g.l.scrollTop <= 1;
      if (ended && Math.abs(dy) - moved > 90) step(dy > 0 ? 1 : -1);
      return;
    }
    const quick = window.performance.now() - g.t < 280;
    if (!(Math.abs(dy) > 48 || (quick && Math.abs(dy) > 22))) return;
    if (dy > 0 && g.atEnd) step(1);
    else if (dy < 0 && g.atTop) step(-1);
  }
  window.addEventListener('touchend', (ev) => {
    const t = ev.changedTouches[0];
    endSwipe(t ? t.clientX : null, t ? t.clientY : null);
  }, { passive: true });
  window.addEventListener('touchcancel', () => { if (swipe) endSwipe(swipe.lx, swipe.ly); }, { passive: true });

  /* ---------- Pinned layout: one gesture or key press moves exactly one scene ---------- */
  let lastKeyStep = 0;
  function step(delta) {
    const i = Math.max(0, Math.min(scenes.length - 1, scenes.indexOf(active) + delta));
    const s = scenes[i];
    if (s === active) return;
    scrollToScene(s);
    setScene(s, false);
    const url = s === scenes[0] ? window.location.pathname + window.location.search : '#' + s.id;
    history.replaceState(null, '', url);
    const f = document.activeElement;
    if (f && f !== document.body && f.closest && f.closest('.scene')) {
      s.setAttribute('tabindex', '-1');
      s.focus({ preventScroll: true });
    }
  }
  let lastWheel = 0;
  let lastStep = 0;
  let prevAbs = 0;
  let peak = 0;
  let ups = 0;
  let bigRise = 0;
  let prevSign = 0;
  let travel = 0;
  let gestureUsed = false;
  window.addEventListener('wheel', (ev) => {
    if (filmOpen) { if (ev.cancelable) ev.preventDefault(); return; }   // the film is playing over the page
    // sideways swipes stay with the browser (two-finger back/forward)
    if (!pinned || ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
    ev.preventDefault();
    // the intro owns the wheel while it plays, and the rest of a flick that skipped it is not a new gesture
    if (introOn || window.performance.now() - introWheel < 450) {   // (a flick's tail can pause on a busy frame)
      introWheel = window.performance.now();
      if (introOn && introNext) introNext();
      return;
    }
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? window.innerHeight : 1;
    const dy = ev.deltaY * unit;
    const a = Math.abs(dy);
    const sign = Math.sign(dy);
    const now = window.performance.now();
    // a new gesture starts after a pause, or when a fresh flick rises out of a momentum tail:
    // two rises in a row, or one big rise that holds (Chrome merges the first frames of a flick
    // when a frame is dropped); one merged event inside a tail drops straight back and does not count
    ups = a > prevAbs * 1.3 && a > 2 ? ups + 1 : 0;
    const held = bigRise > 0 && a >= bigRise * 0.9;
    bigRise = peak > 0 && a > 8 && a > prevAbs * 2.5 && prevAbs < peak * 0.35 ? a : 0;
    const rising = peak > 0 && ((ups >= 2 && a > 8 && prevAbs < peak * 0.7) || held) && now - lastStep > 300;
    const flip = sign !== 0 && prevSign !== 0 && sign !== prevSign && a > 2; // a momentum tail never turns round
    const notch = a >= 40 && Math.abs(a - prevAbs) < 1 && now - lastStep > 600;  // a mouse wheel rolled steadily
    if (now - lastWheel > 200 || rising || flip || notch) { gestureUsed = false; peak = 0; travel = 0; }
    peak = Math.max(peak, a);
    lastWheel = now;
    prevAbs = a;
    if (sign) prevSign = sign;
    if (gestureUsed) return;
    travel += dy;
    if (Math.abs(travel) < 30) return;
    gestureUsed = true;
    lastStep = now;
    step(travel > 0 ? 1 : -1);
  }, { passive: false });
  // native scrolling (scrollbar drag, Space on a link) settles back onto a scene
  let settleTimer = 0;
  window.addEventListener('scroll', () => {
    if (!pinned) return;
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      if (resizing) return;
      const s = currentScene();
      if (Math.abs(s.getBoundingClientRect().top) > 2) { scrollToScene(s); setScene(s, false); }
    }, 160);
  }, { passive: true });
  document.addEventListener('keydown', (ev) => {
    if (!pinned || introOn || filmOpen || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const t = ev.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    const onControl = t.closest && t.closest('button, a, summary');
    let d = 0;
    if (ev.repeat && window.performance.now() - lastKeyStep < 700) {
      if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '].includes(ev.key)) ev.preventDefault();
      return;
    }
    if (ev.key === 'PageDown' || ev.key === 'ArrowDown') d = 1;
    else if (ev.key === 'PageUp' || ev.key === 'ArrowUp') d = -1;
    else if (ev.key === ' ' && !onControl) d = ev.shiftKey ? -1 : 1;
    if (!d) return;
    ev.preventDefault();
    lastKeyStep = window.performance.now();
    step(d);
  });

  /* ---------- Phones: each scene is fitted to one screen ---------- */
  // In the paged layout a scene taller than the screen scrolls inside its layer, and a swipe then moves its content
  // instead of turning the page (owner, on his phone: chapter 04 would not switch). So a scene that does not fit is
  // set tighter, step by step, until it does (site.css .fit-1..4): tighter type and spacing; then its drawing gives
  // up height (--mini-h, down to a floor); then its small print goes and the drawing takes back what that frees; then
  // tighter still; last, the drawing goes. What still does not fit after that scrolls, as before.
  const fitScenes = scenes.filter((s) => !s.classList.contains('hero'));
  function fitPaged() {
    fitScenes.forEach((s) => { s.classList.remove('fit-1', 'fit-2', 'fit-3', 'fit-4'); s.style.removeProperty('--mini-h'); });
    if (!paged) return;
    root.style.setProperty('--work-shift', '0px');           // (alignWork sets it again afterwards)
    fitScenes.forEach((s) => {
      const l = layerOf(s);
      const over = () => l.scrollHeight - l.clientHeight;
      const m = s.querySelector('.mini:not(.pcam)');
      // the drawing gives up what is over, down to a floor; true if the scene then fits
      const shrink = (floor) => {
        if (!m) return over() <= 0;
        s.style.removeProperty('--mini-h');
        const o = over();
        if (o <= 0) return true;
        s.style.setProperty('--mini-h', Math.max(floor, m.offsetHeight - o).toFixed(0) + 'px');
        return over() <= 0;
      };
      if (over() <= 0) return;
      s.classList.add('fit-1');
      if (over() <= 0 || shrink(132)) return;
      s.classList.add('fit-2');
      if (shrink(112)) return;
      s.classList.add('fit-3');
      if (shrink(96)) return;
      s.classList.add('fit-4');
      s.style.removeProperty('--mini-h');
    });
  }

  /* ---------- Layout mode: pin scenes when every scene fits on one screen ---------- */
  function fitsPinned() {
    if (reduced || !finePointer.matches || window.innerWidth < 1024 || window.innerHeight < 560) return false;
    const room = window.innerHeight - (shortQuery.matches ? 136 : 184);
    return scenes.every((s) => {
      let h = 0;
      for (const c of s.querySelector('.layer').children) {
        if (c.classList.contains('foot') || c.offsetParent === null) continue;
        h = Math.max(h, c.getBoundingClientRect().height);
      }
      return h <= room;
    });
  }
  // The four work chapters share one top: each column starts where the tallest of them, centred, would start, so the
  // number and the heading stay in the same place from chapter to chapter. The depth move grows from that corner, so
  // they do not slide in either.
  const workScenes = scenes.filter((s) => s.classList.contains('work'));
  function alignWork() {
    if (!(pinned || paged) || !workScenes.length) { root.style.removeProperty('--work-shift'); root.style.removeProperty('--work-y'); return; }
    const l = layerOf(workScenes[0]);
    const cs = getComputedStyle(l);
    const top = parseFloat(cs.paddingTop);
    const room = l.clientHeight - top - parseFloat(cs.paddingBottom);
    const tallest = Math.max(...workScenes.map((s) => s.querySelector('.col').offsetHeight));
    const shift = Math.max(0, Math.round((room - tallest) / 2));
    root.style.setProperty('--work-shift', shift + 'px');
    root.style.setProperty('--work-y', top + shift + 'px');
  }
  // anchor: put the current scene back in place afterwards (after a resize, or when the layout switches); the first
  // call on load does not (the page is where it should be; on a phone, measuring the hero that early could send the
  // page a screen down: Chrome on iOS, seen with ?debug)
  function setMode(anchor) {
    const want = fitsPinned();
    const wantPaged = !want && !reduced && coarse.matches && window.innerWidth < 1024;
    const switched = want !== pinned || wantPaged !== paged;
    if (switched) {
      landGlide();   // the hero title is about to move
      // switch without animating every layer between the two layouts
      root.classList.add('mode-switch');
      pinned = want;
      paged = wantPaged;
      root.classList.toggle('pinned', pinned);
      root.classList.toggle('paged', paged);
      scenes.forEach((s) => { s.classList.remove('is-active', 'is-live'); layerOf(s).getAnimations().forEach((a) => a.cancel()); });
      if (pinned || paged) scenes.forEach((s) => s.classList.add('is-in'));
      scenes.forEach((s) => { if (s.classList.contains('is-in')) playHeads(s, null); });
      if (active && (pinned || paged)) active.classList.add('is-active', 'is-live');
      if (paged) runMinisOf(active);
      if (pcam) { if (paged && active) camTo(active, true); else { pcam.box.classList.remove('on', 'run'); pcam.shown = false; } }
      void root.offsetHeight;
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => root.classList.remove('mode-switch')));
    }
    fitPaged();
    sizeMiniLabels();
    sizeBackdropLabels();
    alignWork();
    frameHero();
    trimNames();
    if (active && (anchor || switched)) scrollToScene(active);
    if (paged && pcam && pcam.shown && active) camTo(active, true);   // (the drawing's place may have changed)
    thumbPlaced = false;
    placeThumb();
  }
  let resizeTimer = 0;
  let resizeWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth > 720) openMenu(false);
    // mobile browser bars change the height while scrolling; only a real resize re-anchors
    if (window.innerWidth < 1024 && window.innerWidth === resizeWidth) {
      requestFrame();
      // (in the paged layout the screen's height is what every scene is fitted to: fit again once it has settled)
      if (paged) { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => setMode(false), 220); }
      return;
    }
    resizeWidth = window.innerWidth;
    resizing = true;
    window.clearTimeout(settleTimer);
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      setMode(true);
      resizing = false;
      requestFrame();
    }, 150);
  });

  /* ---------- Cross-fade for language changes and flowing-layout jumps ---------- */
  let vt = null;
  let fadeTimer = 0;
  function crossfade(change) {
    if (reduced) { change(); return; }
    if (document.startViewTransition) {
      if (vt) { try { vt.skipTransition(); } catch (e) { /* already done */ } }
      const t = document.startViewTransition(change);
      vt = t;
      t.finished.catch(() => {}).then(() => { if (vt === t) vt = null; });
      return;
    }
    document.body.classList.add('swapping');
    window.clearTimeout(fadeTimer);
    fadeTimer = window.setTimeout(() => {
      change();
      window.requestAnimationFrame(() => document.body.classList.remove('swapping'));
    }, 300);
  }

  function sceneOf(id) {
    const t = id && document.getElementById(id);
    if (!t) return null;
    return t.closest('.scene') || t.querySelector('.scene');
  }
  function hashId() {
    const raw = window.location.hash.slice(1);
    try { return decodeURIComponent(raw); } catch (e) { return raw; }
  }

  function go(id, push) {
    const scene = sceneOf(id);
    if (!scene) return;
    if (push) {
      const url = id === 'top' ? window.location.pathname + window.location.search : '#' + id;
      history.pushState(null, '', url);
    }
    const target = document.getElementById(id);
    const stacked = pinned || paged;
    const jump = () => {
      scrollToScene(scene);
      if (!stacked && target && target !== scene && !target.contains(scene)) {
        window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 110, behavior: 'instant' });
        held = { scene, y: window.scrollY };
      }
      if (!stacked) reveal(scene, false);
      setScene(scene, !stacked);
      exitFade();
    };
    // pinned or paged: the scene change is itself the transition
    if (stacked || scene === active) jump();
    else crossfade(jump);
    scene.setAttribute('tabindex', '-1');
    scene.focus({ preventScroll: true });
  }

  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[data-go]');
    if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
    ev.preventDefault();
    openMenu(false);
    go(a.dataset.go, true);
  });
  window.addEventListener('popstate', () => go(hashId() || 'top', false));

  // keyboard focus, find-in-page or a text fragment landing in a hidden scene brings that scene forward
  function bringForward(node) {
    if (!pinned || !node || introOn) return;
    const el = node.nodeType === 1 ? node : node.parentElement;
    const s = el && el.closest && el.closest('.scene');
    if (s && s !== active) {
      scrollToScene(s);
      setScene(s, false);
      history.replaceState(null, '', s === scenes[0] ? window.location.pathname + window.location.search : '#' + s.id);
    }
  }
  document.addEventListener('focusin', (ev) => bringForward(ev.target));
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection && window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) bringForward(sel.anchorNode);
  });

  /* ---------- Language ---------- */
  function applyLang(l) {
    root.setAttribute('data-lang', l);
    root.lang = l === 'zh' ? 'zh-CN' : 'en';
    document.title = l === 'zh' ? '郑其昌' : 'Qichang Zheng';
    langButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
    document.querySelectorAll('img[data-alt-en]').forEach((img) => {
      img.alt = l === 'zh' ? img.dataset.altZh : img.dataset.altEn;
    });
    links.setAttribute('aria-label', l === 'zh' ? '页面章节' : 'Sections');
    if (heroCard && HD) HD.setLang(heroCard, l);
    document.querySelectorAll('[data-label-en]').forEach((el) => {
      el.setAttribute('aria-label', l === 'zh' ? el.dataset.labelZh : el.dataset.labelEn);
    });
    document.querySelectorAll('.diagram .lbl[data-zh]').forEach((t) => {
      if (!t.dataset.en) t.dataset.en = t.textContent;
      t.textContent = l === 'zh' ? t.dataset.zh : t.dataset.en;
    });
    paintChapter();
    tick();
    placeThumb();
    labelHeads(l);
    kernHeads();
  }
  let pendingLang = null;
  langButtons.forEach((b) => {
    b.addEventListener('click', () => {
      const l = b.dataset.lang;
      if (l === (pendingLang || lang())) return;
      pendingLang = l;
      store.set('lang', l);
      crossfade(() => {
        if (pendingLang === l) pendingLang = null;
        // keep the reading position: the current scene's heading stays where it was
        const ref = active && active.querySelector('h1, h2:not(.sr), h3, .big');
        const before = ref ? ref.getBoundingClientRect().top : 0;
        applyLang(l);
        setMode(true);
        if (!pinned && ref) window.scrollBy(0, ref.getBoundingClientRect().top - before);
        held = active ? { scene: active, y: window.scrollY } : null;
        frame();
      });
    });
  });

  /* ---------- Small-screen menu ---------- */
  function openMenu(open, focusFirst) {
    if (!open && !nav.classList.contains('open')) return;
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    if (open && focusFirst) navLinks[0].focus();
  }
  menu.addEventListener('click', (ev) => openMenu(!nav.classList.contains('open'), ev.detail === 0));
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); menu.focus(); }
  });
  document.addEventListener('click', (ev) => { if (!nav.contains(ev.target)) openMenu(false); });
  nav.addEventListener('focusout', (ev) => { if (!nav.contains(ev.relatedTarget)) openMenu(false); });

  /* ---------- The film: one player for the whole page ---------- */
  // The cover in the hero and the button in chapter 04 open the same layer. The video file is asked for only then
  // (preload="none", its src set on first opening); it plays with sound (the click allows it). Closing (the dark
  // ground, Esc, the close button) pauses it and gives the page back where it was; while it is open the page behind
  // can be neither scrolled, stepped through nor tabbed into.
  const film = document.getElementById('film');
  const filmVideo = film && film.querySelector('video');
  const filmBehind = [nav, document.getElementById('main'), document.querySelector('.skip'), document.querySelector('.ptags')].filter(Boolean);
  let filmOpen = false;
  let filmFrom = null;
  let filmTimer = 0;
  function openFilm(from) {
    if (!film || filmOpen || introOn) return;
    filmOpen = true;
    filmFrom = from || null;
    window.clearTimeout(filmTimer);
    openMenu(false);
    if (!filmVideo.getAttribute('src')) {
      filmVideo.setAttribute('poster', filmVideo.dataset.poster);   // (asked for only now: a hidden video would fetch it on load)
      filmVideo.setAttribute('src', filmVideo.dataset.src);
    }
    film.hidden = false;
    root.classList.add('film-open');
    filmBehind.forEach((el) => { el.inert = true; });
    void film.offsetHeight;
    film.classList.add('on');
    const playing = filmVideo.play();
    if (playing && playing.catch) playing.catch(() => { /* the controls are there */ });
    filmVideo.focus({ preventScroll: true });
  }
  function closeFilm() {
    if (!filmOpen) return;
    filmOpen = false;
    filmVideo.pause();
    film.classList.remove('on');
    root.classList.remove('film-open');
    filmBehind.forEach((el) => { el.inert = false; });
    filmTimer = window.setTimeout(() => { film.hidden = true; }, 300);
    if (filmFrom && filmFrom.focus) filmFrom.focus({ preventScroll: true });
  }
  if (film) {
    document.querySelectorAll('[data-film]').forEach((b) => b.addEventListener('click', () => openFilm(b)));
    film.addEventListener('click', (ev) => { if (ev.target === film || ev.target.closest('.film-close')) closeFilm(); });
    document.addEventListener('keydown', (ev) => {
      if (filmOpen && ev.key === 'Escape') { ev.preventDefault(); closeFilm(); }
    }, true);
  }

  /* ---------- The film's cover draws itself (hero-draw.js, by the film's maker; gen.py puts it ahead of this file) ---------- */
  // Once per page load: when the hero is the current scene and the intro has landed the name (or, with no intro, as
  // the hero has arrived). Coming back to the hero later finds it drawn and quietly alive; it is not drawn again.
  const heroCard = document.querySelector('.film-card.hd');
  const HD = window.HeroDraw;
  let heroDrawn = false;
  if (heroCard && HD) HD.mount(heroCard, { lang: lang(), autoplay: false });
  function drawHero(ms) {
    if (heroDrawn || !heroCard || !HD) return;
    heroDrawn = true;
    window.setTimeout(() => HD.play(heroCard), ms || 0);
  }

  /* ---------- Shanghai local time ---------- */
  const clock = document.querySelector('.clock');
  const time = clock && clock.querySelector('.time');
  function tick() {
    if (!time) return;
    try {
      time.textContent = new Intl.DateTimeFormat(lang() === 'zh' ? 'zh-CN' : 'en-GB', {
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai',
      }).format(new Date());
      clock.hidden = false;
    } catch (e) { clock.hidden = true; }
  }
  window.setInterval(tick, 30000);

  /* ---------- Reduced motion can change at runtime ---------- */
  const onRm = () => {
    reduced = rmQuery.matches;
    if (reduced) {
      scenes.forEach((s) => s.classList.add('is-in'));
      lines.forEach(clearFade);
      root.classList.add('drawn', 'settled');
    }
    setMode(true);
    requestFrame();
    wakeShakes();
  };
  if (rmQuery.addEventListener) rmQuery.addEventListener('change', onRm);

  /* ---------- Intro: a few greetings, then "我是郑其昌"; the name travels into the hero ---------- */
  const introEl = document.querySelector('.intro');
  let introOn = root.classList.contains('intro-on') && Boolean(introEl) && canAnimate();
  let introNext = null;
  let introWheel = 0;
  // while the intro plays, input does not scroll the page: it moves the intro straight to the name
  function introInput(ev) {
    if (!introOn) {
      // the rest of a flick that skipped the intro is not a new gesture
      if (ev.type === 'wheel' && window.performance.now() - introWheel < 450) {
        introWheel = window.performance.now();
        if (ev.cancelable) ev.preventDefault();
        ev.stopImmediatePropagation();
      }
      return;
    }
    if (ev.type === 'wheel') introWheel = window.performance.now();
    if (ev.type === 'keydown' && ['Tab', 'Shift', 'Alt', 'Control', 'Meta'].includes(ev.key)) return;
    if (ev.cancelable) ev.preventDefault();
    ev.stopImmediatePropagation();
    if (introNext) introNext();
  }
  ['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach((t) => window.addEventListener(t, introInput, { capture: true, passive: false }));

  // each intro word travels in a straight line onto the same word of the hero title,
  // slow at both ends and quicker in the middle (the owner's call: no corner in the path)
  let gliding = false;
  const GLIDE_MS = 1300;
  const NEAR_MS = 450;   // how long before the name lands the drawing starts (owner, 2026-12-01: it came a little late)
  const textRange = document.createRange();
  function textBox(el) { textRange.selectNodeContents(el); return textRange.getBoundingClientRect(); }
  // an empty inline-block sits with its bottom on the line's baseline
  function baseline(el) {
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;';
    el.appendChild(probe);
    const y = probe.getBoundingClientRect().top;
    probe.remove();
    return y;
  }
  function glide(from, to, delay, onEnd) {
    let last = null;
    // a name that lands on two lines: the second word sets off a little later, so it passes under
    // the first instead of through it; on one line both words travel together
    const tops = to.map((t) => t.getBoundingClientRect().top);
    const stagger = tops.length > 1 && Math.abs(tops[1] - tops[0]) > 4 ? 140 : 0;
    from.forEach((w, i) => {
      const target = to[i];
      if (!target) return;
      // land the letters, not the boxes: the typed line and the hero title have different line heights,
      // so their boxes hold the glyphs at different depths (matching boxes left the name ~8px low,
      // and it jumped up when the real title took over)
      const a = w.getBoundingClientRect();
      const at = textBox(w);
      const bt = textBox(target);
      const k = at.width ? bt.width / at.width : 1;
      const dx = bt.left - a.left - (at.left - a.left) * k;   // the word scales about its top-left corner
      const dy = baseline(target) - a.top - (baseline(w) - a.top) * k;   // baseline onto baseline
      last = w.animate(
        [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(' + k + ')' }],
        { duration: GLIDE_MS, delay: delay + i * stagger, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' }
      );
    });
    gliding = true;
    const end = () => { gliding = false; onEnd(); };
    if (last) last.finished.then(end, end);
    else window.setTimeout(end, GLIDE_MS + 200);
  }
  // the hero title must be on screen for the glide to mean anything (a scroll leak or a text-fragment link)
  function canGlide(targets) {
    if (window.scrollY > 2 || active !== scenes[0] || !targets.length) return false;
    const r = targets[0].getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  }
  // a layout change mid-glide (a resize, a rotation, the pinned layout switching on or off) would land the name on
  // stale coordinates: land it now. Only the finite animations: the caret blinks forever and finish() throws on it,
  // which used to stop the loop before it reached the glide
  function landGlide() {
    if (!introOn || !gliding) return;
    introEl.getAnimations({ subtree: true }).forEach((a) => {
      if (a.effect && a.effect.getComputedTiming().endTime !== Infinity) a.finish();
    });
  }
  window.addEventListener('resize', landGlide);

  // three lines typed out; then everything but the name leaves and the name travels (and grows)
  // into the hero title
  function playTypeIntro(onMove, onDone, onNear) {
    const zh = lang() === 'zh';
    const block = introEl.querySelector('.typer');
    const rows = Array.from(block.querySelectorAll('.ty'));
    // line 1 is split so the name can be handed over word by word
    const first = zh ? [['pre', '你好，我是'], ['w', '郑其昌']] : [['pre', 'Hi, I’m'], ['sp', ' '], ['w', 'Qichang'], ['sp', ' '], ['w', 'Zheng']];
    // lines 2 and 3; 'hl' parts are set in the drawing's blue
    const rest = zh
      ? [[['', '一名 '], ['hl', 'Agent 工程师']], [['', '欢迎来到我的主页']]]
      : [[['', 'An '], ['hl', 'AI agent engineer']], [['', 'Welcome to my homepage']]];
    const perChar = zh ? 80 : 38;
    const chars = [];
    const addChars = (parent, text, r) => Array.from(text).forEach((ch) => {
      const c = document.createElement('span');
      c.className = 'c';
      c.textContent = ch;
      parent.appendChild(c);
      chars.push({ r, el: c });
    });
    // every character is laid out from the start (invisible), so nothing shifts while it types
    rows.forEach((row) => { row.textContent = ''; });
    let nm = null;
    first.forEach(([kind, text]) => {
      if (kind === 'sp') { addChars(nm || rows[0], text, 0); return; }
      if (kind === 'pre') { const pre = document.createElement('span'); pre.className = 'pre'; rows[0].appendChild(pre); addChars(pre, text, 0); return; }
      if (!nm) { nm = document.createElement('span'); nm.className = 'nm'; rows[0].appendChild(nm); }
      const w = document.createElement('span');
      w.className = 'w';
      nm.appendChild(w);
      addChars(w, text, 0);
    });
    rest.forEach((parts, k) => parts.forEach(([kind, text]) => {
      let parent = rows[k + 1];
      if (kind === 'hl') { parent = document.createElement('span'); parent.className = 'hl'; rows[k + 1].appendChild(parent); }
      addChars(parent, text, k + 1);
    }));
    const caret = document.createElement('span');
    caret.className = 'caret';
    rows[0].insertBefore(caret, rows[0].firstChild);
    block.classList.add('typing');
    const timers = [];
    let i = 0;
    let typed = false;
    let moving = false;
    function tick() {
      if (i >= chars.length) { finish(); return; }
      const c = chars[i];
      c.el.classList.add('on');
      c.el.after(caret);
      i += 1;
      const next = chars[i];
      let d = perChar;
      if (next && next.r !== c.r) d = 380;                         // a breath at the end of each line
      else if ('，,'.includes(c.el.textContent)) d = perChar * 3;
      timers.push(window.setTimeout(tick, d));
    }
    function finish(hold) {
      if (typed) return;
      typed = true;
      timers.forEach((x) => window.clearTimeout(x));
      chars.forEach((c) => c.el.classList.add('on'));
      chars[chars.length - 1].el.after(caret);
      block.classList.remove('typing');
      // (owner, 2026-12-01: a shorter wait between the last typed letter and the name setting off: 750 -> 480 here,
      // and the name leaves 300 ms into the lines' fade instead of 380)
      timers.push(window.setTimeout(move, hold == null ? 480 : hold));
    }
    function move() {
      if (moving) return;
      moving = true;
      timers.forEach((x) => window.clearTimeout(x));
      onMove();
      // everything but the name fades away, slowly enough to be seen leaving (at 420 ms, mostly gone in the first
      // 200, it read as a blink): the caret goes first, then the lines, softening as they go; the name sets off
      // once they are half gone
      caret.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
      [rows[0].querySelector('.pre'), rows[1], rows[2]].forEach((el) => el.animate(
        [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(3px)' }],
        { duration: 820, easing: 'cubic-bezier(.4, 0, .25, 1)', fill: 'forwards' }
      ));
      const from = Array.from(rows[0].querySelectorAll('.w'));
      const to = Array.from(document.querySelectorAll('#name > ' + (zh ? '.zh' : '.en') + ' .w'));
      // a page that moved behind the curtain anyway (a phone's touch scroll that could not be stopped) goes back to
      // the hero first, so the name still lands on it
      toTop();
      if (!canGlide(to)) {
        introEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.4, 0, .25, 1)', fill: 'forwards' }).finished.then(onDone, onDone);
        return;
      }
      introEl.querySelector('.curtain').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, delay: 380, easing: 'ease', fill: 'forwards' });
      glide(from, to, 300, onDone);
      // the drawing starts a little before the name lands (the curtain is all but gone by then)
      if (onNear) window.setTimeout(onNear, 300 + GLIDE_MS - NEAR_MS);
    }
    timers.push(window.setTimeout(tick, 350));
    introNext = () => { if (!typed) finish(300); else move(); };  // input completes the lines and moves on
  }

  /* ---------- First paint ---------- */
  root.setAttribute('data-dir', 'down');
  applyLang(lang());
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { heads.forEach((x) => { x.kerned = false; }); kernHeads(); frameHero(); });
  }
  if (pinned) scenes.forEach((s) => s.classList.add('is-in'));
  const start = sceneOf(hashId());
  function land() {
    if (!start) return;
    scrollToScene(start);
    const t = document.getElementById(hashId());
    if (!pinned && t && t !== start && !t.contains(start)) {
      window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 110, behavior: 'instant' });
      held = { scene: start, y: window.scrollY };
    }
  }
  if (start) land();
  else window.scrollTo(0, 0);
  // the browser's own jump to #fragment can arrive after this script; land again unless the visitor has moved
  let touched = false;
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((t) => window.addEventListener(t, () => { touched = true; }, { once: true, passive: true }));
  window.addEventListener('load', () => { if (start && !touched) { land(); frame(); exitFade(); } });
  const first = start || currentScene();
  setScene(first, true);
  setMode();
  if (!(introOn && first === scenes[0])) {
    introOn = false;
    root.classList.remove('intro-on');
  }
  // while the intro runs, the page behind the curtain can be neither clicked nor tabbed into
  const behind = [nav, document.getElementById('main'), document.querySelector('.skip'), document.querySelector('.ptags')].filter(Boolean);
  const setBehind = (on) => behind.forEach((el) => { el.inert = on; });
  /* ---------- First paint: the drawing is sketched in, as if drawn live ---------- */
  // Every part of the drawing is drawn at the same time, the platform and the Agent Team alike (owner: not left to
  // right, no order between the two panels, many parts at once, and slowly): each line and box is traced by its own
  // pen (a bright dot at its tip on the longer strokes), the frames and boxes first, what sits inside them a moment
  // later, the connecting lines last; each start is nudged a little, like more than one hand. A box's label and fill
  // arrive once it is closed. Returns when the last stroke ends (s after the drawing starts); the page settles only
  // after that (settleLater).
  const PEN_SPEED = 240;        // drawing units per second along a stroke
  const PEN_EASE = 'cubic-bezier(.4, .1, .35, 1)';
  // ordered (the first screen): the eye can follow, and it is the side index's own order. North Agent Cloud, North
  // Sandbox and North Firewall are drawn one after another along the road, which ends at the Internet; then the Agent
  // Team (its frame, the person and the cloud); last the three threads from the cloud to what the team built: under
  // 5 s in all. Each block's name comes in as its frame closes, and its number in the side index lights for a moment.
  // The Agent Team is drawn first, its threads then grow up to the three products, and those are drawn together at
  // the threads' ends: the team is what builds them (owner, 2026-11-27; one block after another was too slow, all
  // four at once too fast)
  // (owner, later the same day: still slow; the whole framework, the team and the three empty frames, is drawn at once,
  // the threads grow as it closes, and the build that follows is what shows the team driving the development)
  // (owner, 2026-12-01: the framework is drawn a little slower, 1.6 s from the first stroke to the page settling instead
  // of 1.4: every time of the first screen's drawing times HERO_PACE. The pieces the team then delivers are drawn at the
  // same pace: site.css .pc.on, gen.py BUILD)
  const HERO_PACE = 1.165;
  const PHASE = { team: 0, built: 0.7 * HERO_PACE, nac: 0, sbx: 0, fw: 0 };
  const THREAD_GROW = 0.9 * HERO_PACE;
  function phaseOf(el) {
    const grp = el.closest('.grp');
    const c = grp ? grp.classList : null;
    if (!c) return 'nac';
    if (c.contains('g-built')) return 'built';
    if (c.contains('g-team')) return 'team';
    if (c.contains('g-fw')) return 'fw';
    if (c.contains('g-sbx') && !c.contains('g-nac')) return 'sbx';
    return 'nac';
  }
  let pings = [];
  function sketch(svg, t0, ordered) {
    if (!svg || !svg.getBoundingClientRect().width) return 0;
    // (the product panels' frames are .draw too, from gen.py, so they are hidden from the very first paint)
    const items = Array.from(svg.querySelectorAll('.draw')).map((el, i) => {
      const b = el.getBBox();
      const grp = el.closest('.grp');
      const inner = el.classList.contains('slot') || el.classList.contains('agent') ||
        (!el.classList.contains('tint') && Boolean(grp && grp.querySelector('.tint')) && !grp.classList.contains('g-team'));
      const tier = el.classList.contains('bound') ? 0 : el.classList.contains('e') ? 1.0 : inner ? 0.6 : 0.15;
      return { el, b, len: el.getTotalLength(), tier, jitter: ((i * 37) % 11) / 11 * 0.22, phase: phaseOf(el) };
    });
    let end = t0;
    items.forEach((it) => {
      const bound = it.el.classList.contains('bound');
      let dur = bound ? 3.2 : Math.min(2.2, Math.max(1.2, it.len / PEN_SPEED));
      let t = t0 + it.tier + it.jitter;
      if (ordered) {
        dur = HERO_PACE * (bound ? 0.8 : it.phase === 'built' ? 0.75 : Math.min(0.7, Math.max(0.45, it.len / (PEN_SPEED * 2))));
        // within a block: its frame first, then its picture, the road through it last
        const tier = bound || it.phase === 'built' ? 0 : it.el.classList.contains('e') ? 0.4 : 0.22;
        t = t0 + PHASE[it.phase] + HERO_PACE * (tier + it.jitter * (it.phase === 'built' ? 1.6 : 0.7));
      }
      it.t = t;
      it.end = t + dur;
      it.el.style.setProperty('--dd', t.toFixed(3) + 's');
      it.el.style.setProperty('--dur', dur.toFixed(3) + 's');
      it.el.style.setProperty('--pen', PEN_EASE);
      it.el.style.setProperty('--fd', (t + dur * 0.8).toFixed(3) + 's');
      if (bound) it.el.style.setProperty('--ld', t.toFixed(3) + 's');
      if (it.len >= 300) {
        const pen = document.createElementNS(it.el.namespaceURI, 'path');
        pen.setAttribute('d', it.el.getAttribute('d'));
        pen.setAttribute('pathLength', '1');
        pen.setAttribute('class', 'pen');
        pen.style.animationDelay = t.toFixed(3) + 's';
        pen.style.animationDuration = dur.toFixed(3) + 's';
        pen.style.animationTimingFunction = PEN_EASE;
        it.el.after(pen);
      }
      // (the pieces the team will deliver are not drawn now: the drawing is down when the frames are)
      if (!(build.state === 'armed' && it.el.closest('.pc'))) end = Math.max(end, it.end);
    });
    // labels, the Tracing bars and the pool's lights: when the box they sit in is closed (the smallest one around
    // them); dashed lines with the connecting lines
    const boxes = items.filter((it) => !it.el.classList.contains('e') || it.el.classList.contains('bound'));
    svg.querySelectorAll('.lbl, .dash:not(.bound), .span, .leds, .acct-name').forEach((el) => {
      let when = t0 + 1.8;
      if (ordered && el.classList.contains('e')) when = t0 + PHASE[phaseOf(el)] + (phaseOf(el) === 'built' ? -0.1 : 0.4 * HERO_PACE);
      if (ordered && el.classList.contains('end')) when = t0 + PHASE.fw + 1.5 * HERO_PACE;   // (where the road leads: named once the road is there)
      if (!el.classList.contains('e')) {
        const b = el.getBBox();
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        let best = null;
        boxes.forEach((it) => {
          const r = it.b;
          if (cx < r.x || cx > r.x + r.width || cy < r.y || cy > r.y + r.height) return;
          if (!best || r.width * r.height < best.b.width * best.b.height) best = it;
        });
        if (best) when = best.el.classList.contains('bound') ? (ordered ? best.end : t0 + 1.5) : best.end;
      }
      el.style.setProperty('--ld', (when + 0.05).toFixed(3) + 's');
    });
    // each thread's dot lands as its thread arrives; a block's name comes in as its frame closes, and so do the person
    // and the cloud; the side index answers
    svg.querySelectorAll('.bdot').forEach((dot) => {
      const prev = dot.previousElementSibling;
      const it = items.find((x) => x.el === prev);
      if (it) dot.style.setProperty('--ld', (it.end - 0.1).toFixed(3) + 's');
      else if (prev && prev.style.getPropertyValue('--ld')) dot.style.setProperty('--ld', (parseFloat(prev.style.getPropertyValue('--ld')) + THREAD_GROW).toFixed(3) + 's');
    });
    // (the threads are revealed from the team upwards: site.css .g-built)
    if (ordered) svg.querySelectorAll('.g-built').forEach((g) => { g.style.setProperty('--bd', (t0 + PHASE.built).toFixed(3) + 's'); g.style.setProperty('--bt', THREAD_GROW + 's'); });
    pings = [];
    svg.querySelectorAll('.pname, .fade').forEach((el) => {
      const key = (Array.from(el.closest('.grp').classList).find((c) => /^g-/.test(c)) || '').slice(2);
      const it = items.find((x) => x.el === svg.querySelector('.grp.pf.g-' + key + ' .bound'));
      if (!it) return;
      el.style.setProperty('--ld', (it.end - (el.classList.contains('fade') ? 0.45 : 0.2)).toFixed(3) + 's');
      const a = ordered && el.classList.contains('pname') && ptags && ptags.querySelector('a[data-g="' + key + '"]');
      if (a) pings.push([it.end, a.dataset.go]);
    });
    return end;
  }
  let penEnd = 0;
  let drawnAt = 0;
  function markDrawn() {
    drawnAt = window.performance.now();
    root.classList.add('drawn');
    pings.forEach(([at, id]) => {
      const a = navLinks.find((x) => x.dataset.go === id);
      if (!a) return;
      window.setTimeout(() => a.classList.add('ping'), at * 1000);
      window.setTimeout(() => a.classList.remove('ping'), at * 1000 + 550);
    });
    pings = [];
  }
  // the loops start (settled) only once the last stroke is down
  function settleLater(ms) {
    const wait = Math.max(ms, drawnAt + penEnd * 1000 + 400 - window.performance.now());
    window.setTimeout(() => {
      root.classList.add('settled');
      document.querySelectorAll('.diagram .pen').forEach((p) => p.remove());
      navLinks.forEach((a) => a.classList.remove('ping'));   // (the drawing is down: the side index is as the first screen has it)
      if (root.getAttribute('data-scene') === 'hero') heroStart(build.state === 'armed' ? 100 : 1200);   // (the first bead leaves as the frames close)
    }, wait);
  }
  function sketchAll(t0, ordered) {
    if (!canAnimate()) return;
    if (ordered) buildArm();   // (the first screen: the products come in as frames, the team then fills them)
    penEnd = sketch(drawing, t0, ordered);
  }
  function toTop() {
    if (window.scrollY <= 2 && active === scenes[0]) return;
    window.scrollTo(0, 0);
    setScene(scenes[0], true);
  }
  function introDone() {
    // the intro always hands over to the hero: if anything moved the page while it played, it goes back to the top
    toTop();
    introOn = false;
    setBehind(false);
    root.classList.remove('intro-on', 'intro-out', 'intro-run');
    introEl.remove();
    const alt = document.querySelector('#name .alt');
    if (alt && canAnimate()) alt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: EASE });
    heroDraw();
  }
  // the drawing is drawn as the name comes in to land (on narrow screens the film's cover is); once
  let heroSketched = false;
  function heroDraw() {
    if (heroSketched) return;
    heroSketched = true;
    sketchAll(0, true);
    markDrawn();
    settleLater(600);
    drawHero(0);
  }
  if (reduced) {
    scenes.forEach((s) => s.classList.add('is-in'));
    root.classList.add('drawn', 'settled');
  } else if (introOn) {
    root.classList.add('intro-run');
    setBehind(true);
    first.classList.add('is-in');
    // the rest of the hero arrives while the name moves; the drawing waits for the name to land (introDone)
    const onMove = () => { root.classList.add('intro-out'); };
    playTypeIntro(onMove, introDone, () => { if (introOn && active === scenes[0] && window.scrollY <= 2) heroDraw(); });
  } else {
    if (pinned) zoomIn(first, 0.96, 150, 1200);
    else reveal(first, true, 150);
    // the hero draws its products one after another; a page opened on a chapter sketches the drawing in at once
    const hero = first === scenes[0];
    sketchAll(hero ? 0.5 : 0.15, hero);
    if (hero) drawHero(pinned ? 900 : 700);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => { markDrawn(); settleLater(hero ? 600 : 3600); }));
  }
  exitFade();
})();
