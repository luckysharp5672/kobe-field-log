// ============================================================
// 記録のまとめ（投影画面とスマホの両方で使う）
//   サーバーから行（[時刻, pid, 名前, 種類, キー, JSON]）を差分で受け取り、ここで記録の一覧にまとめる。
// ============================================================
window.Model = (function () {
  const C = window.CONTENT;
  let rows = [], epoch = 0, state = { spots: {} };
  let syncing = false;
  const listeners = [];
  const photos = {};        // id -> dataURL（読み込んだもの）
  const photoWait = {};     // id -> Promise

  async function sync() {
    if (syncing) return null;
    syncing = true;
    try {
      const r = await Api.call({ action: 'sync', from: rows.length, epoch });
      if (!r.ok) return r;
      if (r.epoch !== epoch || r.from === 0) rows = [];
      epoch = r.epoch;
      rows = rows.concat(r.rows);
      state = r.state || state;
      const m = build();
      listeners.forEach((fn) => fn(m));
      return r;
    } finally { syncing = false; }
  }

  function spotById(id) {
    const s = C.SPOTS.find((x) => x.id === id);
    if (!s) return null;
    const o = state.spots && state.spots[id];
    return o ? Object.assign({}, s, { lat: o[0], lng: o[1], approx: false }) : s;
  }
  function spots() { return C.SPOTS.map((s) => spotById(s.id)); }

  function build() {
    const people = {}, posts = {}, order = [], hidden = {}, deleted = {}, reacts = {};
    rows.forEach((r) => {
      const ts = Number(r[0]), pid = String(r[1]), name = String(r[2]), kind = String(r[3]), key = String(r[4]);
      let d; try { d = JSON.parse(r[5] || '{}'); } catch (e) { return; }
      if (kind === 'join') people[pid] = { pid, name, icon: d.icon || '🌿', ts };
      else if (kind === 'post') { posts[key] = Object.assign({ id: key, pid, name, ts }, d); order.push(key); }
      else if (kind === 'del') deleted[key] = true;
      else if (kind === 'hide') hidden[key] = !!d.hidden;
      else if (kind === 'react') {
        const [id, type] = key.split('|');
        ((reacts[id] = reacts[id] || {})[type] = reacts[id][type] || {})[pid] = !!d.on;
      }
    });
    const list = [];
    order.forEach((id) => {
      if (deleted[id]) return;
      const p = posts[id];
      const rc = reacts[id] || {};
      const who = (t) => Object.keys(rc[t] || {}).filter((k) => rc[t][k]);
      p.wakaru = who('wakaru'); p.oh = who('oh');
      p.rarity = C.rarity(p.wakaru.length, p.oh.length);
      p.hidden = !!hidden[id];
      p.icon = (people[p.pid] && people[p.pid].icon) || '🌿';
      p.name = (people[p.pid] && people[p.pid].name) || p.name;
      const s = p.spot ? spotById(p.spot) : null;
      p.spotName = s ? s.name : '';
      // 地図に置く位置：GPS があればそれ、なければスポット
      if (p.lat != null && p.lng != null) { p.mapLat = p.lat; p.mapLng = p.lng; p.gps = true; }
      else if (s && s.lat != null) { p.mapLat = s.lat; p.mapLng = s.lng; p.gps = false; }
      else { p.mapLat = null; p.mapLng = null; }
      list.push(p);
    });
    return { people, posts: list, visible: list.filter((p) => !p.hidden), total: rows.length, state };
  }

  // 操作の直後に使う。定期の更新と重なっていたら、終わるのを待ってからもう一度取りにいく
  async function syncNow() {
    for (let i = 0; i < 40; i++) {
      const r = await sync();
      if (r !== null) return r;
      await new Promise((res) => setTimeout(res, 250));
    }
    return null;
  }

  // 写真の読み込みは同時に4件まで（図鑑で全件を出したときに GAS へ一度に押し寄せないように）
  let running = 0;
  const waiting = [];
  function limited(fn) {
    return new Promise((resolve) => {
      const go = () => { running++; fn().then((r) => { running--; resolve(r); if (waiting.length) waiting.shift()(); }); };
      if (running < 4) go(); else waiting.push(go);
    });
  }
  function photo(id) {
    if (photos[id]) return Promise.resolve(photos[id]);
    if (!photoWait[id]) {
      photoWait[id] = limited(() => Api.call({ action: 'photo', id })).then((r) => {
        if (r.ok && r.data) photos[id] = r.data;
        else delete photoWait[id]; // 失敗したら次の機会にもう一度
        return photos[id] || '';
      });
    }
    return photoWait[id];
  }
  // 自分が送った写真は、送った時点で手元に入れておく（読み直さなくて済む）
  function setPhoto(id, data) { photos[id] = data; }
  function cachedPhoto(id) { return photos[id] || ''; }

  // 写真の入った <img data-photo="id"> を見つけて読み込む
  function fillPhotos(root) {
    (root || document).querySelectorAll('img[data-photo]:not([src])').forEach((img) => {
      const id = img.dataset.photo;
      if (photos[id]) { img.src = photos[id]; return; }
      if (img._loading) return;
      img._loading = true;
      photo(id).then((d) => { img._loading = false; if (d) img.src = d; });
    });
  }

  function onChange(fn) { listeners.push(fn); }
  function forceRebuild() { const m = build(); listeners.forEach((fn) => fn(m)); }

  return { sync, syncNow, onChange, build, spots, spotById, photo, setPhoto, cachedPhoto, fillPhotos, forceRebuild, get state() { return state; } };
})();

// 共通の小物
window.U = {
  esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  stars: (n) => '★'.repeat(n) + '☆'.repeat(5 - n),
  hm: (ts) => { const d = new Date(ts); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); },
  // 文字列から 0〜1 の決まった数（配置をいつも同じにするため）
  hash(s, salt) {
    let h = 2166136261 ^ (salt || 0);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  },
  // 名前のない記録の呼び名（感想の書き出し）
  titleOf(p) {
    if (p.title) return p.title;
    const t = (p.text || '').replace(/\s+/g, ' ');
    if (!t) return (window.CONTENT.SENSES[p.sense] || {}).label + 'の記録';
    return t.length > 16 ? t.slice(0, 16) + '…' : t;
  },
  toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), err ? 4500 : 2200);
  },
  publicUrl() {
    const cfg = window.APP_CONFIG || {};
    return cfg.PUBLIC_URL || (location.origin + location.pathname);
  },
  dist(aLat, aLng, bLat, bLng) {
    const R = 6371000, r = Math.PI / 180;
    const x = (bLng - aLng) * r * Math.cos((aLat + bLat) / 2 * r), y = (bLat - aLat) * r;
    return Math.sqrt(x * x + y * y) * R;
  }
};
