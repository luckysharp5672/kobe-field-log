// ============================================================
// 参加者画面（スマホ）。タブ：きろく（書く）／みんな（読む・反応）／じぶん（送ったもの）
// ============================================================
window.Guest = (function () {
  const C = window.CONTENT;
  // ?as=xxx を付けると、同じブラウザの中で別の参加者として動く（リハーサル・確認用）
  const AS = (new URLSearchParams(location.search).get('as') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);
  const LS = { get: (k, d) => Api.LS.get(k + AS, d), set: (k, v) => Api.LS.set(k + AS, v) };
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = U.esc;
  let pid = LS.get('g.pid', '');
  if (!pid) { pid = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); LS.set('g.pid', pid); }
  let tab = LS.get('g.tab', 'write');
  let model = null, sending = false, feedDay = LS.get('g.feedDay', 0);
  const emptyDraft = () => ({ text: '', title: '', sense: '', spot: '', gps: null, mx: null, my: null, photo: '' });
  let draft = Object.assign(emptyDraft(), LS.get('g.draft', {}));
  // 次のフィールドワークのお題（?odai=water,soil）。開いたときに覚えておき、閉じるまで出す
  let odai = (function () {
    const q = (new URLSearchParams(location.search).get('odai') || '').split(',').filter((k) => C.ODAI && C.ODAI[k]).slice(0, 3);
    if (q.length) { LS.set('g.odai', q); return q; }
    return (LS.get('g.odai', []) || []).filter((k) => C.ODAI && C.ODAI[k]);
  })();
  function odaiBox() {
    if (!odai.length) return '';
    return `<section class="gcard odai"><p class="kicker">次のフィールドワークのお題（TANIMORI から）</p>
      ${odai.map((k) => `<div class="odai-item"><b>${esc(C.ODAI[k].title)}</b><small>${esc(C.ODAI[k].hint)}</small></div>`).join('')}
      <button class="link small" data-x="odaiclose">お題を閉じる</button></section>`;
  }
  let joinIcon = C.ICONS[Math.floor(Math.random() * C.ICONS.length)];

  function today() {
    const d = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    return C.DAY_DATES[d] || 0;
  }
  function saveDraft() {
    if (!LS.set('g.draft', draft)) LS.set('g.draft', Object.assign({}, draft, { photo: '' })); // 写真が入りきらないときは写真以外を残す
  }

  function start(app) {
    document.body.classList.add('guest');
    app.innerHTML = `<header class="g-top"><span class="ttl">🌊 ${esc(C.TITLE)}</span><span class="me" id="me"></span></header>
      <main class="g-main" id="main"><p class="muted">読み込み中…</p></main>
      <nav class="g-nav" id="nav" hidden>${[['write', '✏️', 'きろく'], ['all', '🌳', 'みんな'], ['mine', '🃏', 'じぶん']].map(([k, ic, t]) => `<button data-tab="${k}"><span class="ic">${ic}</span>${t}</button>`).join('')}</nav>
      <div id="sheet"></div>`;
    $('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    Model.onChange((m) => { model = m; update(); });
    poll(true);
    setInterval(() => { if (!document.hidden) poll(); }, 8000);
  }

  async function poll(first) {
    if (sending) return;
    const r = await Model.sync();
    if (r && !r.ok && first) $('#main').innerHTML = `<div class="gcard"><h3>つながりません</h3><p>${esc(r.error)}</p><p class="muted small">Wi-Fi を切ってモバイル回線にすると、つながることがあります。</p><button class="btn block" data-x="reload">もう一度</button></div>`;
  }

  function me() { return model && model.people[pid]; }

  function update() {
    if (!me()) { if (!$('#joincard')) renderJoin(); return; }
    $('#nav').hidden = false;
    $('#me').textContent = me().icon + ' ' + me().name;
    document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'write') { if (!$('#form')) renderWrite(); }
    else if (tab === 'all') renderAll();
    else renderMine();
  }

  function setTab(t) {
    tab = t; LS.set('g.tab', t);
    $('#main').innerHTML = ''; $('#main')._html = '';
    update(); window.scrollTo(0, 0);
  }

  // ---------- 参加登録 ----------
  function renderJoin(taken) {
    $('#nav').hidden = true;
    $('#main').innerHTML = `<div class="gcard" id="joincard">
      <p class="kicker">${esc(C.SUB)}</p>
      <h2>フィールドの「気づき」を<br>みんなの地図と森に</h2>
      <p>歩きながら、見たこと・聞いたこと・ふしぎに思ったことを、写真1枚と一緒に送ってください。スクリーンの地図にふきだしが湧き、みんなの気づきで森が育ちます。</p>
      <label class="lbl">ニックネーム</label>
      <input id="jname" maxlength="20" placeholder="例：いしころ" autocomplete="nickname">
      <label class="lbl">アイコン</label>
      <div class="icons">${C.ICONS.map((ic) => `<button class="ico ${ic === joinIcon ? 'on' : ''}" data-icon="${ic}">${ic}</button>`).join('')}</div>
      ${taken ? `<div class="warn"><b>「${esc(taken)}」さんは登録ずみです。</b><br>前に登録したご本人ですか？（別のスマホ・ブラウザから入り直したとき）
        <div class="row2"><button class="btn" data-x="claim">はい、私です</button><button class="btn ghost" data-x="other">別の人です</button></div></div>` : ''}
      <button class="btn block big" data-x="join">はじめる</button>
    </div>`;
    if (taken) $('#jname').value = taken;
  }
  async function join(claim) {
    const name = $('#jname').value.trim();
    if (!name) { U.toast('ニックネームを入れてください', true); return; }
    const r = await Api.call({ action: 'join', pid, name, icon: joinIcon, claim: !!claim });
    if (!r.ok) { if (r.taken) renderJoin(name); else U.toast(r.error, true); return; }
    if (r.pid !== pid) { pid = r.pid; LS.set('g.pid', pid); }
    $('#main').innerHTML = '';
    await Model.syncNow();
  }

  // ---------- きろく（書く） ----------
  function spotChips() {
    const d = today();
    const list = Model.spots().filter((s) => !d || s.day === d || s.day === 0);
    return list.map((s) => `<button class="chip ${draft.spot === s.id ? 'on' : ''}" data-spot="${s.id}">${esc(s.name)}</button>`).join('');
  }
  function gpsInfo() {
    if (!draft.gps) return '<span class="muted small">位置を使うと、地図のその場所にふきだしが出ます</span>';
    return `<span class="ok small">📍 位置を入れました（誤差 約${Math.round(draft.gps.acc)}m）</span> <button class="link small" data-x="gpsclear">外す</button>`;
  }
  function renderWrite() {
    const A = C.AXES;
    $('#main').innerHTML = `<div id="form">${odaiBox()}
      <section class="gcard step">
        <h3><span class="n">1</span>どこで？</h3>
        <button class="btn block ghost" data-x="gps" id="gpsbtn">📍 いまの場所を使う</button>
        <div id="gpsinfo" class="gpsinfo">${gpsInfo()}</div>
        <p class="lbl">または、場所をえらぶ</p>
        <div class="chips" id="spots">${spotChips()}</div>
      </section>
      <section class="gcard step">
        <h3><span class="n">2</span>写真（1枚）</h3>
        <div id="photobox">${photoBox()}</div>
      </section>
      <section class="gcard step">
        <h3><span class="n">3</span>何で感じた？</h3>
        <div class="senses" id="senses">${C.SENSE_ORDER.map((k) => { const s = C.SENSES[k]; return `<button class="sense ${draft.sense === k ? 'on' : ''}" data-sense="${k}" style="--c:${s.color}"><span class="si">${s.icon}</span><b>${s.label}</b><small>森に${s.grows}</small></button>`; }).join('')}</div>
      </section>
      <section class="gcard step">
        <h3><span class="n">4</span>感じたこと・気づいたこと</h3>
        <textarea id="ftext" rows="4" maxlength="400" placeholder="例：川原の石が、上流のほうが角ばっていた。水の音が橋の下だけ低い。">${esc(draft.text)}</textarea>
        <label class="lbl">この発見に名前をつけるなら？（なくてもOK）</label>
        <input id="ftitle" maxlength="30" placeholder="例：苔むした倒木の記憶" value="${esc(draft.title)}">
      </section>
      <section class="gcard step">
        <h3><span class="n">5</span>どのあたりの気づき？</h3>
        <p class="muted small">近いと思うところをタップ（なくてもOK）</p>
        <div class="pad" id="pad">
          <span class="ax t">${esc(A.top)}</span><span class="ax b">${esc(A.bottom)}</span>
          <span class="ax l">${esc(A.left)}<small>${esc(A.leftSub)}</small></span><span class="ax r">${esc(A.right)}<small>${esc(A.rightSub)}</small></span>
          <i class="cross h"></i><i class="cross v"></i>
          <b class="dot" id="paddot" ${draft.mx == null ? 'hidden' : ''} style="left:${(draft.mx + 1) * 50}%;top:${(1 - draft.my) * 50}%">${esc((me() || {}).icon || '●')}</b>
        </div>
        <button class="link small" data-x="padclear" ${draft.mx == null ? 'hidden' : ''} id="padclear">選ばない</button>
      </section>
      <button class="btn block big send" data-x="send" id="sendbtn">🌱 送る</button>
      <p class="muted small center">送った記録は、スクリーンの地図・森・図鑑・マトリクスに出ます。</p>
    </div>`;
  }
  function photoBox() {
    if (draft.photo) return `<div class="pv"><img src="${draft.photo}" alt=""><button class="btn ghost small" data-x="photoclear">写真を外す</button></div>`;
    return `<label class="photopick"><input type="file" accept="image/*" id="fphoto" hidden>📷 撮る・えらぶ</label>`;
  }

  function onInput(e) {
    if (e.target.id === 'ftext') { draft.text = e.target.value; saveDraft(); }
    if (e.target.id === 'ftitle') { draft.title = e.target.value; saveDraft(); }
  }
  async function onChange(e) {
    if (e.target.id !== 'fphoto' || !e.target.files[0]) return;
    $('#photobox').innerHTML = '<p class="muted">写真を小さくしています…</p>';
    try { draft.photo = await shrink(e.target.files[0]); saveDraft(); }
    catch (err) { U.toast('写真を読み込めませんでした', true); }
    $('#photobox').innerHTML = photoBox();
  }

  // 写真を長い辺 960px の JPEG に縮める（大きければさらに小さく）
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      let max = 960, q = 0.72, out = '';
      for (let k = 0; k < 6; k++) {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        out = cv.toDataURL('image/jpeg', q);
        if (out.length < 280000) break;
        max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.06);
      }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }

  function getGps() {
    if (!navigator.geolocation) { U.toast('この端末では位置が使えません', true); return; }
    const b = $('#gpsbtn'); b.disabled = true; b.textContent = '📍 位置をさがしています…';
    navigator.geolocation.getCurrentPosition((pos) => {
      b.disabled = false; b.textContent = '📍 いまの場所を使う（取り直す）';
      draft.gps = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
      // 近いスポットがあれば、それも選んでおく
      let best = null, bd = 1e9;
      Model.spots().forEach((s) => { if (s.lat == null) return; const d = U.dist(s.lat, s.lng, draft.gps.lat, draft.gps.lng); if (d < bd) { bd = d; best = s; } });
      if (best && bd < 400) draft.spot = best.id;
      saveDraft();
      $('#gpsinfo').innerHTML = gpsInfo(); $('#spots').innerHTML = spotChips();
    }, (err) => {
      b.disabled = false; b.textContent = '📍 いまの場所を使う';
      U.toast(err.code === 1 ? '位置の利用が許可されていません。場所をえらんでください' : '位置がわかりませんでした。場所をえらんでください', true);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }

  async function send() {
    if (sending) return;
    if (!draft.sense) { U.toast('「何で感じた？」を選んでください', true); $('#senses').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!draft.text.trim() && !draft.photo) { U.toast('感じたことか写真を入れてください', true); return; }
    if (!draft.spot && !draft.gps) { U.toast('場所をえらぶか、いまの場所を使ってください', true); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    sending = true;
    const b = $('#sendbtn'); b.disabled = true; b.textContent = draft.photo ? '送っています…（写真つきは少しかかります）' : '送っています…';
    const post = { text: draft.text, title: draft.title, sense: draft.sense, spot: draft.spot, day: today(), mx: draft.mx, my: draft.my };
    if (draft.gps) { post.lat = draft.gps.lat; post.lng = draft.gps.lng; post.acc = draft.gps.acc; }
    const r = await Api.call({ action: 'post', pid, post, photo: draft.photo || '' });
    sending = false;
    if (!r.ok) { b.disabled = false; b.textContent = '🌱 送る'; U.toast(r.error || '送れませんでした。もう一度押してください', true); return; }
    if (draft.photo) Model.setPhoto(r.id, draft.photo);
    const s = C.SENSES[draft.sense];
    const keepSpot = draft.spot;
    draft = emptyDraft(); draft.spot = keepSpot; saveDraft();
    $('#sheet').innerHTML = `<div class="sent" data-x="closesheet"><div class="sentbox"><div class="big">${s.icon}</div><b>送りました！</b><p>スクリーンの森に${esc(s.done)}</p><button class="btn">続けて書く</button></div></div>`;
    renderWrite();
    window.scrollTo(0, 0);
    Model.syncNow();
  }

  // ---------- みんな ----------
  function postCard(p, mine) {
    const s = C.SENSES[p.sense] || {};
    const photo = p.photo ? `<img class="ph" data-photo="${p.id}" ${Model.cachedPhoto(p.id) ? `src="${Model.cachedPhoto(p.id)}"` : ''} alt="" loading="lazy">` : '';
    const btn = (t) => {
      const on = p[t].indexOf(pid) >= 0, R = C.REACTS[t];
      return `<button class="react ${on ? 'on' : ''}" data-react="${t}" data-id="${p.id}" ${p.pid === pid ? 'disabled' : ''}>${R.icon} ${R.label}<b>${p[t].length || ''}</b></button>`;
    };
    return `<article class="post" style="--c:${s.color}">
      <header><span class="av">${esc(p.icon)}</span><b>${esc(p.name)}</b><span class="muted small">${U.hm(p.ts)}${p.spotName ? '・' + esc(p.spotName) : ''}${p.gps ? ' 📍' : ''}</span></header>
      ${photo}
      <div class="pbody"><span class="stag">${s.icon} ${esc(s.label)}</span>${p.title ? `<h4>${esc(p.title)}</h4>` : ''}<p>${esc(p.text)}</p>
      <div class="rar" title="レア度">${U.stars(p.rarity)}</div></div>
      <footer>${btn('wakaru')}${btn('oh')}${mine ? `<button class="link small del" data-del="${p.id}">消す</button>` : ''}</footer>
    </article>`;
  }
  function setMain(html) {
    const m = $('#main');
    if (m._html === html) return;
    const y = window.scrollY;
    m._html = html; m.innerHTML = html;
    window.scrollTo(0, y);
    Model.fillPhotos(m);
  }
  function renderAll() {
    const list = model.visible.slice().reverse().filter((p) => !feedDay || p.day === feedDay);
    setMain(`<div class="feedhd"><b>みんなの記録 ${model.visible.length}件</b>
      ${Object.keys(C.DAYS).length > 1 ? `<div class="seg">${[[0, 'ぜんぶ']].concat(Object.keys(C.DAYS).map((d) => [Number(d), 'DAY' + d])).map(([d, t]) => `<button data-day="${d}" class="${feedDay === d ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}</div>
      <p class="muted small">ピンときた記録に「わかる！」「おっ！」を。押された数だけスクリーンの文字が光り、カードのレア度が上がります。</p>
      ${list.map((p) => postCard(p, false)).join('') || '<p class="muted center">まだ記録がありません</p>'}`);
  }
  function renderMine() {
    const list = model.posts.filter((p) => p.pid === pid).reverse();
    const got = list.reduce((a, p) => a + p.wakaru.length + p.oh.length, 0);
    setMain(`<div class="feedhd"><b>じぶんの記録 ${list.length}件</b><span class="muted small">もらった反応 ${got}</span></div>
      ${list.map((p) => postCard(p, true) + (p.hidden ? '<p class="muted small">（この記録はスクリーンには出ていません）</p>' : '')).join('') || '<p class="muted center">「きろく」から送ってみましょう</p>'}`);
  }

  // ---------- クリック ----------
  async function onClick(e) {
    const t = e.target;
    const x = t.closest('[data-x]');
    if (t.closest('[data-icon]')) { joinIcon = t.closest('[data-icon]').dataset.icon; document.querySelectorAll('.ico').forEach((b) => b.classList.toggle('on', b.dataset.icon === joinIcon)); return; }
    if (t.closest('[data-spot]')) { const id = t.closest('[data-spot]').dataset.spot; draft.spot = draft.spot === id ? '' : id; saveDraft(); $('#spots').innerHTML = spotChips(); return; }
    if (t.closest('[data-sense]')) { draft.sense = t.closest('[data-sense]').dataset.sense; saveDraft(); document.querySelectorAll('.sense').forEach((b) => b.classList.toggle('on', b.dataset.sense === draft.sense)); return; }
    if (t.closest('[data-day]')) { feedDay = Number(t.closest('[data-day]').dataset.day); LS.set('g.feedDay', feedDay); renderAll(); return; }
    if (t.closest('#pad') && !x) {
      const r = $('#pad').getBoundingClientRect();
      draft.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      draft.my = Math.max(-1, Math.min(1, 1 - ((e.clientY - r.top) / r.height) * 2));
      saveDraft();
      const d = $('#paddot'); d.hidden = false; d.style.left = (draft.mx + 1) * 50 + '%'; d.style.top = (1 - draft.my) * 50 + '%';
      $('#padclear').hidden = false;
      return;
    }
    const rb = t.closest('[data-react]');
    if (rb && !rb.disabled) {
      const id = rb.dataset.id, type = rb.dataset.react, on = !rb.classList.contains('on');
      rb.classList.toggle('on', on);
      const b = rb.querySelector('b'); b.textContent = Math.max(0, (Number(b.textContent) || 0) + (on ? 1 : -1)) || '';
      const r = await Api.call({ action: 'react', pid, id, type, on });
      if (!r.ok) U.toast(r.error, true);
      Model.syncNow();
      return;
    }
    const del = t.closest('[data-del]');
    if (del) {
      if (!confirm('この記録を消しますか？（スクリーンからも消えます）')) return;
      const r = await Api.call({ action: 'del', pid, id: del.dataset.del });
      if (!r.ok) U.toast(r.error, true); else Model.syncNow();
      return;
    }
    if (!x) return;
    const k = x.dataset.x;
    if (k === 'reload') location.reload();
    else if (k === 'join') join(false);
    else if (k === 'claim') join(true);
    else if (k === 'other') { renderJoin(); $('#jname').focus(); }
    else if (k === 'gps') getGps();
    else if (k === 'gpsclear') { draft.gps = null; saveDraft(); $('#gpsinfo').innerHTML = gpsInfo(); }
    else if (k === 'photoclear') { draft.photo = ''; saveDraft(); $('#photobox').innerHTML = photoBox(); }
    else if (k === 'padclear') { draft.mx = draft.my = null; saveDraft(); $('#paddot').hidden = true; $('#padclear').hidden = true; }
    else if (k === 'send') send();
    else if (k === 'closesheet') $('#sheet').innerHTML = '';
    else if (k === 'odaiclose') { odai = []; LS.set('g.odai', []); const b = document.querySelector('.odai'); if (b) b.remove(); }
  }

  return { start };
})();
