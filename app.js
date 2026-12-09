import { LESSONS } from "./data.js";

const STORAGE_KEY = "chana_eng3_s1_v1";

const DEFAULT_PERSISTED = {
  masteredIds: [],
  reviewIds: [],
  quizPassedUnits: [],
  rate: 1,
  repeatTwice: false,
  activeLessonId: LESSONS[0].id
};

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED };
    const parsed = JSON.parse(raw);
    const validLesson = LESSONS.some((l) => l.id === parsed.activeLessonId)
      ? parsed.activeLessonId
      : LESSONS[0].id;
    return {
      masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
      reviewIds: Array.isArray(parsed.reviewIds) ? parsed.reviewIds : [],
      quizPassedUnits: Array.isArray(parsed.quizPassedUnits) ? parsed.quizPassedUnits : [],
      rate: parsed.rate === 0.75 ? 0.75 : 1,
      repeatTwice: Boolean(parsed.repeatTwice),
      activeLessonId: validLesson
    };
  } catch {
    return { ...DEFAULT_PERSISTED };
  }
}

const persisted = loadState();

const state = {
  activeLessonId: persisted.activeLessonId,
  activeMode: "flashcards", // "flashcards" | "list" | "quiz"
  filter: "all", // "all" | "expression" | "word" | "review"
  cardOrderIds: [],
  cardIndex: 0,
  isFlipped: false,
  masteredSet: new Set(persisted.masteredIds),
  reviewSet: new Set(persisted.reviewIds),
  quizPassedSet: new Set(persisted.quizPassedUnits),
  rate: persisted.rate,
  repeatTwice: persisted.repeatTwice,
  speakingTargetId: null,
  isAutoplaying: false,
  autoplayToken: 0,
  resetArmed: false,
  resetTimerId: null,
  quiz: null
};

function saveState() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        masteredIds: Array.from(state.masteredSet),
        reviewIds: Array.from(state.reviewSet),
        quizPassedUnits: Array.from(state.quizPassedSet),
        rate: state.rate,
        repeatTwice: state.repeatTwice,
        activeLessonId: state.activeLessonId
      })
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
}

// DOM References
const els = {
  totalMasteredText: document.getElementById("total-mastered-text"),
  totalProgressFill: document.getElementById("total-progress-fill"),
  btnRateSlow: document.getElementById("btn-rate-slow"),
  btnRateNormal: document.getElementById("btn-rate-normal"),
  ttsNotice: document.getElementById("tts-notice"),
  lessonNav: document.getElementById("lesson-nav"),
  unitNumberTag: document.getElementById("unit-number-tag"),
  unitStampBadge: document.getElementById("unit-stamp-badge"),
  unitTitleEn: document.getElementById("unit-title-en"),
  unitSubtitle: document.getElementById("unit-subtitle"),
  unitProgressText: document.getElementById("unit-progress-text"),
  unitProgressFill: document.getElementById("unit-progress-fill"),
  btnResetUnit: document.getElementById("btn-reset-unit"),
  tabFlashcards: document.getElementById("tab-flashcards"),
  tabList: document.getElementById("tab-list"),
  tabQuiz: document.getElementById("tab-quiz"),
  panelFlashcards: document.getElementById("panel-flashcards"),
  panelList: document.getElementById("panel-list"),
  panelQuiz: document.getElementById("panel-quiz"),
  filterPills: Array.from(document.querySelectorAll(".filter-pill")),
  filterReviewPill: document.getElementById("filter-review-pill"),
  btnShuffle: document.getElementById("btn-shuffle"),
  flashcardEmpty: document.getElementById("flashcard-empty"),
  emptyStateTitle: document.getElementById("empty-state-title"),
  btnShowAllCards: document.getElementById("btn-show-all-cards"),
  flashcardStageWrap: document.getElementById("flashcard-stage-wrap"),
  flashcard: document.getElementById("flashcard"),
  cardTypeFront: document.getElementById("card-type-front"),
  cardStatusFront: document.getElementById("card-status-front"),
  cardEmojiFront: document.getElementById("card-emoji-front"),
  cardEnglishFront: document.getElementById("card-english-front"),
  btnSpeakFront: document.getElementById("btn-speak-front"),
  cardTypeBack: document.getElementById("card-type-back"),
  btnSpeakBackWord: document.getElementById("btn-speak-back-word"),
  cardEmojiBack: document.getElementById("card-emoji-back"),
  cardEnglishBack: document.getElementById("card-english-back"),
  cardKoreanBack: document.getElementById("card-korean-back"),
  btnSpeakExample: document.getElementById("btn-speak-example"),
  cardExampleEn: document.getElementById("card-example-en"),
  cardExampleKo: document.getElementById("card-example-ko"),
  cardTip: document.getElementById("card-tip"),
  btnPrevCard: document.getElementById("btn-prev-card"),
  cardCounter: document.getElementById("card-counter"),
  btnNextCard: document.getElementById("btn-next-card"),
  btnMarkReview: document.getElementById("btn-mark-review"),
  btnMarkMastered: document.getElementById("btn-mark-mastered"),
  btnAutoplay: document.getElementById("btn-autoplay"),
  autoplayLabel: document.getElementById("autoplay-label"),
  toggleRepeat: document.getElementById("toggle-repeat"),
  autoplayStatus: document.getElementById("autoplay-status"),
  listExpressionsTitle: document.getElementById("list-expressions-title"),
  listWordsTitle: document.getElementById("list-words-title"),
  listExpressions: document.getElementById("list-expressions"),
  listWords: document.getElementById("list-words"),
  quizBox: document.getElementById("quiz-box")
};

