// ============================================================
// 中身のデータ。文言・スポット・ルールはここだけを直す。
// ============================================================
window.CONTENT = {
  TITLE: '流域のきおく',
  SUB: '神戸・長田 丸山〜鵯越フィールドワーク（2026-12-12）',
  DAYS: { 1: '12/12 ルート' },
  DAY_DATES: { '2026-12-12': 1 }, // 日付（日本時間）→ 何日目か。ここに無い日は 0（日なし）

  // フィールドのスポット。ユーザーの Google マップのルート（2026-12-12 実施の徒歩ルート）の順。
  // 緯度経度は国土地理院の住所検索（住所の代表点）なので、すべて概算（approx: true）。
  // 当日、投影画面の地図で「スポット調整」をオンにして、ピンをドラッグすれば直せる（GAS に保存される）。
  SPOTS: [
    { id: 'maruyama-cc', day: 1, name: '丸山コミセン（集合）', lat: 34.685913, lng: 135.140182, approx: true },
    { id: 'maruyama-st', day: 1, name: '丸山駅', lat: 34.685776, lng: 135.144043, approx: true },
    { id: 'dainichi-pump', day: 1, name: '大日ポンプ場', lat: 34.68766, lng: 135.138367, approx: true },
    { id: 'maruyama-pump', day: 1, name: '丸山ポンプ場', lat: 34.691097, lng: 135.136002, approx: true },
    { id: 'villa-koyo', day: 1, name: 'ヴィラ光陽', lat: 34.689785, lng: 135.138062, approx: true },
    { id: 'maruyama-hosp', day: 1, name: '丸山病院', lat: 34.683174, lng: 135.139557, approx: true },
    { id: 'horikiri', day: 1, name: '堀切町', lat: 34.680595, lng: 135.141815, approx: true },
    { id: 'hiyodorigoe', day: 1, name: '鵯越駅', lat: 34.692978, lng: 135.142456, approx: true },
    { id: 'hikawa-park', day: 1, name: '桧川町公園（終点）', lat: 34.686985, lng: 135.140228, approx: true },
    { id: 'other', day: 0, name: 'その他・移動中', lat: null, lng: null }
  ],

  // 何で感じた？ → バーチャルの森に生えるもの
  SENSES: {
    see:    { label: '見た',       icon: '👁', grows: '鳥が飛ぶ', done: '鳥が飛びました',   color: '#1E5081' },
    hear:   { label: '聞いた',     icon: '👂', grows: '風が吹く', done: '風が吹きました',   color: '#3E95A8' },
    touch:  { label: 'さわった',   icon: '✋', grows: '木が生える', done: '木が1本生えました', color: '#1B5D52' },
    smell:  { label: 'におい・味', icon: '👃', grows: '花が咲く', done: '花が咲きました',   color: '#B8507A' },
    wonder: { label: '疑問・気づき', icon: '💡', grows: '芽が出る', done: '芽が出ました', color: '#8A7A12' }
  },
  SENSE_ORDER: ['see', 'hear', 'touch', 'smell', 'wonder'],

  // 2軸マトリクス（x: -1 ミクロ ↔ +1 マクロ、y: +1 理屈・構造 ↔ -1 感覚・エモい）
  AXES: {
    left: 'ミクロ', leftSub: '足元・水路・草木',
    right: 'マクロ', rightSub: '地形・山と海・流域全体',
    top: '理屈・構造の発見', bottom: '感覚・エモい体験'
  },

  REACTS: {
    wakaru: { label: 'わかる！', icon: '🤝' },
    oh:     { label: 'おっ！',   icon: '✨', sub: '新しい視点' }
  },

  // 参加者のアイコン
  ICONS: ['🦊', '🐟', '🐦', '🦌', '🐸', '🦉', '🐿️', '🐞', '🦋', '🐢', '🦆', '🐌', '🍄', '🌿', '🪨', '💧'],

  // バーチャルの森に、記録の件数に応じて出てくる生き物（件数, 絵文字, 場所）
  CREATURES: [
    [4, '🐟', 'river'], [8, '🐸', 'bank'], [12, '🦋', 'air'], [16, '🦌', 'land'],
    [20, '🐿️', 'land'], [25, '🦆', 'river'], [30, '🦉', 'tree'], [36, '🐞', 'land'],
    [42, '🐟', 'river'], [50, '🦌', 'land'], [60, '🦋', 'air']
  ],

  // 今回のテーマ（?odai=water,forest,living のように開くと、記録の画面のいちばん上にお題とヒントが出る）
  ODAI: {
    water:  { label: '水', title: '水のめぐりを確かめよう', hint: '川・水路・ポンプ場・排水。雨はどこへ流れていくのか、水の音やにおい、足もとの水のあと' },
    forest: { label: '森', title: '山の緑を確かめよう', hint: '背後の山並み、街の中の木々、公園の緑。山と街のさかい目はどこか' },
    living: { label: '暮らし', title: '暮らしのようすを確かめよう', hint: '坂と階段、家並み、駅・病院・ポンプ場など暮らしを支えるもの。ここで暮らす人の目線で' }
  },

  // 発見カードのレア度：★1 から、わかる！1点・おっ！2点の合計3点ごとに★が1つ増える（最大★5）
  rarity(w, o) { return Math.min(5, 1 + Math.floor((w + o * 2) / 3)); }
};
