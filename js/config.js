// 神戸用の GAS（新しい Google スプレッドシート）をデプロイしたら、ウェブアプリの URL（https://script.google.com/macros/s/……/exec）をここに入れる。
// 空のままだと「模擬モード」（このブラウザの中だけで動く確認用）になる。
// ※荒川版の URL は入れないこと（荒川のシートに神戸の記録が混ざる）。
window.APP_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbzTDxdqm0SqbaRGdwwHWGpWEryR5YgsJbIN2QX_1RYUnZ4qJx7nI7321qmhHsH0OgDXQw/exec",
  // QRに載せる参加者用URL。空なら、いま開いているページのURL（?host を外したもの）を使う
  PUBLIC_URL: "",
};
