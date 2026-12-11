// ============================================================
// 投影画面（PC）。4つの見せ方を切り替える：
//   1 地図（空間マッピング）／2 森（メタファー可視化）／3 図鑑（発見カード）／4 マトリクス（視点のズレ）
// キー：1〜4 画面、A 自動切替、D 日の切替、Q 参加QRを大きく、K 管理、F 全画面、Esc 閉じる
// ============================================================
window.Host = (function () {
  const C = window.CONTENT;
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = U.esc;
  const DAY_BTNS = [[0, 'ぜんぶ']].concat(Object.keys(C.DAYS).map((d) => [Number(d), C.DAYS[d]]));
  const VIEWS = [['map', '地図'], ['forest', '森'], ['cards', '図鑑'], ['matrix', 'マトリクス']];
  const SS = { get: (k, d) => { try { return sessionStorage.getItem(k) || d; } catch (e) { return d; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* */ } } };
  let key = SS.get('h.key', Api.MOCK ? 'change-me' : '');
  let view = Api.LS.get('h.view', 'map'), day = Api.LS.get('h.day', 0), auto = false, autoTimer = null;
  let cardSort = 'new';
  let model = null, list = [], first = true;
  const seen = {}, lastReact = {};
  const spotQueue = []; let spotBusy = false;

  function start(app) {
    document.body.classList.add('host');
    if (!key) return askKey(app);
    Api.call({ action: 'host.check', key }).then((r) => {
      if (!r.ok) { key = ''; return askKey(app, r.error); }
      SS.set('h.key', key);
      boot(app);
    });
  }
  function askKey(app, err) {
    app.innerHTML = `<div class="keybox"><h2>${esc(C.TITLE)}（投影）</h2><p>進行役のパスコード</p><input id="key" type="password" autofocus><button class="btn" id="keyok">開く</button>${err ? `<p class="err">${esc(err)}</p>` : ''}</div>`;
    const go = () => { key = $('#key').value.trim(); start(app); };
    $('#keyok').onclick = go;
    $('#key').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  async function boot(app) {
    app.innerHTML = `<header class="h-top">
        <div class="brand"><b>${esc(C.TITLE)}</b><small>${esc(C.SUB)}</small></div>
        <nav class="tabs" id="tabs">${VIEWS.map(([k, t], i) => `<button data-view="${k}"><kbd>${i + 1}</kbd>${t}</button>`).join('')}</nav>
        <div class="seg" id="days">${DAY_BTNS.map(([d, t]) => `<button data-day="${d}">${t}</button>`).join('')}</div>
        <div class="stats" id="stats"></div>
        <button class="hbtn" id="autobtn" title="A">自動切替</button>
        <button class="hbtn" data-k="k" title="K">管理</button>
      </header>
      <main class="h-stage">
        <section class="view" id="v-map"><div id="map"></div><aside class="feed" id="mapfeed"></aside></section>
        <section class="view" id="v-forest"><div class="forestwrap" id="forestwrap"></div></section>
        <section class="view" id="v-cards"><div class="cardbar"><b>発見カード図鑑</b><span class="muted" id="cardcount"></span><span class="muted">レア度は「わかる！」1点・「おっ！」2点、3点ごとに★が増える</span><div class="seg" id="sorts"><button data-sort="new">新しい順</button><button data-sort="rare">レア度順</button></div></div><div class="cards" id="cards"></div></section>
        <section class="view" id="v-matrix"><div class="mxwrap"><div class="mx" id="mx"></div><aside class="mxside" id="mxside"></aside></div></section>
      </main>
      <div class="corner-qr" id="cqr" title="Q"></div>
      <div id="spotlight"></div>
      <div id="modal"></div>`;
    await Api.loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js').catch(() => null);
    $('#cqr').innerHTML = qr(U.publicUrl()) + '<span>スマホで参加<br><small>QRを読んで名前を入れる</small></span>';
    app.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    try {
      await Api.loadScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js');
      MapV.init();
    } catch (e) { $('#map').innerHTML = '<p class="muted pad">地図を読み込めませんでした（ネットワークを確認）</p>'; }
    Forest.init($('#forestwrap'));
    Model.onChange(onModel);
    setView(view); setDay(day);
    poll();
    setInterval(poll, 3000);
  }
  async function poll() { if (!document.hidden) await Model.sync(); }

  function qr(url) {
    if (!window.qrcode) return `<div class="qr small">${esc(url)}</div>`;
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    return `<div class="qr">${q.createSvgTag({ cellSize: 6, margin: 1, scalable: true })}</div>`;
  }

  // ---------- データが変わったとき ----------
  function onModel(m) {
    model = m;
    list = m.visible.filter((p) => !day || p.day === day);
    const pulses = [];
    m.posts.forEach((p) => {
      const r = p.wakaru.length + p.oh.length;
      if (!first && !seen[p.id] && !p.hidden) spotQueue.push(p);
      if (!first && seen[p.id] && r > (lastReact[p.id] || 0)) pulses.push(p.id);
      seen[p.id] = true; lastReact[p.id] = r;
    });
    first = false;
    $('#stats').innerHTML = `<span>参加 <b>${Object.keys(m.people).length}</b>人</span><span>記録 <b>${list.length}</b>件</span>${Api.MOCK ? '<span class="mock">模擬モード</span>' : ''}`;
    MapV.update(list); Forest.update(list); renderCards(); renderMatrix(); renderFeed();
    if ($('#modal').dataset.id) openModal($('#modal').dataset.id, true);
    if ($('#modal').dataset.panel) renderPanel();
    pulses.forEach(pulse);
    nextSpotlight();
  }

  // 反応が増えた記録を、どの画面でも脈打たせる
  function pulse(id) {
    document.querySelectorAll(`[data-id="${id}"]`).forEach((el) => {
      el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
      setTimeout(() => el.classList.remove('pulse'), 2400);
    });
    Forest.pulse(id);
  }

  // 新しい記録を左下に大きく出す（順番に）
  function nextSpotlight() {
    if (spotBusy || !spotQueue.length) return;
    const p = spotQueue.shift();
    if (day && p.day !== day) return nextSpotlight();
    spotBusy = true;
    const s = C.SENSES[p.sense] || {};
    const el = $('#spotlight');
    el.innerHTML = `<div class="spot-card" style="--c:${s.color}">
      ${p.photo ? `<img data-photo="${p.id}" alt="">` : ''}
      <div><span class="stag">${s.icon} ${esc(s.label)} → 森に${esc(s.done)}</span>
      <h3>${esc(U.titleOf(p))}</h3>${p.title ? `<p>${esc(p.text)}</p>` : (p.text.length > 16 ? `<p>${esc(p.text)}</p>` : '')}
      <small>${esc(p.icon)} ${esc(p.name)}${p.spotName ? '・' + esc(p.spotName) : ''}</small></div></div>`;
    Model.fillPhotos(el);
    Forest.say(p, 9000);
    setTimeout(() => { el.innerHTML = ''; spotBusy = false; nextSpotlight(); }, 7000);
  }

  function rsize(p) { return Math.min(12, p.wakaru.length + p.oh.length); }

  // ---------- 図鑑 ----------
  function cardHtml(p, big) {
    const s = C.SENSES[p.sense] || {};
    return `<article class="dcard r${p.rarity} ${big ? 'big' : ''}" data-id="${p.id}" data-open="${p.id}" style="--c:${s.color};--r:${rsize(p)}">
      <header><span class="stag">${s.icon} ${esc(s.label)}</span><span class="rar">${U.stars(p.rarity)}</span></header>
      ${p.photo ? `<div class="phbox"><img data-photo="${p.id}" ${Model.cachedPhoto(p.id) ? `src="${Model.cachedPhoto(p.id)}"` : ''} alt=""></div>` : `<div class="phbox none">${s.icon}</div>`}
      <h3>『${esc(U.titleOf(p))}』</h3>
      ${p.title || (p.text || '').length > 16 ? `<p class="txt">${esc(p.text)}</p>` : ''}
      <footer><span>${esc(p.icon)} ${esc(p.name)}</span><span>${esc(p.spotName || '')}</span><span class="rc">🤝${p.wakaru.length} ✨${p.oh.length}</span></footer>
    </article>`;
  }
  function renderCards() {
    let a = list.slice();
    if (cardSort === 'rare') a.sort((x, y) => (y.rarity - x.rarity) || ((y.wakaru.length + y.oh.length * 2) - (x.wakaru.length + x.oh.length * 2)) || y.ts - x.ts);
    else a.reverse();
    const html = a.map((p) => cardHtml(p)).join('') || '<p class="muted empty">まだ記録がありません。QRを読んで送ってみてください</p>';
    setHTML($('#cards'), html);
    $('#cardcount').textContent = `全${a.length}枚`;
    document.querySelectorAll('#sorts button').forEach((b) => b.classList.toggle('on', b.dataset.sort === cardSort));
  }

  // ---------- マトリクス ----------
  function renderMatrix() {
    const A = C.AXES;
    const pts = list.filter((p) => p.mx != null && p.my != null);
    const q = { tl: 0, tr: 0, bl: 0, br: 0 };
    pts.forEach((p) => { q[(p.my >= 0 ? 't' : 'b') + (p.mx >= 0 ? 'r' : 'l')]++; });
    const html = `<span class="ax t">▲ ${esc(A.top)}</span><span class="ax b">▼ ${esc(A.bottom)}</span>
      <span class="ax l">◀ ${esc(A.left)}<small>${esc(A.leftSub)}</small></span><span class="ax r">${esc(A.right)} ▶<small>${esc(A.rightSub)}</small></span>
      <i class="cross h"></i><i class="cross v"></i>
      <span class="qn tl">${q.tl}</span><span class="qn tr">${q.tr}</span><span class="qn bl">${q.bl}</span><span class="qn br">${q.br}</span>
      ${pts.map((p) => { const s = C.SENSES[p.sense] || {}; return `<button class="mdot" data-id="${p.id}" data-open="${p.id}" style="left:${6 + (p.mx + 1) * 44}%;top:${7 + (1 - p.my) * 43}%;--c:${s.color};--r:${rsize(p)}"><span class="av">${esc(p.icon)}</span><em>${esc(U.titleOf(p))}</em></button>`; }).join('')}`;
    setHTML($('#mx'), html);
    // 横：どこに多い・少ない
    const n = pts.length || 1;
    const micro = pts.filter((p) => p.mx < 0).length, logic = pts.filter((p) => p.my >= 0).length;
    const lonely = pts.slice().sort((a, b) => crowd(b, pts) - crowd(a, pts))[0];
    setHTML($('#mxside'), `<h3>視点のかたより</h3>
      <div class="bar2"><span>${esc(A.left)} ${micro}</span><i style="--p:${micro / n * 100}%"></i><span>${pts.length - micro} ${esc(A.right)}</span></div>
      <div class="bar2"><span>理屈 ${logic}</span><i style="--p:${logic / n * 100}%"></i><span>${pts.length - logic} 感覚</span></div>
      ${lonely && pts.length >= 4 ? `<h3>ポツンとある意見</h3><div class="lonely" data-open="${lonely.id}">${esc(lonely.icon)} <b>${esc(U.titleOf(lonely))}</b><br><small>${esc(lonely.name)}さん — 聞いてみよう！</small></div>` : ''}
      <p class="muted small">マトリクス未回答 ${list.length - pts.length}件</p>`);
  }
  // 周りがどれだけ空いているか（いちばん近い点までの距離）
  function crowd(p, pts) {
    let d = 9;
    pts.forEach((o) => { if (o !== p) d = Math.min(d, Math.hypot(o.mx - p.mx, o.my - p.my)); });
    return d;
  }

  // ---------- 地図の横の一覧 ----------
  function renderFeed() {
    const a = list.slice(-8).reverse();
    setHTML($('#mapfeed'), `<h3>さいきんの記録</h3>` + (a.map((p) => { const s = C.SENSES[p.sense] || {}; return `<div class="fi" data-id="${p.id}" data-open="${p.id}" style="--c:${s.color};--r:${rsize(p)}"><span class="av">${esc(p.icon)}</span><div><b>${esc(U.titleOf(p))}</b><small>${esc(p.name)}・${esc(p.spotName || (p.gps ? '📍' : ''))}・${U.hm(p.ts)}</small></div></div>`; }).join('') || '<p class="muted">まだありません</p>'));
  }

  function setHTML(el, html) {
    if (!el || el._html === html) return;
    el._html = html; el.innerHTML = html;
    Model.fillPhotos(el);
  }

  // ---------- 詳しく見る ----------
  function openModal(id, refresh) {
    const p = model && model.posts.find((x) => x.id === id);
    const m = $('#modal');
    if (!p) { closeModal(); return; }
    const html = `<div class="mback"><div class="mbox">
      ${cardHtml(p, true)}
      <div class="mfoot">${p.gps ? `<span class="muted small">📍 GPS（誤差 約${Math.round(p.acc || 0)}m）</span>` : ''}
      <button class="hbtn" data-hide="${p.id}" data-on="${p.hidden ? 0 : 1}">${p.hidden ? 'スクリーンに戻す' : 'スクリーンから隠す'}</button><button class="hbtn" data-k="close">閉じる（Esc）</button></div></div></div>`;
    if (refresh && m._html === html) return;
    m.dataset.id = id; delete m.dataset.panel; m._html = html; m.innerHTML = html;
    Model.fillPhotos(m);
  }
  function closeModal() { const m = $('#modal'); delete m.dataset.id; delete m.dataset.panel; m.innerHTML = ''; m._html = ''; }

  // ---------- 管理パネル ----------
  function renderPanel() {
    const m = $('#modal');
    m.dataset.panel = '1'; delete m.dataset.id;
    const rows = model.posts.slice().reverse().map((p) => `<tr class="${p.hidden ? 'hid' : ''}"><td>${U.hm(p.ts)}</td><td>${esc(p.icon)} ${esc(p.name)}</td><td>${esc((C.SENSES[p.sense] || {}).label)}</td><td class="t">${esc(U.titleOf(p))}<br><small>${esc(p.text)}</small></td><td>${esc(p.spotName)}${p.gps ? ' 📍' : ''}</td><td><button class="hbtn small" data-hide="${p.id}" data-on="${p.hidden ? 0 : 1}">${p.hidden ? '戻す' : '隠す'}</button></td></tr>`).join('');
    const html = `<div class="mback"><div class="mbox wide">
      <h2>管理</h2>
      <div class="prow">
        <button class="hbtn" data-k="adjust">${MapV.adjusting() ? '✔ スポット調整中（地図のピンをドラッグ）' : 'スポットの位置を直す'}</button>
        <button class="hbtn" data-k="csv">CSV を書き出す</button>
        <button class="hbtn" data-k="geojson">GeoJSON（流域地図用）を書き出す</button>
        <button class="hbtn" data-k="fit">地図を全体に合わせる</button>
        <button class="hbtn danger" data-k="reset">全データを消す</button>
      </div>
      <p class="muted small">写真は書き出しに入りません（スプレッドシートの photos シートにあります）。参加者 ${Object.keys(model.people).length}人・記録 ${model.posts.length}件。</p>
      <div class="ptable"><table><thead><tr><th>時刻</th><th>名前</th><th>感覚</th><th>記録</th><th>場所</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <button class="hbtn" data-k="close">閉じる（Esc）</button></div></div>`;
    if (m._html === html) return;
    m._html = html; m.innerHTML = html;
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportCsv() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['id', '日時', '日', '名前', '感覚', '発見の名前', '感想', 'スポット', '緯度', '経度', 'GPS', '誤差m', 'ミクロ-マクロ', '理屈-感覚', 'わかる', 'おっ', 'レア度', '写真', '非表示'];
    const lines = model.posts.map((p) => [p.id, new Date(p.ts).toLocaleString('ja-JP'), p.day, p.name, (C.SENSES[p.sense] || {}).label, p.title, p.text, p.spotName, p.mapLat, p.mapLng, p.gps ? 1 : 0, p.acc, p.mx, p.my, p.wakaru.length, p.oh.length, p.rarity, p.photo ? 1 : 0, p.hidden ? 1 : 0].map(q).join(','));
    download('field-log.csv', [head.map(q).join(',')].concat(lines).join('\r\n'), 'text/csv');
  }
  function exportGeo() {
    const fc = { type: 'FeatureCollection', features: model.posts.filter((p) => p.mapLat != null && !p.hidden).map((p) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [p.mapLng, p.mapLat] },
      properties: { id: p.id, time: new Date(p.ts).toISOString(), day: p.day, name: p.name, sense: (C.SENSES[p.sense] || {}).label, title: p.title, text: p.text, spot: p.spotName, gps: !!p.gps, accuracy_m: p.acc, micro_macro: p.mx, logic_feeling: p.my, wakaru: p.wakaru.length, oh: p.oh.length, rarity: p.rarity }
    })) };
    download('field-log.geojson', JSON.stringify(fc, null, 1), 'application/geo+json');
  }

  // ---------- 操作 ----------
  function setView(v) {
    view = v; Api.LS.set('h.view', v);
    VIEWS.forEach(([k]) => $('#v-' + k).classList.toggle('on', k === v));
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    if (v === 'map') MapV.resize();
    if (v === 'forest') Forest.resize();
  }
  function setDay(d) {
    day = d; Api.LS.set('h.day', d);
    document.querySelectorAll('#days button').forEach((b) => b.classList.toggle('on', Number(b.dataset.day) === d));
    MapV.fitDay(d);
    if (model) onModel(model);
  }
  function toggleAuto() {
    auto = !auto;
    $('#autobtn').classList.toggle('on', auto);
    clearInterval(autoTimer);
    if (auto) autoTimer = setInterval(() => { const i = VIEWS.findIndex(([k]) => k === view); setView(VIEWS[(i + 1) % VIEWS.length][0]); }, 25000);
  }
  async function hostCall(req) {
    const r = await Api.call(Object.assign({ key }, req));
    if (!r.ok) U.toast(r.error, true);
    await Model.syncNow();
    return r;
  }

  function onClick(e) {
    const t = e.target;
    const v = t.closest('[data-view]'); if (v) return setView(v.dataset.view);
    const d = t.closest('[data-day]'); if (d) return setDay(Number(d.dataset.day));
    const s = t.closest('[data-sort]'); if (s) { cardSort = s.dataset.sort; return renderCards(); }
    const h = t.closest('[data-hide]'); if (h) return hostCall({ action: 'host.hide', id: h.dataset.hide, hidden: h.dataset.on === '1' });
    const o = t.closest('[data-open]'); if (o) return openModal(o.dataset.open);
    if (t.closest('#autobtn')) return toggleAuto();
    if (t.closest('#cqr')) return $('#cqr').classList.toggle('big');
    if (t.classList.contains('mback')) return closeModal(); // 背景（暗いところ）をクリックしたら閉じる
    const k = t.closest('[data-k]'); if (!k) return;
    const c = k.dataset.k;
    if (c === 'close') closeModal();
    else if (c === 'k') renderPanel();
    else if (c === 'csv') exportCsv();
    else if (c === 'geojson') exportGeo();
    else if (c === 'fit') { closeModal(); setView('map'); MapV.fitDay(day); }
    else if (c === 'adjust') { MapV.setAdjust(!MapV.adjusting()); closeModal(); setView('map'); U.toast(MapV.adjusting() ? 'ピンをドラッグして位置を直せます（管理からオフ）' : 'スポット調整を終えました'); }
    else if (c === 'reset') {
      const w = prompt('全データ（記録・写真・参加者）を消します。よければ RESET と入れてください');
      if (w === 'RESET') hostCall({ action: 'host.reset', confirm: 'RESET' }).then(() => { closeModal(); Forest.clear(); MapV.clear(); });
    }
  }
  function onKey(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '4') setView(VIEWS[Number(k) - 1][0]);
    else if (k === 'a') toggleAuto();
    else if (k === 'd') setDay((day + 1) % DAY_BTNS.length);
    else if (k === 'q') $('#cqr').classList.toggle('big');
    else if (k === 'k') renderPanel();
    else if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else if (k === 'escape') { closeModal(); $('#cqr').classList.remove('big'); }
  }

  // ============================================================
  // 地図（Leaflet＋地理院タイル）
  // ============================================================
  const MapV = (function () {
    let map = null, layer = null, spotLayer = null, adjust = false;
    const marks = {}, spotMarks = {};
    function init() {
      map = L.map('map', { zoomControl: true, attributionControl: true }).setView([34.6875, 135.1400], 15);
      const gsi = (id, ext, o) => L.tileLayer(`https://cyberjapandata.gsi.go.jp/xyz/${id}/{z}/{x}/{y}.${ext}`, Object.assign({ attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">地理院タイル</a>', maxZoom: 18 }, o || {}));
      const pale = gsi('pale', 'png').addTo(map);
      const shade = gsi('hillshademap', 'png', { opacity: 0.35, maxNativeZoom: 16 }).addTo(map);
      const relief = gsi('relief', 'png', { opacity: 0.45, maxNativeZoom: 15 });
      const photo = gsi('seamlessphoto', 'jpg');
      // 水の浸み込みやすさマップは神戸にはないので重ねない（荒川版との違い）
      L.control.layers({ '淡色地図': pale, '写真': photo }, { '陰影起伏': shade, '色別標高': relief }, { collapsed: false, position: 'topleft' }).addTo(map);
      window.FieldMap = map; // 確認用（ブラウザの開発ツールから地図を動かせる）
      spotLayer = L.layerGroup().addTo(map);
      layer = L.layerGroup().addTo(map);
      drawSpots();
    }
    function drawSpots() {
      if (!map) return;
      spotLayer.clearLayers();
      Model.spots().forEach((s) => {
        if (s.lat == null) return;
        const m = L.marker([s.lat, s.lng], {
          draggable: adjust, zIndexOffset: -1000, keyboard: false,
          icon: L.divIcon({ className: 'spotpin' + (adjust ? ' adj' : '') + (day && s.day !== day ? ' dim' : ''), html: `<i></i><span>${esc(s.name)}</span>`, iconSize: null, iconAnchor: [6, 6] })
        });
        m.on('dragend', () => { const ll = m.getLatLng(); hostCall({ action: 'host.spot', spot: s.id, lat: ll.lat, lng: ll.lng }); });
        spotMarks[s.id] = m; m.addTo(spotLayer);
      });
    }
    let spotSig = '';
    function update(posts) {
      if (!map) return;
      const sig = JSON.stringify(Model.state.spots) + day + adjust;
      if (sig !== spotSig) { spotSig = sig; drawSpots(); }
      const keep = {};
      const recent = posts.slice(-14).map((p) => p.id);
      posts.forEach((p) => {
        if (p.mapLat == null) return;
        keep[p.id] = true;
        let lat = p.mapLat, lng = p.mapLng;
        if (!p.gps) { // スポットに集まる記録は、少しずつずらして重ならないように
          const a = U.hash(p.id, 1) * Math.PI * 2, r = 0.00012 + U.hash(p.id, 2) * 0.00035;
          lat += Math.sin(a) * r; lng += Math.cos(a) * r * 1.23;
        }
        const s = C.SENSES[p.sense] || {};
        const open = recent.indexOf(p.id) >= 0;
        const html = `<div class="bub ${open ? 'open' : ''}" data-id="${p.id}" style="--c:${s.color};--r:${rsize(p)}"><span class="av">${esc(p.icon)}</span>${open ? `<em>${esc(U.titleOf(p))}</em>` : ''}</div>`;
        let m = marks[p.id];
        if (!m) {
          m = L.marker([lat, lng], { icon: L.divIcon({ className: 'bubwrap new', html, iconSize: null, iconAnchor: [14, 34] }) });
          m._html = html; m.on('click', () => openModal(p.id));
          m.addTo(layer); marks[p.id] = m;
          setTimeout(() => { const el = m.getElement(); if (el) el.classList.remove('new'); }, 1500);
        } else {
          if (m._html !== html) { m._html = html; m.setIcon(L.divIcon({ className: 'bubwrap', html, iconSize: null, iconAnchor: [14, 34] })); }
          m.setLatLng([lat, lng]);
        }
        m.setZIndexOffset(open ? 1000 + recent.indexOf(p.id) * 10 : 0);
      });
      Object.keys(marks).forEach((id) => { if (!keep[id]) { layer.removeLayer(marks[id]); delete marks[id]; } });
    }
    function fitDay(d) {
      if (!map) return;
      const pts = Model.spots().filter((s) => s.lat != null && (!d || s.day === d)).map((s) => [s.lat, s.lng]);
      (model ? model.visible : []).forEach((p) => { if (p.mapLat != null && (!d || p.day === d)) pts.push([p.mapLat, p.mapLng]); });
      if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 16 });
    }
    function resize() { if (map) setTimeout(() => map.invalidateSize(), 50); }
    function setAdjust(on) { adjust = on; spotSig = ''; if (model) update(list); }
    function clear() { if (layer) layer.clearLayers(); Object.keys(marks).forEach((k) => delete marks[k]); }
    return { init, leaflet: () => map, update: (p) => update(p), fitDay, resize, setAdjust, adjusting: () => adjust, clear };
  })();

  return { start };
})();
