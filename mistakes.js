/* =========================================================
   mistakes.js - まちがえた問題を覚えておいて、それだけを出せるようにする
   （社会・理科・英語のアプリで同じファイルを使っています）

   記録はこの端末のブラウザの中（localStorage）だけに残ります。
   サーバーには何も送りません。

   ・まちがえた問題は「まだ覚えていない問題」として記録する
   ・あとで 2 回続けて正解したら記録から消す（覚えた扱い）
   ・ふつうの出題には混ぜない。スタート画面の「まちがえた問題だけ」ボタン
     （#mistake-btn）を押したときに、選んだ範囲の記録にある問題だけを出す

   使い方（app.js から）:
     Mistakes.showButton("アプリ名", 候補, 問題→ID)   … スタート画面のボタンの更新
     Mistakes.setOnly(true / false)   … まちがえた問題だけを出すか
     Mistakes.pick("アプリ名", シャッフル済みの候補, 出題数, 問題→ID)
     Mistakes.record("アプリ名", ID, 正解したか)
     Mistakes.showRetry("アプリ名", 候補, 問題→ID)    … 結果画面のボタンの更新
   ========================================================= */
(function () {
  "use strict";

  var PREFIX = "mistakes-v1:";
  var STREAK_TO_CLEAR = 2; // 2回続けて正解したら覚えた扱い

  var only = false;        // 「まちがえた問題だけ」で出しているか

  function load(app) {
    try {
      var raw = window.localStorage.getItem(PREFIX + app);
      var data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (e) {
      return {};
    }
  }

  function save(app, data) {
    try {
      window.localStorage.setItem(PREFIX + app, JSON.stringify(data));
    } catch (e) {
      /* 保存できない（プライベートブラウズなど）ときは何もしない */
    }
  }

  function shuffle(array) {
    var a = array.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // 答えを記録する
  function record(app, id, correct) {
    if (!id) return;
    var data = load(app);
    var e = data[id];
    if (!correct) {
      data[id] = { w: (e ? e.w : 0) + 1, s: 0, t: Date.now() };
    } else if (e) {
      e.s = (e.s || 0) + 1;
      if (e.s >= STREAK_TO_CLEAR) delete data[id];
    } else {
      return; // 記録にない問題の正解は、何も残さない
    }
    save(app, data);
  }

  // 自分で「正解にする」に直したとき：直前の「まちがえた」を取り消す
  function undoWrong(app, id) {
    var data = load(app);
    var e = data[id];
    if (!e) return;
    if (e.w <= 1) delete data[id];
    else { e.w -= 1; e.s = 0; }
    save(app, data);
  }

  function pendingIn(app, pool, idOf) {
    var data = load(app);
    var seen = {};
    return pool.filter(function (q) {
      var id = idOf(q);
      if (seen["#" + id]) return false; // 同じ問題が2つの範囲にあっても1問と数える
      seen["#" + id] = true;
      return Object.prototype.hasOwnProperty.call(data, id);
    });
  }

  function setOnly(value) { only = Boolean(value); }
  function isOnly() { return only; }

  // 出題する問題を選ぶ。pool はシャッフル済みの候補
  function pick(app, pool, count, idOf) {
    var from = only ? shuffle(pendingIn(app, pool, idOf)) : pool;
    if (count === "all" || from.length <= count) return from;
    return shuffle(from.slice(0, count));
  }

  function isPending(app, id) {
    return Object.prototype.hasOwnProperty.call(load(app), id);
  }

  function setText(id, text) {
    var node = document.getElementById(id);
    if (node) node.textContent = text;
  }

  // スタート画面：選んだ範囲に記録があるときだけ「まちがえた問題だけ」ボタンを出す
  function showButton(app, pool, idOf) {
    var n = pendingIn(app, pool, idOf).length;
    var btn = document.getElementById("mistake-btn");
    if (btn) {
      btn.textContent = "まちがえた問題だけ（" + n + "問）";
      btn.classList.toggle("hidden", n === 0);
    }
    setText("mistake-hint", n > 0 ? "2回続けて正解すると、ここから消えます。" : "");
  }

  // 結果画面：「まちがえた問題だけ」のときは残りの数を出し、残りがなければボタンを消す
  function showRetry(app, pool, idOf) {
    var btn = document.getElementById("retry-btn");
    if (!btn) return;
    var n = pendingIn(app, pool, idOf).length;
    btn.textContent = only ? "まちがえた問題をもう一度（残り " + n + "問）" : "もう一度挑戦";
    btn.classList.toggle("hidden", only && n === 0);
    // 似たボタンが2つ並ばないように、このときは「間違えた問題だけ復習する」を隠す
    var review = document.getElementById("review-btn");
    if (only && review) review.classList.add("hidden");
  }

  // iPhone などで記録が自動で消されにくくなるよう、保存の継続をお願いしておく
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch (e) { /* 対応していなければ何もしない */ }

  window.Mistakes = {
    record: record,
    undoWrong: undoWrong,
    pick: pick,
    setOnly: setOnly,
    isOnly: isOnly,
    showButton: showButton,
    showRetry: showRetry,
    isPending: isPending,
  };
})();