// Web Speech API Helper
const supportsTTS =
  typeof window !== "undefined" &&
  "speechSynthesis" in window &&
  typeof window.SpeechSynthesisUtterance === "function";

let cachedVoice = null;

function pickEnglishVoice() {
  if (!supportsTTS) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const preferred =
    voices.find((v) => v.lang === "en-US" && /natural|google|samantha|aria|jenny/i.test(v.name)) ||
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("en-us")) ||
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("en"));

  cachedVoice = preferred || null;
  return cachedVoice;
}

if (supportsTTS) {
  pickEnglishVoice();
  window.speechSynthesis.addEventListener("voiceschanged", pickEnglishVoice);
} else if (els.ttsNotice) {
  els.ttsNotice.hidden = false;
}

function setSpeakingHighlight(targetId) {
  state.speakingTargetId = targetId;
  els.btnSpeakFront.classList.toggle("is-speaking", targetId === "card-front");
  els.btnSpeakBackWord.classList.toggle("is-speaking", targetId === "card-back-word");
  els.btnSpeakExample.classList.toggle("is-speaking", targetId === "card-example");

  document.querySelectorAll("[data-speak-id]").forEach((node) => {
    node.classList.toggle("is-speaking", node.dataset.speakId === targetId);
  });
  document.querySelectorAll("[data-row-id]").forEach((row) => {
    const isSpeakingRow = `row-${row.dataset.rowId}` === targetId;
    row.classList.toggle("is-speaking-row", isSpeakingRow);
    if (isSpeakingRow && state.isAutoplaying) {
      row.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
}

function stopSpeech() {
  state.autoplayToken += 1;
  state.isAutoplaying = false;
  if (supportsTTS) {
    window.speechSynthesis.cancel();
  }
  setSpeakingHighlight(null);
  updateAutoplayUI();
}

function speakOnce(text, targetId, token) {
  return new Promise((resolve) => {
    if (!supportsTTS) {
      resolve();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = cachedVoice || pickEnglishVoice();
    if (voice) {
      utterance.voice = voice;
    }
    utterance.lang = (voice && voice.lang) || "en-US";
    utterance.rate = state.rate;
    utterance.pitch = 1;

    setSpeakingHighlight(targetId);

    const finish = () => {
      if (token === undefined || token === state.autoplayToken) {
        if (state.speakingTargetId === targetId) {
          setSpeakingHighlight(null);
        }
      }
      resolve();
    };

    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  });
}

function speakSingle(text, targetId) {
  stopSpeech();
  if (!supportsTTS) return;
  speakOnce(text, targetId);
}

function waitMs(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function startAutoplay() {
  if (!supportsTTS) return;
  const lesson = getActiveLesson();
  stopSpeech();

  const token = state.autoplayToken;
  state.isAutoplaying = true;
  updateAutoplayUI();

  const repeatCount = state.repeatTwice ? 2 : 1;

  for (let i = 0; i < lesson.items.length; i += 1) {
    if (token !== state.autoplayToken) return;
    const item = lesson.items[i];
    els.autoplayStatus.textContent = `재생 중 (${i + 1} / ${lesson.items.length}): ${item.en}`;

    for (let r = 0; r < repeatCount; r += 1) {
      if (token !== state.autoplayToken) return;
      await speakOnce(item.en, `row-${item.id}`, token);
      if (token !== state.autoplayToken) return;
      await waitMs(r === 0 && repeatCount === 2 ? 450 : 650);
    }
  }

  if (token === state.autoplayToken) {
    state.isAutoplaying = false;
    setSpeakingHighlight(null);
    updateAutoplayUI("단원 전체 듣기를 마쳤어요.");
  }
}

function updateAutoplayUI(customMessage = "") {
  els.btnAutoplay.classList.toggle("is-playing", state.isAutoplaying);
  els.autoplayLabel.textContent = state.isAutoplaying ? "듣기 멈추기" : "전체 이어 듣기";
  if (!state.isAutoplaying) {
    els.autoplayStatus.textContent = customMessage;
  }
}

// Helpers
function getActiveLesson() {
  return LESSONS.find((l) => l.id === state.activeLessonId) || LESSONS[0];
}

function getAllItemsCount() {
  return LESSONS.reduce((sum, lesson) => sum + lesson.items.length, 0);
}

function getFilteredBaseItems(lesson) {
  if (state.filter === "expression") {
    return lesson.items.filter((item) => item.type === "expression");
  }
  if (state.filter === "word") {
    return lesson.items.filter((item) => item.type === "word");
  }
  if (state.filter === "review") {
    return lesson.items.filter((item) => state.reviewSet.has(item.id));
  }
  return lesson.items;
}

function resetCardOrderForLesson(shuffle = false) {
  const lesson = getActiveLesson();
  const base = getFilteredBaseItems(lesson).map((item) => item.id);
  if (shuffle) {
    for (let i = base.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
  }
  state.cardOrderIds = base;
  state.cardIndex = 0;
  state.isFlipped = false;
}

function getOrderedCards() {
  const lesson = getActiveLesson();
  const itemMap = new Map(lesson.items.map((item) => [item.id, item]));
  const allowedIds = new Set(getFilteredBaseItems(lesson).map((item) => item.id));
  return state.cardOrderIds
    .filter((id) => allowedIds.has(id))
    .map((id) => itemMap.get(id))
    .filter(Boolean);
}

function applyUnitTheme(lesson) {
  const root = document.documentElement.style;
  root.setProperty("--unit-accent", lesson.accent);
  root.setProperty("--unit-accent-soft", lesson.accentSoft);
  root.setProperty("--unit-accent-ink", lesson.accentInk);
}

function disarmResetButton() {
  if (state.resetTimerId !== null) {
    window.clearTimeout(state.resetTimerId);
    state.resetTimerId = null;
  }
  state.resetArmed = false;
  els.btnResetUnit.classList.remove("is-confirming");
  els.btnResetUnit.textContent = "단원 기록 초기화";
}

// Rendering
function renderHeaderAndNav() {
  const totalItems = getAllItemsCount();
  const totalMastered = state.masteredSet.size;
  const totalPct = totalItems > 0 ? Math.round((totalMastered / totalItems) * 100) : 0;

  els.totalMasteredText.textContent = `${totalMastered} / ${totalItems}`;
  els.totalProgressFill.style.width = `${totalPct}%`;

  els.btnRateSlow.classList.toggle("is-active", state.rate === 0.75);
  els.btnRateNormal.classList.toggle("is-active", state.rate === 1);
  els.toggleRepeat.checked = state.repeatTwice;

  els.lessonNav.innerHTML = "";
  LESSONS.forEach((lesson) => {
    const masteredInLesson = lesson.items.filter((item) => state.masteredSet.has(item.id)).length;
    const isCompleted = masteredInLesson === lesson.items.length || state.quizPassedSet.has(lesson.id);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lesson-btn";
    if (lesson.id === state.activeLessonId) {
      btn.classList.add("is-active");
    }
    btn.dataset.lessonId = lesson.id;

    const top = document.createElement("div");
    top.className = "lesson-btn-top";

    const num = document.createElement("span");
    num.className = "lesson-btn-num";
    num.textContent = `Lesson ${lesson.number}`;

    const rightMeta = document.createElement("span");
    rightMeta.className = "lesson-btn-count";
    rightMeta.textContent = `${masteredInLesson}/${lesson.items.length}`;

    top.append(num);
    if (isCompleted) {
      const doneDot = document.createElement("span");
      doneDot.className = "lesson-btn-done";
      doneDot.title = "학습 완료";
      top.append(doneDot);
    } else {
      top.append(rightMeta);
    }

    const title = document.createElement("span");
    title.className = "lesson-btn-title";
    title.textContent = lesson.titleKo;

    btn.append(top, title);
    btn.addEventListener("click", () => selectLesson(lesson.id));
    els.lessonNav.append(btn);
  });
}

function renderUnitBanner() {
  const lesson = getActiveLesson();
  applyUnitTheme(lesson);

  const masteredInUnit = lesson.items.filter((item) => state.masteredSet.has(item.id)).length;
  const pct = Math.round((masteredInUnit / lesson.items.length) * 100);

  els.unitNumberTag.textContent = `Lesson ${lesson.number}`;
  els.unitStampBadge.hidden = !state.quizPassedSet.has(lesson.id);
  els.unitTitleEn.textContent = lesson.titleEn;
  els.unitSubtitle.textContent = `${lesson.titleKo} · ${lesson.topic}`;
  els.unitProgressText.textContent = `${masteredInUnit} / ${lesson.items.length}`;
  els.unitProgressFill.style.width = `${pct}%`;
}

function renderModeTabs() {
  const tabs = [
    { key: "flashcards", tab: els.tabFlashcards, panel: els.panelFlashcards },
    { key: "list", tab: els.tabList, panel: els.panelList },
    { key: "quiz", tab: els.tabQuiz, panel: els.panelQuiz }
  ];

  tabs.forEach(({ key, tab, panel }) => {
    const active = state.activeMode === key;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    panel.hidden = !active;
  });
}

function renderFlashcards() {
  const lesson = getActiveLesson();
  const reviewCount = lesson.items.filter((item) => state.reviewSet.has(item.id)).length;
  if (els.filterReviewPill) {
    els.filterReviewPill.textContent = reviewCount > 0 ? `복습할 카드 (${reviewCount})` : "복습할 카드";
  }

  els.filterPills.forEach((pill) => {
    pill.classList.toggle("is-active", pill.dataset.filter === state.filter);
  });

  const cards = getOrderedCards();
  if (cards.length === 0) {
    els.flashcardEmpty.hidden = false;
    els.flashcardStageWrap.hidden = true;
    els.emptyStateTitle.textContent =
      state.filter === "review"
        ? "복습할 카드가 아직 없어요."
        : "선택한 조건에 맞는 카드가 없어요.";
    return;
  }

  els.flashcardEmpty.hidden = true;
  els.flashcardStageWrap.hidden = false;

  if (state.cardIndex >= cards.length) {
    state.cardIndex = cards.length - 1;
  }
  const item = cards[state.cardIndex];
  const typeText = item.type === "expression" ? "핵심 표현" : "핵심 단어";
  const isMastered = state.masteredSet.has(item.id);
  const isReview = state.reviewSet.has(item.id);

  els.flashcard.classList.toggle("is-flipped", state.isFlipped);
  els.flashcard.setAttribute("aria-pressed", String(state.isFlipped));

  els.cardTypeFront.textContent = typeText;
  els.cardTypeBack.textContent = typeText;
  els.cardEmojiFront.textContent = item.emoji;
  els.cardEmojiBack.textContent = item.emoji;
  els.cardEnglishFront.textContent = item.en;
  els.cardEnglishBack.textContent = item.en;
  els.cardKoreanBack.textContent = item.ko;
  els.cardExampleEn.textContent = item.exampleEn;
  els.cardExampleKo.textContent = item.exampleKo;
  els.cardTip.textContent = `학습 팁: ${item.tip}`;

  if (isMastered) {
    els.cardStatusFront.hidden = false;
    els.cardStatusFront.textContent = "외웠어요";
    els.cardStatusFront.classList.remove("is-review");
  } else if (isReview) {
    els.cardStatusFront.hidden = false;
    els.cardStatusFront.textContent = "복습 필요";
    els.cardStatusFront.classList.add("is-review");
  } else {
    els.cardStatusFront.hidden = true;
  }

  els.cardCounter.textContent = `${state.cardIndex + 1} / ${cards.length}`;
  els.btnPrevCard.disabled = state.cardIndex === 0;
  els.btnNextCard.disabled = state.cardIndex >= cards.length - 1;

  els.btnMarkReview.classList.toggle("is-active", isReview);
  els.btnMarkMastered.classList.toggle("is-active", isMastered);
}

function createListRow(item) {
  const row = document.createElement("article");
  row.className = "list-row";
  row.dataset.rowId = item.id;
  if (`row-${item.id}` === state.speakingTargetId) {
    row.classList.add("is-speaking-row");
  }

  const main = document.createElement("div");
  main.className = "list-row-main";

  const top = document.createElement("div");
  top.className = "list-row-top";

  const emoji = document.createElement("span");
  emoji.className = "list-emoji";
  emoji.setAttribute("aria-hidden", "true");
  emoji.textContent = item.emoji;

  const en = document.createElement("span");
  en.className = "list-en";
  en.textContent = item.en;

  const ko = document.createElement("span");
  ko.className = "list-ko";
  ko.textContent = item.ko;

  top.append(emoji, en, ko);

  const exWrap = document.createElement("div");
  exWrap.className = "list-example-wrap";

  const exEn = document.createElement("span");
  exEn.className = "list-example-en";
  exEn.textContent = item.exampleEn;

  const exKo = document.createElement("span");
  exKo.textContent = item.exampleKo;

  const exSpeakBtn = document.createElement("button");
  exSpeakBtn.type = "button";
  exSpeakBtn.className = "mini-speak-btn";
  exSpeakBtn.dataset.speakId = `ex-${item.id}`;
  exSpeakBtn.textContent = "예문 듣기";
  exSpeakBtn.addEventListener("click", () => {
    speakSingle(item.exampleEn, `ex-${item.id}`);
  });

  exWrap.append(exEn, exKo, exSpeakBtn);

  const tip = document.createElement("p");
  tip.className = "list-tip-text";
  tip.textContent = item.tip;

  main.append(top, exWrap, tip);

  const actions = document.createElement("div");
  actions.className = "list-row-actions";

  const speakBtn = document.createElement("button");
  speakBtn.type = "button";
  speakBtn.className = "row-speak-btn";
  speakBtn.dataset.speakId = `row-${item.id}`;
  speakBtn.setAttribute("aria-label", `${item.en} 발음 듣기`);
  speakBtn.innerHTML =
    '<svg class="speaker-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5zm4.5 2.5a6.5 6.5 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  speakBtn.addEventListener("click", () => {
    speakSingle(item.en, `row-${item.id}`);
  });

  const masterBtn = document.createElement("button");
  masterBtn.type = "button";
  masterBtn.className = "row-master-btn";
  const isMastered = state.masteredSet.has(item.id);
  masterBtn.classList.toggle("is-mastered", isMastered);
  masterBtn.textContent = isMastered ? "외움 ✓" : "외웠어요";
  masterBtn.addEventListener("click", () => {
    toggleMasteredFromList(item.id);
  });

  actions.append(speakBtn, masterBtn);
  row.append(main, actions);
  return row;
}

function renderListPanel() {
  const lesson = getActiveLesson();
  const expressions = lesson.items.filter((item) => item.type === "expression");
  const words = lesson.items.filter((item) => item.type === "word");

  els.listExpressionsTitle.textContent = `핵심 표현 (${expressions.length})`;
  els.listWordsTitle.textContent = `핵심 단어 (${words.length})`;

  els.listExpressions.innerHTML = "";
  els.listWords.innerHTML = "";

  expressions.forEach((item) => els.listExpressions.append(createListRow(item)));
  words.forEach((item) => els.listWords.append(createListRow(item)));

  updateAutoplayUI();
}

// Quiz Builder & Renderer
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuizForLesson(lesson) {
  const selected = shuffleArray(lesson.items).slice(0, 6);
  const questions = selected.map((target, idx) => {
    let mode = "en-to-ko";
    if (idx % 3 === 1) {
      mode = supportsTTS ? "listen-to-ko" : "en-to-ko";
    } else if (idx % 3 === 2) {
      mode = "ko-to-en";
    }

    const sameTypeOthers = lesson.items.filter(
      (candidate) => candidate.id !== target.id && candidate.type === target.type
    );
    const fallbackOthers = lesson.items.filter((candidate) => candidate.id !== target.id);
    const pool = sameTypeOthers.length >= 3 ? sameTypeOthers : fallbackOthers;
    const distractors = shuffleArray(pool).slice(0, 3);
    const options = shuffleArray([target, ...distractors]).map((opt) => ({
      id: opt.id,
      label: mode === "ko-to-en" ? opt.en : opt.ko
    }));

    return {
      target,
      mode,
      options,
      hintRevealed: false
    };
  });

  return {
    lessonId: lesson.id,
    questions,
    index: 0,
    score: 0,
    selectedOptionId: null,
    finished: false
  };
}

function renderQuizPanel() {
  const lesson = getActiveLesson();
  if (!state.quiz || state.quiz.lessonId !== lesson.id) {
    state.quiz = buildQuizForLesson(lesson);
  }

  const quiz = state.quiz;
  els.quizBox.innerHTML = "";

  if (quiz.finished) {
    const result = document.createElement("div");
    result.className = "quiz-result";

    const passed = quiz.score >= 5;
    if (passed) {
      state.quizPassedSet.add(lesson.id);
      saveState();
      renderHeaderAndNav();
      renderUnitBanner();

      const stampBadge = document.createElement("div");
      stampBadge.className = "quiz-stamp-earned";
      stampBadge.textContent = "참 잘했어요! 숙제 완료 도장";
      result.append(stampBadge);
    }

    const title = document.createElement("h3");
    title.textContent = passed
      ? `축하해요, 찬하! ${quiz.score} / ${quiz.questions.length}점 — 숙제 완료 도장 획득!`
      : `이번 점수는 ${quiz.score} / ${quiz.questions.length}점이에요.`;

    const desc = document.createElement("p");
    desc.textContent = passed
      ? `Lesson ${lesson.number} (${lesson.titleKo}) 핵심 표현과 단어를 멋지게 해냈어요.`
      : "5문제 이상 맞히면 이 단원의 숙제 완료 도장을 받을 수 있어요. 다시 도전해 볼까요?";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "quiz-restart-btn";
    retryBtn.textContent = "새 문제로 다시 풀기";
    retryBtn.addEventListener("click", () => {
      state.quiz = buildQuizForLesson(lesson);
      renderQuizPanel();
    });

    result.append(title, desc, retryBtn);
    els.quizBox.append(result);
    return;
  }

  const q = quiz.questions[quiz.index];

  const header = document.createElement("div");
  header.className = "quiz-header";

  const prog = document.createElement("span");
  prog.className = "quiz-progress-text";
  prog.textContent = `문제 ${quiz.index + 1} / ${quiz.questions.length}`;

  const scorePill = document.createElement("span");
  scorePill.className = "quiz-score-pill";
  scorePill.textContent = `현재 맞힌 개수: ${quiz.score}`;

  header.append(prog, scorePill);

  const promptCard = document.createElement("div");
  promptCard.className = "quiz-prompt-card";

  const kindLabel = document.createElement("p");
  kindLabel.className = "quiz-kind-label";

  if (q.mode === "listen-to-ko") {
    kindLabel.textContent = "발음을 잘 듣고 알맞은 우리말 뜻을 고르세요";
    promptCard.append(kindLabel);

    const listenActions = document.createElement("div");
    listenActions.className = "quiz-listen-actions";

    const listenBtn = document.createElement("button");
    listenBtn.type = "button";
    listenBtn.className = "quiz-listen-btn";
    listenBtn.dataset.speakId = "quiz-prompt";
    listenBtn.innerHTML =
      '<svg class="speaker-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5zm4.5 2.5a6.5 6.5 0 0 1 0 9m2.8-11.8a10 10 0 0 1 0 14.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>발음 듣기</span>';
    listenBtn.addEventListener("click", () => {
      speakSingle(q.target.en, "quiz-prompt");
    });

    const hintToggleBtn = document.createElement("button");
    hintToggleBtn.type = "button";
    hintToggleBtn.className = "quiz-hint-toggle-btn";
    hintToggleBtn.textContent = q.hintRevealed ? "영어 글자 힌트 숨기기" : "영어 글자 힌트 보기";
    hintToggleBtn.addEventListener("click", () => {
      q.hintRevealed = !q.hintRevealed;
      renderQuizPanel();
    });

    listenActions.append(listenBtn, hintToggleBtn);

    if (q.hintRevealed) {
      const hintText = document.createElement("p");
      hintText.className = "quiz-hint-text";
      hintText.textContent = q.target.en;
      listenActions.append(hintText);
    }

    promptCard.append(listenActions);
  } else {
    kindLabel.textContent =
      q.mode === "en-to-ko"
        ? "영어를 보고(또는 듣고) 알맞은 우리말 뜻을 고르세요"
        : "우리말 뜻을 보고 알맞은 영어 표현·단어를 고르세요";

    const promptText = document.createElement("p");
    promptText.className = "quiz-prompt-text";
    if (q.mode === "en-to-ko") {
      promptText.classList.add("is-english");
      promptText.textContent = q.target.en;
    } else {
      promptText.textContent = q.target.ko;
    }

    const speakPromptBtn = document.createElement("button");
    speakPromptBtn.type = "button";
    speakPromptBtn.className = "mini-speak-btn";
    speakPromptBtn.dataset.speakId = "quiz-prompt";
    speakPromptBtn.textContent = q.mode === "en-to-ko" ? "영어 발음 듣기" : "정답 힌트 발음 듣기";
    speakPromptBtn.addEventListener("click", () => {
      speakSingle(q.target.en, "quiz-prompt");
    });

    promptCard.append(kindLabel, promptText, speakPromptBtn);
  }

  const optionsGrid = document.createElement("div");
  optionsGrid.className = "quiz-options";

  const answered = quiz.selectedOptionId !== null;
  const isCorrect = quiz.selectedOptionId === q.target.id;

  q.options.forEach((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiz-option-btn";
    if (q.mode === "ko-to-en") {
      btn.classList.add("is-english");
    }
    btn.textContent = opt.label;
    btn.disabled = answered;

    if (answered) {
      if (opt.id === q.target.id) {
        btn.classList.add("is-correct");
      } else if (opt.id === quiz.selectedOptionId) {
        btn.classList.add("is-wrong");
      }
    }

    btn.addEventListener("click", () => {
      if (quiz.selectedOptionId !== null) return;
      quiz.selectedOptionId = opt.id;
      if (opt.id === q.target.id) {
        quiz.score += 1;
      } else {
        state.reviewSet.add(q.target.id);
        state.masteredSet.delete(q.target.id);
        saveState();
        renderHeaderAndNav();
        renderUnitBanner();
        renderFlashcards();
        renderListPanel();
      }
      speakSingle(q.target.en, "quiz-prompt");
      renderQuizPanel();
    });

    optionsGrid.append(btn);
  });

  els.quizBox.append(header, promptCard, optionsGrid);

  if (answered) {
    const feedback = document.createElement("div");
    feedback.className = `quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}`;

    const msg = document.createElement("span");
    msg.textContent = isCorrect
      ? `정답이에요! (${q.target.en} = ${q.target.ko})`
      : `아쉬워요! 정답은 "${q.mode === "ko-to-en" ? q.target.en : q.target.ko}"(${q.target.en} = ${q.target.ko})예요. 복습할 카드에 담아 두었어요.`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "quiz-next-btn";
    nextBtn.textContent =
      quiz.index < quiz.questions.length - 1 ? "다음 문제" : "결과 보기";
    nextBtn.addEventListener("click", () => {
      if (quiz.index < quiz.questions.length - 1) {
        quiz.index += 1;
        quiz.selectedOptionId = null;
      } else {
        quiz.finished = true;
      }
      renderQuizPanel();
    });

    feedback.append(msg, nextBtn);
    els.quizBox.append(feedback);
  }
}

function renderAll() {
  renderHeaderAndNav();
  renderUnitBanner();
  renderModeTabs();
  renderFlashcards();
  renderListPanel();
  if (state.activeMode === "quiz") {
    renderQuizPanel();
  }
}

// Actions
function selectLesson(lessonId) {
  if (state.activeLessonId === lessonId) return;
  stopSpeech();
  disarmResetButton();
  state.activeLessonId = lessonId;
  state.filter = "all";
  state.quiz = null;
  resetCardOrderForLesson(false);
  saveState();
  renderAll();
}

function switchMode(mode) {
  if (state.activeMode === mode) return;
  stopSpeech();
  state.activeMode = mode;
  renderModeTabs();
  if (mode === "flashcards") {
    renderFlashcards();
  } else if (mode === "list") {
    renderListPanel();
  } else if (mode === "quiz") {
    renderQuizPanel();
  }
}

function flipFlashcard() {
  const cards = getOrderedCards();
  if (!cards.length) return;
  state.isFlipped = !state.isFlipped;
  els.flashcard.classList.toggle("is-flipped", state.isFlipped);
  els.flashcard.setAttribute("aria-pressed", String(state.isFlipped));
}

function moveCard(delta) {
  const cards = getOrderedCards();
  if (!cards.length) return;
  const nextIndex = state.cardIndex + delta;
  if (nextIndex < 0 || nextIndex >= cards.length) return;
  stopSpeech();
  state.cardIndex = nextIndex;
  state.isFlipped = false;
  renderFlashcards();
}

function markCurrentCard(status) {
  const cards = getOrderedCards();
  const item = cards[state.cardIndex];
  if (!item) return;

  if (status === "mastered") {
    if (state.masteredSet.has(item.id)) {
      state.masteredSet.delete(item.id);
    } else {
      state.masteredSet.add(item.id);
      state.reviewSet.delete(item.id);
    }
  } else if (status === "review") {
    if (state.reviewSet.has(item.id)) {
      state.reviewSet.delete(item.id);
    } else {
      state.reviewSet.add(item.id);
      state.masteredSet.delete(item.id);
    }
  }

  saveState();
  renderHeaderAndNav();
  renderUnitBanner();
  renderFlashcards();
  renderListPanel();
}

function toggleMasteredFromList(itemId) {
  if (state.masteredSet.has(itemId)) {
    state.masteredSet.delete(itemId);
  } else {
    state.masteredSet.add(itemId);
    state.reviewSet.delete(itemId);
  }
  saveState();
  renderHeaderAndNav();
  renderUnitBanner();
  renderFlashcards();
  renderListPanel();
}

// Event Listeners
els.btnRateSlow.addEventListener("click", () => {
  state.rate = 0.75;
  saveState();
  renderHeaderAndNav();
});

els.btnRateNormal.addEventListener("click", () => {
  state.rate = 1;
  saveState();
  renderHeaderAndNav();
});

els.btnResetUnit.addEventListener("click", () => {
  if (!state.resetArmed) {
    state.resetArmed = true;
    els.btnResetUnit.classList.add("is-confirming");
    els.btnResetUnit.textContent = "한 번 더 누르면 초기화";
    state.resetTimerId = window.setTimeout(() => {
      disarmResetButton();
    }, 3500);
    return;
  }

  disarmResetButton();
  stopSpeech();
  const lesson = getActiveLesson();
  lesson.items.forEach((item) => {
    state.masteredSet.delete(item.id);
    state.reviewSet.delete(item.id);
  });
  state.quizPassedSet.delete(lesson.id);
  state.quiz = null;
  resetCardOrderForLesson(false);
  saveState();
  renderAll();
});

els.tabFlashcards.addEventListener("click", () => switchMode("flashcards"));
els.tabList.addEventListener("click", () => switchMode("list"));
els.tabQuiz.addEventListener("click", () => switchMode("quiz"));

els.filterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    stopSpeech();
    state.filter = pill.dataset.filter;
    resetCardOrderForLesson(false);
    renderFlashcards();
  });
});

