// ============================================================
// みんなで育てる「バーチャルの森・流域」（SVG）
//   記録1件ごとに、感覚の種類に応じたものが増える（content.js の SENSES）。
//   見た→鳥／聞いた→風／さわった→木／におい・味→花／疑問・気づき→芽（反応が集まると若木に）
//   件数が増えるほど、荒地が緑になり、川の水が増え、生き物が現れる。
//   一度描いたものは消さずに足していく（アニメーションが途切れないように）。
// ============================================================
window.Forest = (function () {
  const C = window.CONTENT;
  const W = 1600, H = 900, HORIZON = 430;
  const NS = 'http://www.w3.org/2000/svg';
  let wrap, svg, gBack, gRiver, gLand, gAir, gLife, bubbles, legend;
  let riverPts = [];
  const items = {};     // id -> { g, inner, sense, rarity }
  const lifeShown = {};
  const h = U.hash;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }

  const RIVER_D = 'M930 430 C 900 480, 1010 520, 960 580 S 760 650, 790 730 S 1010 820, 900 900';

  function init(w) {
    wrap = w;
    wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" class="forest">
      <defs>
        <linearGradient id="fsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE0E6"/><stop offset="1" stop-color="#EFF5F5"/></linearGradient>
        <linearGradient id="fwater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6AB4C4"/><stop offset="1" stop-color="#1E5081"/></linearGradient>
      </defs></svg>
      <div class="fbubbles"></div><div class="flegend"></div><div class="ftitle"></div>`;
    svg = wrap.querySelector('svg');
    bubbles = wrap.querySelector('.fbubbles');
    legend = wrap.querySelector('.flegend');
    gBack = el('g', {}, svg);
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#fsky)' }, gBack);
    el('circle', { cx: 1380, cy: 120, r: 46, fill: '#E6EA8D', opacity: 0.9 }, gBack);
    // 遠い山・近い山（どこかの山を写したものではない、なだらかな稜線）
    el('path', { d: 'M0 360 L120 300 L260 330 L420 250 L560 300 L700 220 L860 300 L1000 260 L1160 320 L1320 240 L1480 300 L1600 270 V460 H0 Z', fill: '#9DBFB8' }, gBack);
    el('path', { d: 'M0 420 C 200 360, 380 400, 560 380 S 900 340, 1100 390 S 1400 360, 1600 400 V480 H0 Z', fill: '#6E9E90', class: 'hill' }, gBack);
    // 地面（色は件数で荒地→緑に変わる）
    el('path', { d: `M0 ${HORIZON} C 400 410, 1200 450, 1600 ${HORIZON} V${H} H0 Z`, fill: '#B9A37F', class: 'ground' }, gBack);
    gRiver = el('g', {}, svg);
    el('path', { d: RIVER_D, class: 'riverbed', fill: 'none', stroke: '#8C7A5E', 'stroke-width': 30, 'stroke-linecap': 'round', opacity: 0.5 }, gRiver);
    el('path', { d: RIVER_D, class: 'water', fill: 'none', stroke: 'url(#fwater)', 'stroke-width': 4, 'stroke-linecap': 'round' }, gRiver);
    el('path', { d: RIVER_D, class: 'flow', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2, 'stroke-dasharray': '14 40', opacity: 0 }, gRiver);
    gLand = el('g', {}, svg);
    gLife = el('g', {}, svg);
    gAir = el('g', {}, svg);
    // 川の中心線を点にしておく（木や花が川に入らないように）
    const path = gRiver.querySelector('.water');
    const len = path.getTotalLength();
    for (let i = 0; i <= 120; i++) { const p = path.getPointAtLength(len * i / 120); riverPts.push([p.x, p.y]); }
  }

  function riverX(y) {
    let best = riverPts[0];
    riverPts.forEach((p) => { if (Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p; });
    return best[0];
  }
  function lerpColor(a, b, t) {
    const pa = a.match(/\w\w/g).map((x) => parseInt(x, 16)), pb = b.match(/\w\w/g).map((x) => parseInt(x, 16));
    return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }

  // 地面の上の位置（奥ほど小さい）。川を避ける
  function landPos(id, riverW) {
    const y = HORIZON + 40 + Math.pow(h(id, 11), 0.75) * (H - HORIZON - 70);
    const sc = 0.45 + (y - HORIZON) / (H - HORIZON) * 0.9;
    let x = 40 + h(id, 12) * (W - 80);
    // 川の中心線のどこからも gap 以上離れるまで、横にずらす（川は S 字なので全区間で測る）
    const gap = riverW / 2 + 90 * sc;
    const dir = h(id, 13) < 0.5 ? -1 : 1;
    for (let k = 0; k < 12; k++) {
      let d = 1e9;
      riverPts.forEach((p) => { d = Math.min(d, Math.hypot(p[0] - x, (p[1] - y) * 1.6)); });
      if (d >= gap) break;
      x += dir * 40;
    }
    return { x: Math.max(20, Math.min(W - 20, x)), y, sc };
  }

  const LEAF = ['#2F7D5B', '#3E8E5E', '#1B5D52', '#5A9E4B', '#4C8C6A'];
  const PETAL = ['#E58FB0', '#F2D16B', '#FFFFFF', '#B79AE0', '#F29E6B'];

  function makeItem(p, riverW) {
    const id = p.id;
    const s = p.sense;
    const outer = el('g', { 'data-fid': id });
    let inner;
    if (s === 'see') { // 鳥：空を横切って飛び続ける
      const y = 60 + h(id, 21) * (HORIZON - 160), dur = 28 + h(id, 22) * 30, delay = -h(id, 23) * dur;
      const fly = el('g', { class: 'fly', style: `animation-duration:${dur}s;animation-delay:${delay}s` }, outer);
      const bob = el('g', { class: 'bob', transform: `translate(0 ${y})`, style: `animation-delay:${-h(id, 24) * 3}s` }, fly);
      inner = el('g', {}, bob);
      const sc = 1.6 + h(id, 25) * 1.1;
      const wing = el('g', { class: 'flap', style: `animation-delay:${-h(id, 26)}s` }, inner);
      el('path', { d: `M${-14 * sc} 0 Q ${-7 * sc} ${-9 * sc} 0 0 Q ${7 * sc} ${-9 * sc} ${14 * sc} 0`, fill: 'none', stroke: '#1E3A4A', 'stroke-width': 4.5, 'stroke-linecap': 'round' }, wing);
      gAir.appendChild(outer);
    } else if (s === 'hear') { // 風：うねる線が流れる
      const y = 150 + h(id, 31) * 420, x = h(id, 32) * (W - 300);
      outer.setAttribute('transform', `translate(${x} ${y})`);
      inner = el('g', { class: 'drift', style: `animation-delay:${-h(id, 33) * 12}s` }, outer);
      el('path', { d: 'M0 0 c 50 -26 100 26 150 0 s 100 -26 150 0', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 4, 'stroke-linecap': 'round', class: 'wind', style: `animation-delay:${-h(id, 34) * 4}s` }, inner);
      el('path', { d: 'M40 30 c 40 -18 80 18 120 0', fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2.5, 'stroke-linecap': 'round', class: 'wind', style: `animation-delay:${-h(id, 35) * 4}s` }, inner);
      el('ellipse', { cx: 300, cy: 0, rx: 7, ry: 3.5, fill: LEAF[Math.floor(h(id, 36) * 5)], class: 'leaf' }, inner);
      gAir.appendChild(outer);
    } else {
      const pos = landPos(id, riverW);
      outer.setAttribute('transform', `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)}) scale(${pos.sc.toFixed(3)})`);
      outer.dataset.y = pos.y;
      const size = el('g', { class: 'size' }, outer);
      inner = el('g', { class: 'grow' }, size);
      const body = el('g', { class: s === 'touch' ? 'sway' : '', style: `animation-delay:${-h(id, 41) * 5}s` }, inner);
      if (s === 'touch') { // 木
        const tall = 70 + h(id, 42) * 50, c = LEAF[Math.floor(h(id, 43) * 5)];
        el('rect', { x: -5, y: -tall, width: 10, height: tall, rx: 3, fill: '#6B4E32' }, body);
        if (h(id, 44) < 0.5) { // 針葉樹
          el('path', { d: `M0 ${-tall - 70} L-38 ${-tall + 10} H38 Z`, fill: c }, body);
          el('path', { d: `M0 ${-tall - 40} L-46 ${-tall + 40} H46 Z`, fill: c, opacity: 0.92 }, body);
        } else { // 広葉樹
          el('circle', { cx: 0, cy: -tall - 22, r: 40, fill: c }, body);
          el('circle', { cx: -26, cy: -tall + 2, r: 28, fill: c, opacity: 0.92 }, body);
          el('circle', { cx: 26, cy: -tall + 2, r: 28, fill: c, opacity: 0.92 }, body);
        }
      } else if (s === 'smell') { // 花
        const c = PETAL[Math.floor(h(id, 45) * 5)];
        el('path', { d: 'M0 0 Q 4 -20 0 -40', stroke: '#3E8E5E', 'stroke-width': 3, fill: 'none' }, body);
        el('ellipse', { cx: 8, cy: -18, rx: 8, ry: 4, fill: '#5A9E4B', transform: 'rotate(-30 8 -18)' }, body);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; el('circle', { cx: (Math.cos(a) * 10).toFixed(1), cy: (-44 + Math.sin(a) * 10).toFixed(1), r: 8, fill: c, stroke: 'rgba(0,0,0,.12)' }, body); }
        el('circle', { cx: 0, cy: -44, r: 6, fill: '#E6B422' }, body);
      } else { // 芽（反応が集まると若木になる）
        el('path', { d: 'M0 0 V -26', stroke: '#4C8C3A', 'stroke-width': 4, 'stroke-linecap': 'round', class: 'stem' }, body);
        el('path', { d: 'M0 -24 C -18 -40, -30 -24, -26 -16 C -18 -14, -6 -18, 0 -24 Z', fill: '#7DBA4A' }, body);
        el('path', { d: 'M0 -24 C 18 -40, 30 -24, 26 -16 C 18 -14, 6 -18, 0 -24 Z', fill: '#8FCB55' }, body);
        el('circle', { cx: 0, cy: -30, r: 5, fill: '#E6EA8D', class: 'spark' }, body);
      }
      // 奥のものから順に重ねる
      const ys = Array.from(gLand.children);
      const after = ys.find((n) => Number(n.dataset.y) > pos.y);
      gLand.insertBefore(outer, after || null);
    }
    return { g: outer, sense: s, rarity: 0 };
  }

  function setSize(it, p) {
    if (it.rarity === p.rarity) return;
    it.rarity = p.rarity;
    const sz = it.g.querySelector('.size');
    if (!sz) return;
    let k = 1 + (p.rarity - 1) * 0.18;
    if (p.sense === 'wonder' && p.rarity >= 3) k *= 1.8; // 気づきに反応が集まると若木に
    sz.setAttribute('transform', `scale(${k.toFixed(2)})`);
  }

  function update(posts) {
    if (!svg) return;
    const n = posts.length;
    const prog = Math.min(1, n / 40);
    const riverW = 4 + Math.min(1, n / 50) * 34;
    svg.querySelector('.ground').setAttribute('fill', lerpColor('B9A37F', '7FB069', prog));
    svg.querySelector('.hill').setAttribute('fill', lerpColor('8E9C86', '4F8A6E', prog));
    svg.querySelector('.water').setAttribute('stroke-width', riverW.toFixed(1));
    svg.querySelector('.flow').setAttribute('stroke-width', Math.max(1.5, riverW / 8).toFixed(1));
    svg.querySelector('.flow').setAttribute('opacity', n ? 0.7 : 0);
    svg.querySelector('.riverbed').setAttribute('stroke-width', (riverW + 26).toFixed(1));

    const keep = {};
    posts.forEach((p) => {
      keep[p.id] = true;
      if (!items[p.id]) items[p.id] = makeItem(p, riverW);
      setSize(items[p.id], p);
    });
    Object.keys(items).forEach((id) => { if (!keep[id]) { items[id].g.remove(); delete items[id]; } });

    // 生き物
    C.CREATURES.forEach(([at, emo, where], i) => {
      const k = 'c' + i;
      if (n >= at && !lifeShown[k]) lifeShown[k] = addCreature(k, emo, where, riverW);
      if (n < at && lifeShown[k]) { lifeShown[k].remove(); delete lifeShown[k]; }
    });

    // 凡例
    const cnt = {}; C.SENSE_ORDER.forEach((s) => { cnt[s] = 0; });
    posts.forEach((p) => { cnt[p.sense] = (cnt[p.sense] || 0) + 1; });
    const lg = C.SENSE_ORDER.map((s) => { const d = C.SENSES[s]; return `<div style="--c:${d.color}"><span>${d.icon}</span><b>${d.label}</b><small>→ ${d.grows}</small><em>${cnt[s]}</em></div>`; }).join('');
    if (legend._html !== lg) { legend._html = lg; legend.innerHTML = lg; }
    const tt = `<b>今日のみんなの気づきでできた森</b><span>記録 ${n}件・生き物 ${Object.keys(lifeShown).length}種</span>`;
    const ft = wrap.querySelector('.ftitle'); if (ft._html !== tt) { ft._html = tt; ft.innerHTML = tt; }
    lastPosts = posts;
  }
  let lastPosts = [];

  function addCreature(k, emo, where, riverW) {
    let x, y, size = 46, cls = 'life';
    if (where === 'river' || where === 'bank') {
      y = 560 + h(k, 51) * 300; x = riverX(y) + (where === 'bank' ? (h(k, 52) < 0.5 ? -1 : 1) * (riverW / 2 + 30) : (h(k, 53) - 0.5) * riverW * 0.4);
      cls += where === 'river' ? ' swim' : '';
    } else if (where === 'air') { y = 200 + h(k, 54) * 260; x = 100 + h(k, 55) * 1400; cls += ' flutter'; size = 38; }
    else { const p = landPos(k, riverW); x = p.x; y = p.y; size = 40 + p.sc * 24; }
    const t = el('text', { x: x.toFixed(0), y: y.toFixed(0), 'font-size': size, 'text-anchor': 'middle', class: cls }, gLife);
    t.textContent = emo;
    return t;
  }

  // 記録の言葉を、森の中のその要素の上にふきだしで出す
  function say(p, ms) {
    const it = items[p.id];
    if (!it || !wrap) return;
    const r = it.g.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    if (!r.width && !r.height) return;
    const b = document.createElement('div');
    b.className = 'fsay';
    b.style.setProperty('--c', (C.SENSES[p.sense] || {}).color);
    b.innerHTML = `<b>${U.esc(p.icon)} ${U.esc(U.titleOf(p))}</b>${p.title && p.text ? `<small>${U.esc(p.text.length > 40 ? p.text.slice(0, 40) + '…' : p.text)}</small>` : ''}`;
    const x = Math.max(120, Math.min(wr.width - 120, r.left - wr.left + r.width / 2));
    const y = Math.max(70, r.top - wr.top);
    b.style.left = x + 'px'; b.style.top = y + 'px';
    bubbles.appendChild(b);
    setTimeout(() => b.classList.add('out'), ms - 600);
    setTimeout(() => b.remove(), ms);
  }
  // 新しい記録がないあいだも、ときどき誰かの言葉をささやく
  setInterval(() => {
    if (!wrap || !wrap.offsetParent || !lastPosts.length) return;
    if (bubbles.children.length >= 2) return;
    const ground = lastPosts.filter((p) => p.sense !== 'see' && p.sense !== 'hear');
    const pool = ground.length ? ground : lastPosts;
    say(pool[Math.floor(Math.random() * pool.length)], 7000);
  }, 6000);

  function pulse(id) {
    const it = items[id];
    if (!it) return;
    it.g.classList.remove('fglow'); void it.g.getBBox(); it.g.classList.add('fglow');
    setTimeout(() => it.g.classList.remove('fglow'), 2400);
  }
  function resize() { /* SVG は viewBox で伸び縮みする */ }
  function clear() { Object.keys(items).forEach((id) => { items[id].g.remove(); delete items[id]; }); Object.keys(lifeShown).forEach((k) => { lifeShown[k].remove(); delete lifeShown[k]; }); }

  return { init, update, say, pulse, resize, clear };
})();
