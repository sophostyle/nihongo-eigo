
/* =========================================================
   日本語→英語 スペルクイズ - app.js
   4択クイズ版と同じ words.json を単語データとして使用します。
   ========================================================= */
(() => {
  "use strict";

  /* ---------- DOM参照 ---------- */
  const el = {
    screenStart: document.getElementById("screen-start"),
    screenQuiz: document.getElementById("screen-quiz"),
    screenResult: document.getElementById("screen-result"),

    dataStatus: document.getElementById("data-status"),
    roundOptions: document.getElementById("round-options"),
    countOptions: document.getElementById("count-options"),
    startBtn: document.getElementById("start-btn"),
    startHint: document.getElementById("start-hint"),
    mistakeBtn: document.getElementById("mistake-btn"),

    progressText: document.getElementById("progress-text"),
    scoreText: document.getElementById("score-text"),
    progressFill: document.getElementById("progress-fill"),

    promptDisplay: document.getElementById("prompt-display"),
    answerForm: document.getElementById("answer-form"),
    answerInput: document.getElementById("answer-input"),
    submitBtn: document.getElementById("submit-btn"),

    feedback: document.getElementById("feedback"),
    replayRow: document.getElementById("replay-row"),
    speakBtn: document.getElementById("speak-btn"),
    speechNote: document.getElementById("speech-note"),
    nextBtn: document.getElementById("next-btn"),

    scoreFraction: document.getElementById("score-fraction"),
    scoreRate: document.getElementById("score-rate"),
    wrongSection: document.getElementById("wrong-section"),
    wrongList: document.getElementById("wrong-list"),
    reviewBtn: document.getElementById("review-btn"),
    retryBtn: document.getElementById("retry-btn"),
    homeBtn: document.getElementById("home-btn"),
  };

  /* ---------- 状態 ---------- */
  const state = {
    allWords: [],
    selectedRounds: [],     // 選択中の回（空 = すべて）
    selectedCount: 20,
    sessionWords: [],
    currentIndex: 0,
    correctCount: 0,
    wrongWords: [],      // {english, japanese, userAnswer}
    answered: false,
    lastResultWrongWords: [],
  };

  const SPEECH_SUPPORTED = "speechSynthesis" in window;

  /* ---------- まちがえた問題の記録（mistakes.js） ---------- */
  const MEMO = "nihongo-eigo";
  // 単語（文）ごとに記録する。words.json を差しかえても、同じ単語なら記録が続く
  function idOf(w) {
    return w.english + "|" + w.japanese;
  }

  /* ---------- データ読み込み ---------- */
  async function loadWords() {
    try {
      const res = await fetch("words.json");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();

      if (!Array.isArray(data)) throw new Error("words.json の形式が不正です");

      const valid = data.filter(
        (w) => w && typeof w.english === "string" && typeof w.japanese === "string" &&
               w.english.trim() !== "" && w.japanese.trim() !== ""
      );

      state.allWords = valid;

      if (valid.length < 1) {
        showDataError("問題データがありません。words.json を確認してください。");
        return;
      }

      if (valid.length !== data.length) {
        el.dataStatus.textContent = `注意: words.json 内に読み込めない項目が ${data.length - valid.length} 件ありました。`;
      }

      state.selectedRounds = loadRounds();
      renderRoundOptions();
      el.startBtn.disabled = false;
    } catch (err) {
      console.error(err);
      showDataError(
        "words.json を読み込めませんでした。ブラウザで直接 index.html を開いている場合、" +
        "ローカルサーバーやホスティング経由（Vercel等）で開き直してください。"
      );
    }
  }

  function showDataError(message) {
    el.dataStatus.textContent = message;
    el.startHint.textContent = "";
    el.startBtn.disabled = true;
  }

  /* ---------- ユーティリティ ---------- */
  function shuffle(array) {
    const a = array.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 答えの比較用に文字列をそろえる。次の違いは正解として扱う:
  //  - 大文字・小文字、前後や連続する空白
  //  - 「~」「～」「...」（例: "try to ~" の答えに "try to" でもOK）
  //  - 文末などの記号 . , ! ? （例: "Happy Birthday!" に "happy birthday" でもOK）
  //  - アポストロフィの種類（' と ’）
  //  - ハイフン（thirty-eight と thirty eight）
  function normalizeAnswer(str) {
    return str
      .toLowerCase()
      .replace(/[\u2018\u2019\u02BC\u0060\u00B4]/g, "'")   // ’ ‘ ` ´ → '
      .replace(/[~\uFF5E\u301C\u2026]/g, " ")               // ~ ～ 〜 … → 空白
      .replace(/[.,!?;:"\u201C\u201D]/g, " ")                // 句読点などを除去
      .replace(/-/g, " ")                                     // ハイフン → 空白
      .replace(/\s+/g, " ")
      .trim();
  }

  // "cook [make] dinner" のように [ ] で言い換えが書かれている答えを、
  // "cook dinner" と "make dinner" の両方に展開する（[ ] が無ければそのまま1つ）
  function expandAnswerVariants(answer) {
    const m = answer.match(/(\S+)\s*\[([^\]]+)\]/);
    if (!m) return [answer];
    const withFirst = answer.replace(m[0], m[1]);
    const withAlt = answer.replace(m[0], m[2]);
    return [...expandAnswerVariants(withFirst), ...expandAnswerVariants(withAlt)];
  }

  function isAnswerCorrect(userInput, correctEnglish) {
    const user = normalizeAnswer(userInput);
    if (user === "") return false;
    // 表示されている形そのまま（[ ] つき）で入力された場合も正解にする
    const variants = [correctEnglish, ...expandAnswerVariants(correctEnglish)];
    return variants.some((variant) => normalizeAnswer(variant) === user);
  }

  function speak(text) {
    if (!SPEECH_SUPPORTED) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn("音声再生に失敗しました:", err);
    }
  }

  function pickSessionWords(count) {
    // ふつうは選んだ範囲から、「まちがえた問題だけ」のときは記録にある問題だけから出す
    return Mistakes.pick(MEMO, shuffle(wordsInSelectedRounds()), count, idOf);
  }

  /* ---------- 画面遷移・レンダリング ---------- */
  function showScreen(name) {
    el.screenStart.classList.toggle("hidden", name !== "start");
    el.screenQuiz.classList.toggle("hidden", name !== "quiz");
    el.screenResult.classList.toggle("hidden", name !== "result");
  }

  /* ---------- 回の選択（words.json の round からボタンを作る） ---------- */
  const ROUNDS_KEY = "rounds-v1:" + MEMO;

  function roundList() {
    return Array.from(new Set(state.allWords.map((w) => w.round).filter(Number.isInteger)));
  }

  // 前に選んだ回を思い出す。はじめてのときは最初の回だけ
  function loadRounds() {
    const rounds = roundList();
    try {
      const saved = JSON.parse(window.localStorage.getItem(ROUNDS_KEY));
      if (Array.isArray(saved)) {
        const kept = saved.filter((r) => rounds.includes(r));
        if (saved.length === 0 || kept.length > 0) return kept;
      }
    } catch (e) { /* 読めないときは最初の回にする */ }
    return rounds.slice(0, 1);
  }

  function saveRounds() {
    try {
      window.localStorage.setItem(ROUNDS_KEY, JSON.stringify(state.selectedRounds));
    } catch (e) { /* 保存できないときは何もしない */ }
  }

  function wordsInSelectedRounds() {
    if (state.selectedRounds.length === 0) return state.allWords;
    return state.allWords.filter((w) => state.selectedRounds.includes(w.round));
  }

  function renderRoundOptions() {
    el.roundOptions.innerHTML = "";
    ["all", ...roundList()].forEach((round) => {
      const btn = document.createElement("button");
      const selected = round === "all" ? state.selectedRounds.length === 0 : state.selectedRounds.includes(round);
      btn.type = "button";
      btn.className = "count-btn" + (selected ? " is-selected" : "");
      btn.dataset.round = round;
      btn.setAttribute("aria-pressed", String(selected));
      btn.textContent = round === "all" ? "すべて" : `第${round}回`;
      el.roundOptions.appendChild(btn);
    });
    const words = wordsInSelectedRounds();
    el.startHint.textContent = `選んだ範囲：${words.length} 語`;
    Mistakes.showButton(MEMO, words, idOf);
  }

  function renderCountOptions() {
    const buttons = el.countOptions.querySelectorAll(".count-btn");
    buttons.forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.count === String(state.selectedCount));
    });
  }

  function renderQuestion() {
    state.answered = false;
    const word = state.sessionWords[state.currentIndex];

    const total = state.sessionWords.length;
    const current = state.currentIndex + 1;
    el.progressText.textContent = `第 ${current} 問 / ${total} 問`;
    el.scoreText.textContent = `正解 ${state.correctCount}`;
    el.progressFill.style.width = `${((current - 1) / total) * 100}%`;

    el.promptDisplay.textContent = word.japanese;

    el.speechNote.classList.toggle("hidden", SPEECH_SUPPORTED);

    // 入力欄をリセットして有効化・フォーカス
    el.answerInput.value = "";
    el.answerInput.disabled = false;
    el.answerInput.classList.remove("is-correct", "is-wrong");
    el.submitBtn.disabled = false;
    el.submitBtn.classList.remove("hidden");

    el.feedback.className = "feedback hidden";
    el.feedback.innerHTML = "";
    el.replayRow.classList.add("hidden");
    el.nextBtn.classList.add("hidden");

    // モバイルでキーボードが自動で開くようフォーカス
    window.setTimeout(() => el.answerInput.focus(), 50);
  }

  function handleSubmit() {
    if (state.answered) return;
    const word = state.sessionWords[state.currentIndex];
    const userAnswerRaw = el.answerInput.value;

    if (userAnswerRaw.trim() === "") {
      el.answerInput.focus();
      return;
    }

    state.answered = true;
    el.answerInput.disabled = true;
    el.submitBtn.disabled = true;

    // also：同じ日本語になる別の単語（movie と film など）も正解にする
    const other = (word.also || []).find((w) => isAnswerCorrect(userAnswerRaw, w));
    const isCorrect = isAnswerCorrect(userAnswerRaw, word.english) || Boolean(other);
    Mistakes.record(MEMO, idOf(word), isCorrect);

    if (isCorrect) {
      state.correctCount++;
      el.answerInput.classList.add("is-correct");
      el.feedback.className = "feedback is-correct";
      el.feedback.textContent = "正解！";
      if (other) {
        const note = document.createElement("span");
        note.className = "feedback-sub";
        note.textContent = `この問題の単語は ${word.english} です。どちらでも正解です。`;
        el.feedback.appendChild(note);
      }
    } else {
      el.answerInput.classList.add("is-wrong");
      el.feedback.className = "feedback is-wrong";
      el.feedback.innerHTML = `不正解<span class="feedback-sub">正解：${word.english}</span>`;
      state.wrongWords.push({
        english: word.english,
        japanese: word.japanese,
        also: word.also,
        userAnswer: userAnswerRaw.trim(),
      });
    }

    el.scoreText.textContent = `正解 ${state.correctCount}`;
    const total = state.sessionWords.length;
    el.progressFill.style.width = `${((state.currentIndex + 1) / total) * 100}%`;

    if (SPEECH_SUPPORTED) {
      el.replayRow.classList.remove("hidden");
    }
    speak(word.english);

    const isLast = state.currentIndex === state.sessionWords.length - 1;
    el.nextBtn.textContent = isLast ? "結果を見る" : "次の問題";
    el.nextBtn.classList.remove("hidden");
  }

  function goToNextQuestion() {
    state.currentIndex++;
    if (state.currentIndex >= state.sessionWords.length) {
      showResult();
    } else {
      renderQuestion();
    }
  }

  function showResult() {
    if (SPEECH_SUPPORTED) window.speechSynthesis.cancel();

    const total = state.sessionWords.length;
    const percent = total > 0 ? Math.round((state.correctCount / total) * 100) : 0;

    el.scoreFraction.textContent = `${state.correctCount} / ${total} 正解`;
    el.scoreRate.textContent = `${percent}%`;

    state.lastResultWrongWords = state.wrongWords.slice();

    if (state.lastResultWrongWords.length > 0) {
      el.wrongSection.classList.remove("hidden");
      el.reviewBtn.classList.remove("hidden");
      el.wrongList.innerHTML = "";
      state.lastResultWrongWords.forEach((w) => {
        const li = document.createElement("li");
        li.innerHTML = `
          <div class="w-ja"></div>
          <div class="w-row">
            <span class="w-correct"></span>
            <span class="w-yours"></span>
          </div>
        `;
        li.querySelector(".w-ja").textContent = w.japanese;
        li.querySelector(".w-correct").textContent = `正解: ${w.english}`;
        li.querySelector(".w-yours").textContent = `あなたの解答: ${w.userAnswer || "(未入力)"}`;
        el.wrongList.appendChild(li);
      });
    } else {
      el.wrongSection.classList.add("hidden");
      el.reviewBtn.classList.add("hidden");
      el.wrongList.innerHTML = "";
    }

    Mistakes.showRetry(MEMO, wordsInSelectedRounds(), idOf);
    showScreen("result");
  }

  /* ---------- イベントハンドラ ---------- */
  function startQuiz(count) {
    state.sessionWords = pickSessionWords(count);
    state.currentIndex = 0;
    state.correctCount = 0;
    state.wrongWords = [];

    if (state.sessionWords.length === 0) {
      showDataError("出題できる単語がありません。");
      showScreen("start");
      return;
    }

    showScreen("quiz");
    renderQuestion();
  }

  function startReview() {
    const reviewSource = state.lastResultWrongWords;
    if (reviewSource.length === 0) return;

    // 復習セッションでは japanese/english をそのまま単語として再利用
    state.sessionWords = shuffle(reviewSource.map((w) => ({ english: w.english, japanese: w.japanese, also: w.also })));
    state.currentIndex = 0;
    state.correctCount = 0;
    state.wrongWords = [];

    showScreen("quiz");
    renderQuestion();
  }

  el.roundOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    const round = Number(btn.dataset.round);
    if (btn.dataset.round === "all") state.selectedRounds = [];
    else if (state.selectedRounds.includes(round)) state.selectedRounds = state.selectedRounds.filter((r) => r !== round);
    else state.selectedRounds = [...state.selectedRounds, round];
    saveRounds();
    renderRoundOptions();
  });

  el.homeBtn.addEventListener("click", () => {
    renderRoundOptions();
    showScreen("start");
  });

  el.countOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    const raw = btn.dataset.count;
    state.selectedCount = raw === "all" ? "all" : Number(raw);
    renderCountOptions();
  });

  el.startBtn.addEventListener("click", () => {
    Mistakes.setOnly(false);
    startQuiz(state.selectedCount);
  });

  el.mistakeBtn.addEventListener("click", () => {
    Mistakes.setOnly(true);
    startQuiz(state.selectedCount);
  });

  el.answerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSubmit();
  });

  el.speakBtn.addEventListener("click", () => {
    const word = state.sessionWords[state.currentIndex];
    if (word) speak(word.english);
  });

  el.nextBtn.addEventListener("click", goToNextQuestion);

  el.retryBtn.addEventListener("click", () => {
    startQuiz(state.selectedCount);
  });

  el.reviewBtn.addEventListener("click", startReview);

  // 回答後、Enterキーで次の問題へ進めるようにする
  document.addEventListener("keydown", (e) => {
    if (el.screenQuiz.classList.contains("hidden")) return;
    if (!state.answered) return;
    if (e.key === "Enter" && !el.nextBtn.classList.contains("hidden")) {
      el.nextBtn.click();
    }
  });

  /* ---------- 初期化 ---------- */
  renderCountOptions();
  loadWords();
})();