els.btnShuffle.addEventListener("click", () => {
  stopSpeech();
  resetCardOrderForLesson(true);
  renderFlashcards();
});

els.btnShowAllCards.addEventListener("click", () => {
  state.filter = "all";
  resetCardOrderForLesson(false);
  renderFlashcards();
});

els.flashcard.addEventListener("click", () => {
  flipFlashcard();
});

els.flashcard.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    flipFlashcard();
  }
});

els.btnSpeakFront.addEventListener("click", (event) => {
  event.stopPropagation();
  const item = getOrderedCards()[state.cardIndex];
  if (item) speakSingle(item.en, "card-front");
});

els.btnSpeakBackWord.addEventListener("click", (event) => {
  event.stopPropagation();
  const item = getOrderedCards()[state.cardIndex];
  if (item) speakSingle(item.en, "card-back-word");
});

els.btnSpeakExample.addEventListener("click", (event) => {
  event.stopPropagation();
  const item = getOrderedCards()[state.cardIndex];
  if (item) speakSingle(item.exampleEn, "card-example");
});

els.btnPrevCard.addEventListener("click", () => moveCard(-1));
els.btnNextCard.addEventListener("click", () => moveCard(1));
els.btnMarkReview.addEventListener("click", () => markCurrentCard("review"));
els.btnMarkMastered.addEventListener("click", () => markCurrentCard("mastered"));

els.btnAutoplay.addEventListener("click", () => {
  if (state.isAutoplaying) {
    stopSpeech();
  } else {
    startAutoplay();
  }
});

els.toggleRepeat.addEventListener("change", () => {
  state.repeatTwice = els.toggleRepeat.checked;
  saveState();
});

document.addEventListener("keydown", (event) => {
  if (state.activeMode !== "flashcards") return;
  const tag = event.target && event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (event.target && event.target.closest("button")) return;

  if (event.key === " " || event.code === "Space") {
    if (document.activeElement !== els.flashcard) {
      event.preventDefault();
      flipFlashcard();
    }
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    moveCard(-1);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    moveCard(1);
  } else if (event.key === "s" || event.key === "S") {
    const item = getOrderedCards()[state.cardIndex];
    if (item) {
      event.preventDefault();
      speakSingle(item.en, state.isFlipped ? "card-back-word" : "card-front");
    }
  }
});

// Initialize
resetCardOrderForLesson(false);
renderAll();
