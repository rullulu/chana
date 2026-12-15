import { LESSONS, LEVEL2_LESSONS, LEVELS } from "./data.js?v=7";
import { getImageCue, renderSceneMarkup } from "./visuals.js?v=6";

const STORAGE_KEY = "chana_eng3_s1_v1";
const SYNC_URL_STORAGE_KEY = "chana_eng3_s1_firebase_url_v1";
const DEFAULT_FIREBASE_DB_URL = "";
const FIREBASE_ROOT_PATH = "chana_eng3_s1";
const FIREBASE_HW_PATH = "chana_eng3_s1/homework";
const FIREBASE_EXAM_PATH = "chana_eng3_s1/exam";
const FIREBASE_EXAM_HISTORY_PATH = "chana_eng3_s1/exam_history";
const FIREBASE_CARDS_PATH = "chana_eng3_s1/cards";
const EXAM_PASSWORD = "1234";
const EXAM_TOTAL_QUESTIONS = 12;
const EXAM_PASS_SCORE = 10;

const ALL_CARD_IDS = LEVELS.flatMap((lvl) =>
  lvl.lessons.flatMap((lesson) => lesson.items.map((item) => item.id))
);
const ALL_CARD_ID_SET = new Set(ALL_CARD_IDS);

const FIREBASE_RULES_TEMPLATE = JSON.stringify(
  {
    rules: {
      ".read": false,
      ".write": false,
      chana_eng3_s1: {
        ".read": true,
        ".write": true
      }
    }
  },
  null,
  2
);

function getLevelConfig(levelId) {
  return LEVELS.find((lvl) => lvl.id === levelId) || LEVELS[0];
}

function getLevelForLessonId(lessonId) {
  return LEVELS.find((lvl) => lvl.lessons.some((l) => l.id === lessonId)) || LEVELS[0];
}

function getLevelHwKey(levelConfig) {
  const path = String(levelConfig?.firebaseHwPath || FIREBASE_HW_PATH);
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] || "homework";
}

function getLevelExamKey(levelConfig) {
  const path = String(levelConfig?.firebaseExamPath || FIREBASE_EXAM_PATH);
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] || "exam";
}

function findLevelByHwKey(hwKey) {
  return LEVELS.find((lvl) => getLevelHwKey(lvl) === hwKey) || null;
}

function findLevelByExamKey(examKey) {
  return LEVELS.find((lvl) => getLevelExamKey(lvl) === examKey) || null;
}

function getLevelLabelWithGrade(levelConfig) {
  if (!levelConfig) return "";
  return levelConfig.grade ? `${levelConfig.grade} · ${levelConfig.label}` : levelConfig.label;
}

function getActiveLevelConfig() {
  return getLevelConfig(state?.activeLevel || "level-1");
}

function getActiveLessons() {
  return getActiveLevelConfig().lessons;
}

function getHomeworkRootPath() {
  return getActiveLevelConfig().firebaseHwPath || FIREBASE_HW_PATH;
}

function getExamRootPath() {
  return getActiveLevelConfig().firebaseExamPath || FIREBASE_EXAM_PATH;
}

function createEmptyExamResult() {
  return {
    lastScore: null,
    bestScore: null,
    totalQuestions: 0,
    passed: false,
    updatedAt: ""
  };
}

function normalizeExamResult(entry) {
  if (!entry || typeof entry !== "object") {
    return createEmptyExamResult();
  }
  const totalQuestions =
    typeof entry.totalQuestions === "number" && Number.isFinite(entry.totalQuestions) && entry.totalQuestions >= 0
      ? Math.floor(entry.totalQuestions)
      : 0;
  const lastScore =
    typeof entry.lastScore === "number" && Number.isFinite(entry.lastScore) && entry.lastScore >= 0
      ? Math.floor(entry.lastScore)
      : null;
  const bestScoreRaw =
    typeof entry.bestScore === "number" && Number.isFinite(entry.bestScore) && entry.bestScore >= 0
      ? Math.floor(entry.bestScore)
      : null;
  const bestScore =
    lastScore !== null && bestScoreRaw !== null
      ? Math.max(lastScore, bestScoreRaw)
      : bestScoreRaw ?? lastScore;
  return {
    lastScore,
    bestScore,
    totalQuestions,
    passed: Boolean(entry.passed),
    updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : ""
  };
}

function generateExamRecordId(nowMs = Date.now()) {
  const rand = Math.random().toString(36).slice(2, 6);
  return `ex_${nowMs}_${rand}`;
}

function normalizeWrongItems(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (let i = 0; i < raw.length && items.length < 20; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") continue;
    const en = String(entry.en || "").trim().slice(0, 120);
    const ko = String(entry.ko || "").trim().slice(0, 120);
    if (!en && !ko) continue;
    const rawNum = Number(entry.lessonNumber);
    const lessonNumber = Number.isFinite(rawNum) && rawNum > 0 ? Math.floor(rawNum) : 0;
    items.push({ lessonNumber, en, ko });
  }
  return items;
}

function normalizeExamHistoryRecord(raw, fallbackId = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = String(raw.id || fallbackId || "").trim().slice(0, 64);
  if (!id) return null;
  const rawScore = Number(raw.score);
  if (!Number.isFinite(rawScore) || rawScore < 0) return null;
  const score = Math.floor(rawScore);

  const rawTotal = Number(raw.totalQuestions);
  const totalQuestions =
    Number.isFinite(rawTotal) && rawTotal >= 1 ? Math.floor(rawTotal) : EXAM_TOTAL_QUESTIONS;
  const rawPassScore = Number(raw.passScore);
  const passScore =
    Number.isFinite(rawPassScore) && rawPassScore >= 1 ? Math.floor(rawPassScore) : EXAM_PASS_SCORE;
  const levelId = String(raw.levelId || "level-1").trim().slice(0, 40) || "level-1";
  const levelConfig = LEVELS.find((lvl) => lvl.id === levelId) || null;
  const grade =
    String(raw.grade || levelConfig?.grade || levelConfig?.badge || "초3 1학기").trim().slice(0, 40);
  const levelLabel =
    String(raw.levelLabel || levelConfig?.label || levelId).trim().slice(0, 60);
  const examTitle =
    String(
      raw.examTitle ||
        `${levelConfig ? levelConfig.shortLabel : levelId} ${levelConfig ? levelConfig.lessons.length : 6}단원 종합 시험`
    )
      .trim()
      .slice(0, 80);
  const rawMs = Number(raw.createdAtMs);
  const createdAtMs = Number.isFinite(rawMs) && rawMs > 0 ? Math.floor(rawMs) : 0;
  const passed =
    typeof raw.passed === "boolean" ? raw.passed : score >= passScore;
  const parentChecked = Boolean(raw.parentChecked);
  const parentCheckedAt = parentChecked
    ? String(raw.parentCheckedAt || "").trim().slice(0, 40)
    : "";

  return {
    id,
    grade,
    levelId,
    levelLabel,
    examTitle,
    score,
    totalQuestions,
    passScore,
    passed,
    takenAt: String(raw.takenAt || "").trim().slice(0, 40),
    createdAtMs,
    parentChecked,
    parentCheckedAt,
    wrongItems: normalizeWrongItems(raw.wrongItems)
  };
}

function normalizeExamHistoryMap(raw) {
  const map = {};
  if (!raw || typeof raw !== "object") return map;
  if (Array.isArray(raw)) {
    raw.forEach((entry) => {
      const norm = normalizeExamHistoryRecord(entry);
      if (norm) map[norm.id] = norm;
    });
    return map;
  }
  Object.entries(raw).forEach(([key, value]) => {
    const norm = normalizeExamHistoryRecord(value, key);
    if (norm) {
      map[norm.id] = norm;
    }
  });
  return map;
}

function compareExamRecordsDesc(a, b) {
  const msDiff = (b.createdAtMs || 0) - (a.createdAtMs || 0);
  if (msDiff !== 0) return msDiff;
  return String(b.id || "").localeCompare(String(a.id || ""));
}

function getSortedExamHistoryList(levelFilter = "all", historyMap = state.examHistory) {
  const list = Object.values(historyMap || {}).filter(Boolean);
  const filtered =
    !levelFilter || levelFilter === "all"
      ? list
      : list.filter((rec) => rec.levelId === levelFilter);
  return filtered.sort(compareExamRecordsDesc);
}

function getExamAttemptIndexMap(historyMap = state.examHistory) {
  const list = Object.values(historyMap || {}).filter(Boolean).slice();
  list.sort((a, b) => compareExamRecordsDesc(b, a));
  const countsByLevel = new Map();
  const attemptMap = new Map();
  list.forEach((rec) => {
    const nextNum = (countsByLevel.get(rec.levelId) || 0) + 1;
    countsByLevel.set(rec.levelId, nextNum);
    attemptMap.set(rec.id, nextNum);
  });
  return attemptMap;
}

function mergeTwoExamSummaries(primary, secondary) {
  const a = normalizeExamResult(primary);
  const b = normalizeExamResult(secondary);
  if (a.lastScore === null && a.bestScore === null) return b;
  if (b.lastScore === null && b.bestScore === null) return a;
  const bestScore =
    a.bestScore !== null && b.bestScore !== null
      ? Math.max(a.bestScore, b.bestScore)
      : a.bestScore ?? b.bestScore;
  const aTime = String(a.updatedAt || "");
  const bTime = String(b.updatedAt || "");
  const pickB = b.lastScore !== null && (a.lastScore === null || bTime > aTime);
  const latest = pickB ? b : a;
  return normalizeExamResult({
    lastScore: latest.lastScore,
    bestScore,
    totalQuestions: latest.totalQuestions || a.totalQuestions || b.totalQuestions || EXAM_TOTAL_QUESTIONS,
    passed: Boolean(a.passed || b.passed),
    updatedAt: latest.updatedAt || a.updatedAt || b.updatedAt
  });
}

function recomputeExamSummaryForLevel(levelId, remoteSummary = null, historyMap = state.examHistory, summaryByLevel = state.examResultByLevel) {
  const records = getSortedExamHistoryList(levelId, historyMap);
  const existing = summaryByLevel?.[levelId] ? normalizeExamResult(summaryByLevel[levelId]) : createEmptyExamResult();
  const remote = remoteSummary ? normalizeExamResult(remoteSummary) : createEmptyExamResult();
  let merged = mergeTwoExamSummaries(existing, remote);

  if (records.length > 0) {
    const latest = records[0];
    const bestFromHistory = Math.max(...records.map((r) => r.score));
    const passedFromHistory = records.some((r) => r.passed);
    const bestScore =
      merged.bestScore !== null ? Math.max(bestFromHistory, merged.bestScore) : bestFromHistory;
    merged = normalizeExamResult({
      lastScore: latest.score,
      bestScore,
      totalQuestions: latest.totalQuestions || EXAM_TOTAL_QUESTIONS,
      passed: Boolean(passedFromHistory || merged.passed),
      updatedAt: latest.takenAt || merged.updatedAt
    });
  }

  if (summaryByLevel) {
    summaryByLevel[levelId] = merged;
  }
  if (typeof state !== "undefined" && state.examResultByLevel === summaryByLevel && state.activeLevel === levelId) {
    state.examResult = merged;
  }
  return merged;
}

function createEmptyHomeworkEntry() {
  return {
    checked: false,
    source: "",
    updatedAt: "",
    lastScore: null,
    bestScore: null,
    totalQuestions: 0
  };
}

function createEmptyHomeworkMap(lessons = LESSONS) {
  const map = {};
  lessons.forEach((lesson) => {
    map[lesson.id] = createEmptyHomeworkEntry();
  });
  return map;
}

function createDefaultLevelMaps() {
  const homeworkByLevel = {};
  const examResultByLevel = {};
  const activeLessonByLevel = {};
  LEVELS.forEach((lvl) => {
    homeworkByLevel[lvl.id] = createEmptyHomeworkMap(lvl.lessons);
    examResultByLevel[lvl.id] = createEmptyExamResult();
    activeLessonByLevel[lvl.id] = lvl.lessons[0]?.id || "";
  });
  return { homeworkByLevel, examResultByLevel, activeLessonByLevel };
}

const DEFAULT_PERSISTED = {
  masteredIds: [],
  reviewIds: [],
  activeLevel: LEVELS[0]?.id || "level-1",
  examHistory: {},
  rate: 1,
  repeatTwice: false
};

function normalizeScoreValue(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

function normalizeHomeworkEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return createEmptyHomeworkEntry();
  }
  const checked = Boolean(entry.checked);
  const lastScore = normalizeScoreValue(entry.lastScore);
  const rawBest = normalizeScoreValue(entry.bestScore);
  const bestScore =
    lastScore !== null
      ? rawBest !== null
        ? Math.max(rawBest, lastScore)
        : lastScore
      : rawBest;
  const hasScore = lastScore !== null;
  const rawTotal = normalizeScoreValue(entry.totalQuestions);
  const totalQuestions = hasScore ? (rawTotal && rawTotal > 0 ? rawTotal : 6) : 0;
  const keepMeta = checked || hasScore;
  return {
    checked,
    source: keepMeta ? String(entry.source || "") : "",
    updatedAt: keepMeta ? String(entry.updatedAt || "") : "",
    lastScore,
    bestScore,
    totalQuestions
  };
}

function loadState() {
  const defaults = createDefaultLevelMaps();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PERSISTED,
        ...defaults,
        examHistory: {}
      };
    }
    const parsed = JSON.parse(raw);
    const activeLevel = LEVELS.some((lvl) => lvl.id === parsed.activeLevel)
      ? parsed.activeLevel
      : LEVELS[0].id;

    const homeworkByLevel = { ...defaults.homeworkByLevel };
    const examResultByLevel = { ...defaults.examResultByLevel };
    const activeLessonByLevel = { ...defaults.activeLessonByLevel };

    LEVELS.forEach((lvl) => {
      const legacyHw =
        lvl.id === "level-1"
          ? parsed.homeworkMap
          : lvl.id === "level-2"
            ? parsed.homeworkMapL2
            : null;
      const rawHw = parsed.homeworkByLevel?.[lvl.id] || legacyHw;
      if (rawHw && typeof rawHw === "object") {
        lvl.lessons.forEach((lesson) => {
          if (rawHw[lesson.id]) {
            homeworkByLevel[lvl.id][lesson.id] = normalizeHomeworkEntry(rawHw[lesson.id]);
          }
        });
      }

      const legacyExam =
        lvl.id === "level-1"
          ? parsed.examResult
          : lvl.id === "level-2"
            ? parsed.examResultL2
            : null;
      const rawExam = parsed.examResultByLevel?.[lvl.id] || legacyExam;
      if (rawExam && typeof rawExam === "object") {
        examResultByLevel[lvl.id] = normalizeExamResult(rawExam);
      }

      const legacyLesson =
        lvl.id === "level-1"
          ? parsed.activeLessonId
          : lvl.id === "level-2"
            ? parsed.activeLessonIdL2
            : "";
      const candidateLesson = parsed.activeLessonByLevel?.[lvl.id] || legacyLesson;
      activeLessonByLevel[lvl.id] = lvl.lessons.some((l) => l.id === candidateLesson)
        ? candidateLesson
        : lvl.lessons[0]?.id || "";
    });

    // Backward compatibility: migrate legacy quizPassedUnits
    const l1Hw = homeworkByLevel["level-1"];
    if (l1Hw && Array.isArray(parsed.quizPassedUnits)) {
      parsed.quizPassedUnits.forEach((lessonId) => {
        if (l1Hw[lessonId] && !l1Hw[lessonId].checked) {
          l1Hw[lessonId] = normalizeHomeworkEntry({
            ...l1Hw[lessonId],
            checked: true,
            source: "퀴즈 통과"
          });
        }
      });
    }

    const examHistory = normalizeExamHistoryMap(parsed.examHistory);
    LEVELS.forEach((lvl) => {
      recomputeExamSummaryForLevel(lvl.id, null, examHistory, examResultByLevel);
    });

    return {
      masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
      reviewIds: Array.isArray(parsed.reviewIds) ? parsed.reviewIds : [],
      activeLevel,
      homeworkByLevel,
      examResultByLevel,
      activeLessonByLevel,
      examHistory,
      rate: parsed.rate === 0.75 ? 0.75 : 1,
      repeatTwice: Boolean(parsed.repeatTwice)
    };
  } catch {
    return {
      ...DEFAULT_PERSISTED,
      ...defaults,
      examHistory: {}
    };
  }
}

function normalizeFirebaseDbUrl(rawInput, depth = 0) {
  if (depth > 2) return "";
  let candidate = String(rawInput || "").trim();
  if (!candidate) return "";

  const configMatch = candidate.match(
    /databaseURL["']?\s*[:=]\s*["'](https?:\/\/[^"'\s,}]+)["']/i
  );
  if (configMatch && configMatch[1]) {
    candidate = configMatch[1].trim();
  }

  if (/^#?sync=/i.test(candidate)) {
    const params = new URLSearchParams(candidate.replace(/^#/, ""));
    const embedded = params.get("sync");
    return embedded ? normalizeFirebaseDbUrl(embedded, depth + 1) : "";
  }

  if (/^https?%3A%2F%2F/i.test(candidate)) {
    try {
      candidate = decodeURIComponent(candidate).trim();
    } catch {
      // Keep original candidate if malformed
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    const hashRaw = parsed.hash ? parsed.hash.slice(1) : "";
    if (hashRaw) {
      const hashParams = new URLSearchParams(hashRaw);
      const fromHash = hashParams.get("sync");
      if (fromHash) {
        return normalizeFirebaseDbUrl(fromHash, depth + 1);
      }
    }
    const fromSearch = parsed.searchParams.get("sync");
    if (fromSearch) {
      return normalizeFirebaseDbUrl(fromSearch, depth + 1);
    }
    if (/\.github\.io$/i.test(parsed.hostname)) {
      return "";
    }
    let cleanPath = parsed.pathname.replace(/\/+$/, "");
    cleanPath = cleanPath.replace(/\.json$/i, "");
    cleanPath = cleanPath.replace(/\/chana_eng3_s1(?:\/.*)?$/i, "");
    cleanPath = cleanPath.replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return "";
  }
}

function syncLocationHash(syncUrl) {
  try {
    const nextUrl = syncUrl
      ? `${window.location.pathname}#sync=${encodeURIComponent(syncUrl)}`
      : window.location.pathname;
    if (`${window.location.pathname}${window.location.hash}` !== nextUrl || window.location.search) {
      window.history.replaceState(null, "", nextUrl);
    }
  } catch {
    // Ignore history API errors
  }
}

function extractSyncUrlFromLocation() {
  try {
    const hash = window.location.hash ? window.location.hash.slice(1) : "";
    if (hash) {
      const hashParams = new URLSearchParams(hash);
      const fromHash = normalizeFirebaseDbUrl(hashParams.get("sync"));
      if (fromHash) {
        return fromHash;
      }
    }
    if (window.location.search) {
      const searchParams = new URLSearchParams(window.location.search);
      const fromSearch = normalizeFirebaseDbUrl(searchParams.get("sync"));
      if (fromSearch) {
        syncLocationHash(fromSearch);
        return fromSearch;
      }
    }
  } catch {
    // Ignore URL parsing errors
  }
  return "";
}

function loadSyncUrl() {
  const fromLocation = extractSyncUrlFromLocation();
  if (fromLocation) {
    try {
      window.localStorage.setItem(SYNC_URL_STORAGE_KEY, fromLocation);
    } catch {
      // Ignore storage errors
    }
    return fromLocation;
  }

  try {
    const stored = window.localStorage.getItem(SYNC_URL_STORAGE_KEY);
    const validStored = normalizeFirebaseDbUrl(stored);
    if (validStored) {
      syncLocationHash(validStored);
      return validStored;
    }
  } catch {
    // Ignore storage errors
  }

  return normalizeFirebaseDbUrl(DEFAULT_FIREBASE_DB_URL);
}

function saveSyncUrl(url) {
  try {
    if (url) {
      window.localStorage.setItem(SYNC_URL_STORAGE_KEY, url);
    } else {
      window.localStorage.removeItem(SYNC_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

const persisted = loadState();
const initialSyncUrl = loadSyncUrl();

const state = {
  activeLevel: persisted.activeLevel,
  activeLessonByLevel: persisted.activeLessonByLevel,
  activeLessonId:
    persisted.activeLessonByLevel[persisted.activeLevel] || getLevelConfig(persisted.activeLevel).lessons[0].id,
  activeMode: "flashcards", // "flashcards" | "imagery" | "sentences" | "list" | "quiz" | "exam-history"
  filter: "all", // "all" | "expression" | "word" | "review"
  cardOrderIds: [],
  cardIndex: 0,
  isFlipped: false,
  masteredSet: new Set(persisted.masteredIds),
  reviewSet: new Set(persisted.reviewIds),
  homeworkByLevel: persisted.homeworkByLevel,
  homeworkMap: persisted.homeworkByLevel[persisted.activeLevel],
  examResultByLevel: persisted.examResultByLevel,
  examResult: persisted.examResultByLevel[persisted.activeLevel],
  examHistory: persisted.examHistory || {},
  examHistoryFilter: "all",
  rate: persisted.rate,
  repeatTwice: persisted.repeatTwice,
  speakingTargetId: null,
  isAutoplaying: false,
  autoplayToken: 0,
  resetArmed: false,
  resetTimerId: null,
  quiz: null,
  sentences: null,
  imagery: {
    submode: "recall", // "recall" | "match"
    index: 0,
    revealed: false,
    countdown: 0,
    timerId: null,
    matchSelectedId: null,
    matchOptions: []
  },
  examUnlocked: false,
  examSession: null,
  syncUrl: initialSyncUrl,
  syncStatus: initialSyncUrl ? "syncing" : "disconnected", // "disconnected" | "syncing" | "synced" | "error"
  syncMessage: "",
  lastSyncedAt: "",
  syncRootFallback: false,
  syncNeedsRulesUpdate: false,
  pendingLessonOps: new Map(),
  pendingCardOps: new Map(),
  pendingExamHistoryOps: new Map(),
  syncWriteSeq: 0,
  eventSource: null,
  streamConnected: false,
  lastStreamEventAt: 0,
  lastHiddenAt: 0,
  pollTimerId: null,
  lastVisibilityPullAt: 0
};

function saveState() {
  try {
    state.homeworkByLevel[state.activeLevel] = state.homeworkMap;
    state.examResultByLevel[state.activeLevel] = state.examResult;
    state.activeLessonByLevel[state.activeLevel] = state.activeLessonId;

    const hw1 = state.homeworkByLevel["level-1"] || {};
    const quizPassedUnits = LESSONS.filter((l) => Boolean(hw1[l.id]?.checked)).map((l) => l.id);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        masteredIds: Array.from(state.masteredSet),
        reviewIds: Array.from(state.reviewSet),
        activeLevel: state.activeLevel,
        homeworkByLevel: state.homeworkByLevel,
        examResultByLevel: state.examResultByLevel,
        activeLessonByLevel: state.activeLessonByLevel,
        examHistory: state.examHistory,
        homeworkMap: hw1,
        homeworkMapL2: state.homeworkByLevel["level-2"] || {},
        examResult: state.examResultByLevel["level-1"] || createEmptyExamResult(),
        examResultL2: state.examResultByLevel["level-2"] || createEmptyExamResult(),
        quizPassedUnits,
        rate: state.rate,
        repeatTwice: state.repeatTwice,
        activeLessonId: state.activeLessonByLevel["level-1"] || LESSONS[0].id,
        activeLessonIdL2: state.activeLessonByLevel["level-2"] || LEVEL2_LESSONS[0].id
      })
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
}

// DOM References
const els = {
  headerGradeCaption: document.getElementById("header-grade-caption"),
  levelSwitcher: document.getElementById("level-switcher"),
  totalMasteredText: document.getElementById("total-mastered-text"),
  totalProgressFill: document.getElementById("total-progress-fill"),
  totalHomeworkText: document.getElementById("total-homework-text"),
  totalHomeworkFill: document.getElementById("total-homework-fill"),
  totalQuizScoreText: document.getElementById("total-quiz-score-text"),
  btnRateSlow: document.getElementById("btn-rate-slow"),
  btnRateNormal: document.getElementById("btn-rate-normal"),
  syncDot: document.getElementById("sync-dot"),
  syncStatusText: document.getElementById("sync-status-text"),
  btnSyncNow: document.getElementById("btn-sync-now"),
  btnOpenSyncModal: document.getElementById("btn-open-sync-modal"),
  ttsNotice: document.getElementById("tts-notice"),
  lessonNav: document.getElementById("lesson-nav"),
  unitNumberTag: document.getElementById("unit-number-tag"),
  btnToggleHomework: document.getElementById("btn-toggle-homework"),
  unitHwLabel: document.getElementById("unit-hw-label"),
  unitHwMeta: document.getElementById("unit-hw-meta"),
  unitTitleEn: document.getElementById("unit-title-en"),
  unitSubtitle: document.getElementById("unit-subtitle"),
  unitProgressText: document.getElementById("unit-progress-text"),
  unitProgressFill: document.getElementById("unit-progress-fill"),
  btnResetUnit: document.getElementById("btn-reset-unit"),
  tabFlashcards: document.getElementById("tab-flashcards"),
  tabImagery: document.getElementById("tab-imagery"),
  tabSentences: document.getElementById("tab-sentences"),
  tabList: document.getElementById("tab-list"),
  tabQuiz: document.getElementById("tab-quiz"),
  tabExamHistory: document.getElementById("tab-exam-history"),
  examHistoryTabBadge: document.getElementById("exam-history-tab-badge"),
  panelFlashcards: document.getElementById("panel-flashcards"),
  panelImagery: document.getElementById("panel-imagery"),
  panelSentences: document.getElementById("panel-sentences"),
  panelList: document.getElementById("panel-list"),
  panelQuiz: document.getElementById("panel-quiz"),
  panelExamHistory: document.getElementById("panel-exam-history"),
  examHistoryBox: document.getElementById("exam-history-box"),
  sentencesBox: document.getElementById("sentences-box"),
  btnImageryRecall: document.getElementById("btn-imagery-recall"),
  btnImageryMatch: document.getElementById("btn-imagery-match"),
  imageryCounter: document.getElementById("imagery-counter"),
  imageryBox: document.getElementById("imagery-box"),
  filterPills: Array.from(document.querySelectorAll("#panel-flashcards .filter-pill")),
  filterReviewPill: document.getElementById("filter-review-pill"),
  btnShuffle: document.getElementById("btn-shuffle"),
  flashcardEmpty: document.getElementById("flashcard-empty"),
  emptyStateTitle: document.getElementById("empty-state-title"),
  btnShowAllCards: document.getElementById("btn-show-all-cards"),
  flashcardStageWrap: document.getElementById("flashcard-stage-wrap"),
  flashcard: document.getElementById("flashcard"),
  cardTypeFront: document.getElementById("card-type-front"),
  cardStatusFront: document.getElementById("card-status-front"),
  cardVisualFront: document.getElementById("card-visual-front"),
  cardEmojiFront: document.getElementById("card-emoji-front"),
  cardEnglishFront: document.getElementById("card-english-front"),
  cardPhoneticFront: document.getElementById("card-phonetic-front"),
  cardCueFront: document.getElementById("card-cue-front"),
  btnSpeakFront: document.getElementById("btn-speak-front"),
  cardTypeBack: document.getElementById("card-type-back"),
  btnSpeakBackWord: document.getElementById("btn-speak-back-word"),
  cardEmojiBack: document.getElementById("card-emoji-back"),
  cardEnglishBack: document.getElementById("card-english-back"),
  cardPhoneticBack: document.getElementById("card-phonetic-back"),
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
  btnQuizToggleHomework: document.getElementById("btn-quiz-toggle-homework"),
  quizHwBtnLabel: document.getElementById("quiz-hw-btn-label"),
  quizHwTitle: document.getElementById("quiz-hw-title"),
  quizHwScoreBadge: document.getElementById("quiz-hw-score-badge"),
  quizHwDesc: document.getElementById("quiz-hw-desc"),
  quizBox: document.getElementById("quiz-box"),
  syncModalBackdrop: document.getElementById("sync-modal-backdrop"),
  btnCloseSyncModal: document.getElementById("btn-close-sync-modal"),
  inputSyncUrl: document.getElementById("input-sync-url"),
  btnSaveSyncUrl: document.getElementById("btn-save-sync-url"),
  syncModalFeedback: document.getElementById("sync-modal-feedback"),
  syncRulesNotice: document.getElementById("sync-rules-notice"),
  syncShareBox: document.getElementById("sync-share-box"),
  inputShareLink: document.getElementById("input-share-link"),
  btnCopyShareLink: document.getElementById("btn-copy-share-link"),
  btnDisconnectSync: document.getElementById("btn-disconnect-sync"),
  btnCopyFirebaseRules: document.getElementById("btn-copy-firebase-rules"),
  btnCopyFirebaseRulesNotice: document.getElementById("btn-copy-firebase-rules-notice"),
  examBanner: document.getElementById("exam-banner"),
  examScorePill: document.getElementById("exam-score-pill"),
  examBannerTitle: document.getElementById("exam-banner-title"),
  examBannerDesc: document.getElementById("exam-banner-desc"),
  btnViewExamHistory: document.getElementById("btn-view-exam-history"),
  btnOpenExam: document.getElementById("btn-open-exam"),
  examModalBackdrop: document.getElementById("exam-modal-backdrop"),
  btnCloseExamModal: document.getElementById("btn-close-exam-modal"),
  examModalBody: document.getElementById("exam-modal-body")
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
  const lessons = getActiveLessons();
  return lessons.find((l) => l.id === state.activeLessonId) || lessons[0];
}

function getAllItemsCount() {
  return getActiveLessons().reduce((sum, lesson) => sum + lesson.items.length, 0);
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

// Homework & Firebase RTDB Sync Helpers
function isHomeworkChecked(lessonId) {
  return Boolean(state.homeworkMap[lessonId] && state.homeworkMap[lessonId].checked);
}

function getHomeworkEntry(lessonId) {
  return state.homeworkMap[lessonId] || createEmptyHomeworkEntry();
}

function getHomeworkCheckedCount() {
  return getActiveLessons().filter((lesson) => isHomeworkChecked(lesson.id)).length;
}

function getSyncedQuizScoreTotals() {
  let correct = 0;
  let total = 0;
  let attemptedCount = 0;
  getActiveLessons().forEach((lesson) => {
    const entry = getHomeworkEntry(lesson.id);
    if (entry.lastScore !== null && entry.totalQuestions > 0) {
      correct += entry.lastScore;
      total += entry.totalQuestions;
      attemptedCount += 1;
    }
  });
  return { correct, total, attemptedCount };
}

function isValidLessonId(lessonId) {
  return LEVELS.some((lvl) => lvl.lessons.some((lesson) => lesson.id === lessonId));
}

function formatNowTimeShort() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatNowTimestampKst() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function buildShareLink(syncUrl) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#sync=${encodeURIComponent(syncUrl)}`;
}

function createHttpError(status, message) {
  const err = new Error(message || `HTTP ${status}`);
  err.status = status;
  return err;
}

function formatSyncErrorMessage(err, fallbackText = "Firebase 연결을 확인하지 못했어요. 새로고침을 눌러 다시 시도하세요.") {
  const status = err && typeof err.status === "number" ? err.status : 0;
  if (status === 401 || status === 403) {
    return "Firebase 권한 오류(401)예요. '연결 설정'에서 최신 규칙을 복사해 Firebase 콘솔에 게시해 주세요.";
  }
  if (status === 404) {
    return "Firebase DB 주소를 찾지 못했어요(404). 연결 설정에서 주소를 확인해 주세요.";
  }
  return fallbackText;
}

function getRootSyncUrl(dbUrl) {
  return `${dbUrl}/${FIREBASE_ROOT_PATH}.json`;
}

function getHomeworkCollectionUrl(dbUrl, levelId = state.activeLevel) {
  const hwPath = getLevelConfig(levelId).firebaseHwPath || FIREBASE_HW_PATH;
  return `${dbUrl}/${hwPath}.json`;
}

function getLessonUrl(dbUrl, lessonId) {
  const hwPath = getLevelForLessonId(lessonId).firebaseHwPath || FIREBASE_HW_PATH;
  return `${dbUrl}/${hwPath}/${lessonId}.json`;
}

function getExamUrl(dbUrl, levelId = state.activeLevel) {
  const clean = normalizeFirebaseDbUrl(dbUrl);
  if (!clean) return "";
  const examPath = getLevelConfig(levelId).firebaseExamPath || FIREBASE_EXAM_PATH;
  return `${clean}/${examPath}.json`;
}

function getExamHistoryCollectionUrl(dbUrl) {
  const clean = normalizeFirebaseDbUrl(dbUrl);
  if (!clean) return "";
  return `${clean}/${FIREBASE_EXAM_HISTORY_PATH}.json`;
}

function getExamHistoryRecordUrl(dbUrl, recordId) {
  const clean = normalizeFirebaseDbUrl(dbUrl);
  const id = String(recordId || "").trim();
  if (!clean || !id) return "";
  return `${clean}/${FIREBASE_EXAM_HISTORY_PATH}/${encodeURIComponent(id)}.json`;
}

function getCardsCollectionUrl(dbUrl) {
  const clean = normalizeFirebaseDbUrl(dbUrl);
  if (!clean) return "";
  return `${clean}/${FIREBASE_CARDS_PATH}.json`;
}

function getCardUrl(dbUrl, cardId) {
  const clean = normalizeFirebaseDbUrl(dbUrl);
  if (!clean) return "";
  return `${clean}/${FIREBASE_CARDS_PATH}/${encodeURIComponent(cardId)}.json`;
}

function toRemoteHomeworkPayload(entry) {
  const payload = {
    checked: Boolean(entry.checked),
    source: String(entry.source || "").slice(0, 40),
    updatedAt: String(entry.updatedAt || "").slice(0, 40)
  };
  if (entry.lastScore !== null) {
    payload.lastScore = entry.lastScore;
    payload.bestScore = entry.bestScore !== null ? entry.bestScore : entry.lastScore;
    payload.totalQuestions = entry.totalQuestions > 0 ? entry.totalQuestions : 6;
  }
  return payload;
}

function renderSyncBar() {
  if (!els.syncDot || !els.syncStatusText) return;
  els.syncDot.classList.remove("is-synced", "is-syncing", "is-error");

  if (!state.syncUrl) {
    els.syncStatusText.textContent = "Firebase 미연결 · 이 기기에만 저장 중";
    if (els.btnSyncNow) els.btnSyncNow.hidden = true;
    if (els.btnOpenSyncModal) els.btnOpenSyncModal.textContent = "Firebase 연결";
    return;
  }

  if (els.btnSyncNow) {
    els.btnSyncNow.hidden = false;
    els.btnSyncNow.disabled = state.syncStatus === "syncing";
  }
  if (els.btnOpenSyncModal) {
    els.btnOpenSyncModal.textContent = "연결 설정";
  }

  if (state.syncStatus === "syncing") {
    els.syncDot.classList.add("is-syncing");
    els.syncStatusText.textContent = "Firebase와 학습 기록을 동기화하는 중...";
  } else if (state.syncStatus === "error") {
    els.syncDot.classList.add("is-error");
    els.syncStatusText.textContent =
      state.syncMessage || "Firebase 연결에 문제가 있어요. 새로고침을 눌러 다시 확인하세요.";
  } else {
    els.syncDot.classList.add("is-synced");
    if (state.syncNeedsRulesUpdate) {
      els.syncStatusText.textContent = state.lastSyncedAt
        ? `Firebase 기본 숙제 동기화됨 (${state.lastSyncedAt}) · 최신 규칙 적용 필요`
        : "Firebase 기본 숙제 동기화됨 · 최신 규칙 적용 필요";
    } else if (state.streamConnected) {
      els.syncStatusText.textContent = state.lastSyncedAt
        ? `Firebase 실시간 동기화 중 (${state.lastSyncedAt})`
        : "Firebase 실시간 동기화 중";
    } else {
      els.syncStatusText.textContent = state.lastSyncedAt
        ? `Firebase 동기화됨 (${state.lastSyncedAt})`
        : "Firebase 동기화 연결됨";
    }
  }
}

function applyRemoteLessonsForLevel(levelId, lessonsPayload) {
  const levelConfig = getLevelConfig(levelId);
  const mapObj =
    lessonsPayload && typeof lessonsPayload === "object" && !Array.isArray(lessonsPayload)
      ? lessonsPayload
      : {};
  const targetMap = state.homeworkByLevel[levelConfig.id];
  levelConfig.lessons.forEach((lesson) => {
    if (state.pendingLessonOps.has(lesson.id)) return;
    if (Object.prototype.hasOwnProperty.call(mapObj, lesson.id)) {
      targetMap[lesson.id] = normalizeHomeworkEntry(mapObj[lesson.id]);
    } else {
      targetMap[lesson.id] = createEmptyHomeworkEntry();
    }
  });
  state.homeworkMap = state.homeworkByLevel[state.activeLevel];
}

function applyRemoteLessons(lessonsPayload) {
  applyRemoteLessonsForLevel(state.activeLevel, lessonsPayload);
  saveState();
}

function applyRemoteExamForLevel(levelId, examPayload) {
  recomputeExamSummaryForLevel(levelId, examPayload, state.examHistory, state.examResultByLevel);
}

const inFlightMissingExamUploads = new Set();

async function syncMissingExamHistoryToRemote(dbUrl, missingRecords) {
  if (!dbUrl || !Array.isArray(missingRecords) || missingRecords.length === 0) return;
  const touchedLevels = new Set();
  await Promise.all(
    missingRecords.map(async (rec) => {
      if (!rec || !rec.id || inFlightMissingExamUploads.has(rec.id)) return;
      inFlightMissingExamUploads.add(rec.id);
      try {
        const res = await putExamHistoryRecordRemote(dbUrl, rec);
        if (res.ok) {
          touchedLevels.add(rec.levelId);
        }
      } finally {
        inFlightMissingExamUploads.delete(rec.id);
      }
    })
  );
  for (const levelId of touchedLevels) {
    const summary = state.examResultByLevel[levelId];
    if (summary && summary.lastScore !== null) {
      await putExamRemote(dbUrl, summary, levelId);
    }
  }
}

function applyRemoteExamHistory(remotePayload) {
  const remoteMap = normalizeExamHistoryMap(remotePayload);
  const localMap = state.examHistory || {};
  Object.entries(remoteMap).forEach(([recordId, remoteRec]) => {
    if (state.pendingExamHistoryOps.has(recordId)) return;
    localMap[recordId] = remoteRec;
  });
  state.examHistory = localMap;

  const missingOnRemote = Object.values(localMap).filter(
    (rec) =>
      rec &&
      rec.id &&
      !Object.prototype.hasOwnProperty.call(remoteMap, rec.id) &&
      !state.pendingExamHistoryOps.has(rec.id)
  );

  const levelIds = new Set(LEVELS.map((lvl) => lvl.id));
  Object.values(localMap).forEach((rec) => {
    if (rec?.levelId) levelIds.add(rec.levelId);
  });
  levelIds.forEach((levelId) => {
    recomputeExamSummaryForLevel(levelId, null, state.examHistory, state.examResultByLevel);
  });

  return missingOnRemote;
}

function applySingleCardStatus(cardId, status) {
  if (!ALL_CARD_ID_SET.has(cardId) || state.pendingCardOps.has(cardId)) return;
  if (status === "mastered") {
    state.masteredSet.add(cardId);
    state.reviewSet.delete(cardId);
  } else if (status === "review") {
    state.reviewSet.add(cardId);
    state.masteredSet.delete(cardId);
  } else {
    state.masteredSet.delete(cardId);
    state.reviewSet.delete(cardId);
  }
}

function applyRemoteCards(cardsPayload) {
  const cardsObj =
    cardsPayload && typeof cardsPayload === "object" && !Array.isArray(cardsPayload)
      ? cardsPayload
      : {};
  ALL_CARD_IDS.forEach((cardId) => {
    applySingleCardStatus(cardId, cardsObj[cardId]);
  });
}

function applyRemoteRootSnapshot(rootPayload) {
  const rootObj =
    rootPayload && typeof rootPayload === "object" && !Array.isArray(rootPayload)
      ? rootPayload
      : {};
  LEVELS.forEach((lvl) => {
    const hwKey = getLevelHwKey(lvl);
    const examKey = getLevelExamKey(lvl);
    applyRemoteLessonsForLevel(lvl.id, rootObj[hwKey]);
    applyRemoteExamForLevel(lvl.id, rootObj[examKey]);
  });
  const missingExamRecords = applyRemoteExamHistory(rootObj.exam_history);
  applyRemoteCards(rootObj.cards);
  saveState();
  if (state.syncUrl && missingExamRecords.length > 0) {
    syncMissingExamHistoryToRemote(state.syncUrl, missingExamRecords);
  }
}

function renderHomeworkViews() {
  renderSyncBar();
  renderHeaderAndNav();
  renderExamBanner();
  renderUnitBanner();
  renderQuizHomeworkBar();
  renderExamHistoryTabBadge();
}

function renderSyncedViews() {
  renderHomeworkViews();
  renderFlashcards();
  renderListPanel();
  if (state.activeMode === "exam-history") {
    renderExamHistoryPanel();
  }
  if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
    renderSyncModalState();
  }
}

async function fetchRemoteRootState(dbUrl) {
  const response = await fetch(getRootSyncUrl(dbUrl), {
    method: "GET",
    cache: "no-store"
  });
  if (!response.ok) {
    throw createHttpError(response.status, `HTTP ${response.status}`);
  }
  const data = await response.json();
  if (data === null) {
    return {};
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error("올바른 Firebase Realtime Database 응답이 아닙니다.");
  }
  return data;
}

async function fetchRemoteState(dbUrl, levelId = state.activeLevel) {
  const response = await fetch(getHomeworkCollectionUrl(dbUrl, levelId), {
    method: "GET",
    cache: "no-store"
  });
  if (!response.ok) {
    throw createHttpError(response.status, `HTTP ${response.status}`);
  }
  const data = await response.json();
  if (data === null) {
    return {};
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new Error("올바른 Firebase Realtime Database 응답이 아닙니다.");
  }
  return data;
}

async function fetchRemoteExam(dbUrl, levelId = state.activeLevel) {
  const url = getExamUrl(dbUrl, levelId);
  if (!url) return null;
  try {
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== "object") return null;
    return normalizeExamResult(data);
  } catch {
    return null;
  }
}

async function putExamRemote(dbUrl, examResult, levelId = state.activeLevel) {
  const url = getExamUrl(dbUrl, levelId);
  if (!url) return { ok: false, status: 0 };
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(examResult)
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function putExamHistoryRecordRemote(dbUrl, record) {
  const url = getExamHistoryRecordUrl(dbUrl, record?.id);
  if (!url) return { ok: false, status: 0 };
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record)
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function fetchRemoteExamHistory(dbUrl) {
  const url = getExamHistoryCollectionUrl(dbUrl);
  if (!url) return null;
  try {
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (data === null) return {};
    if (!data || typeof data !== "object") return null;
    return normalizeExamHistoryMap(data);
  } catch {
    return null;
  }
}

async function saveExamResult(score, totalQuestions, wrongItems = [], targetLevelId = state.activeLevel) {
  state.syncWriteSeq += 1;
  const levelConfig = getLevelConfig(targetLevelId);
  const nowMs = Date.now();
  const takenAt = formatNowTimestampKst();
  const record = normalizeExamHistoryRecord({
    id: generateExamRecordId(nowMs),
    grade: levelConfig.grade || levelConfig.badge || "초3 1학기",
    levelId: levelConfig.id,
    levelLabel: levelConfig.label,
    examTitle: `${levelConfig.shortLabel} ${levelConfig.lessons.length}단원 종합 시험`,
    score,
    totalQuestions,
    passScore: EXAM_PASS_SCORE,
    passed: score >= EXAM_PASS_SCORE,
    takenAt,
    createdAtMs: nowMs,
    parentChecked: false,
    parentCheckedAt: "",
    wrongItems
  });

  if (!record) return;

  const opToken = (state.pendingExamHistoryOps.get(record.id) || 0) + 1;
  state.pendingExamHistoryOps.set(record.id, opToken);
  state.examHistory[record.id] = record;

  const nextResult = recomputeExamSummaryForLevel(
    levelConfig.id,
    null,
    state.examHistory,
    state.examResultByLevel
  );
  saveState();
  renderExamBanner();
  renderExamHistoryTabBadge();
  renderExamHistoryPanel();

  if (state.syncUrl) {
    try {
      const [historyRes, summaryRes] = await Promise.all([
        putExamHistoryRecordRemote(state.syncUrl, record),
        putExamRemote(state.syncUrl, nextResult, levelConfig.id)
      ]);
      if (historyRes.ok || summaryRes.ok) {
        state.syncStatus = "synced";
        state.syncMessage = "";
        state.lastSyncedAt = formatNowTimeShort();
        renderSyncBar();
      } else if (
        historyRes.status === 401 ||
        historyRes.status === 403 ||
        summaryRes.status === 401 ||
        summaryRes.status === 403
      ) {
        state.syncNeedsRulesUpdate = true;
        renderSyncBar();
        if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
          renderSyncModalState();
        }
      }
    } finally {
      if (state.pendingExamHistoryOps.get(record.id) === opToken) {
        state.pendingExamHistoryOps.delete(record.id);
      }
    }
  } else {
    state.pendingExamHistoryOps.delete(record.id);
  }
}

async function toggleExamRecordParentCheck(recordId) {
  const prev = state.examHistory?.[recordId];
  if (!prev) return;

  state.syncWriteSeq += 1;
  const nextChecked = !prev.parentChecked;
  const updated = normalizeExamHistoryRecord(
    {
      ...prev,
      parentChecked: nextChecked,
      parentCheckedAt: nextChecked ? formatNowTimestampKst() : ""
    },
    recordId
  );
  if (!updated) return;

  const opToken = (state.pendingExamHistoryOps.get(recordId) || 0) + 1;
  state.pendingExamHistoryOps.set(recordId, opToken);
  state.examHistory[recordId] = updated;
  saveState();
  renderExamHistoryTabBadge();
  renderExamHistoryPanel();

  if (!state.syncUrl) {
    state.pendingExamHistoryOps.delete(recordId);
    return;
  }

  try {
    const res = await putExamHistoryRecordRemote(state.syncUrl, updated);
    if (res.ok) {
      state.syncStatus = "synced";
      state.syncMessage = "";
      state.lastSyncedAt = formatNowTimeShort();
      renderSyncBar();
    } else if (res.status === 401 || res.status === 403) {
      state.syncNeedsRulesUpdate = true;
      renderSyncBar();
      if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
        renderSyncModalState();
      }
    }
  } finally {
    if (state.pendingExamHistoryOps.get(recordId) === opToken) {
      state.pendingExamHistoryOps.delete(recordId);
    }
  }
}

async function fetchRemoteCards(dbUrl) {
  const url = getCardsCollectionUrl(dbUrl);
  if (!url) return null;
  try {
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (data === null) return {};
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return data;
  } catch {
    return null;
  }
}

async function putCardRemote(dbUrl, cardId, status) {
  const url = getCardUrl(dbUrl, cardId);
  if (!url) return { ok: false, status: 0 };
  const res = await fetch(url, {
    method: status ? "PUT" : "DELETE",
    headers: status ? { "Content-Type": "application/json" } : undefined,
    body: status ? JSON.stringify(status) : undefined
  });
  if (!res.ok) {
    throw createHttpError(res.status, `HTTP ${res.status}`);
  }
  return { ok: true, status: res.status };
}

async function patchCardsRemote(dbUrl, updatesMap) {
  const url = getCardsCollectionUrl(dbUrl);
  if (!url) return;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updatesMap)
  });
  if (!res.ok) {
    throw createHttpError(res.status, `HTTP ${res.status}`);
  }
}

async function syncCardStatusChange(cardId, nextStatus) {
  state.syncWriteSeq += 1;
  applySingleCardStatusLocal(cardId, nextStatus);
  saveState();

  if (!state.syncUrl || !ALL_CARD_ID_SET.has(cardId)) return;

  const opToken = (state.pendingCardOps.get(cardId) || 0) + 1;
  state.pendingCardOps.set(cardId, opToken);

  try {
    await putCardRemote(state.syncUrl, cardId, nextStatus);
    if (state.pendingCardOps.get(cardId) === opToken) {
      state.pendingCardOps.delete(cardId);
      state.lastSyncedAt = formatNowTimeShort();
      if (state.syncStatus !== "error") {
        state.syncStatus = "synced";
      }
      renderSyncBar();
    }
  } catch (err) {
    if (state.pendingCardOps.get(cardId) === opToken) {
      state.pendingCardOps.delete(cardId);
      if (err && (err.status === 401 || err.status === 403)) {
        state.syncNeedsRulesUpdate = true;
        renderSyncBar();
        if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
          renderSyncModalState();
        }
      }
    }
  }
}

function applySingleCardStatusLocal(cardId, nextStatus) {
  if (nextStatus === "mastered") {
    state.masteredSet.add(cardId);
    state.reviewSet.delete(cardId);
  } else if (nextStatus === "review") {
    state.reviewSet.add(cardId);
    state.masteredSet.delete(cardId);
  } else {
    state.masteredSet.delete(cardId);
    state.reviewSet.delete(cardId);
  }
}

async function syncCardStatusesBatch(updatesMap) {
  const cardIds = Object.keys(updatesMap || {});
  if (!state.syncUrl || cardIds.length === 0) return;

  state.syncWriteSeq += 1;
  const tokens = new Map();
  cardIds.forEach((cardId) => {
    const tok = (state.pendingCardOps.get(cardId) || 0) + 1;
    state.pendingCardOps.set(cardId, tok);
    tokens.set(cardId, tok);
  });

  try {
    await patchCardsRemote(state.syncUrl, updatesMap);
    cardIds.forEach((cardId) => {
      if (state.pendingCardOps.get(cardId) === tokens.get(cardId)) {
        state.pendingCardOps.delete(cardId);
      }
    });
    state.lastSyncedAt = formatNowTimeShort();
    if (state.syncStatus !== "error") {
      state.syncStatus = "synced";
    }
    renderSyncBar();
  } catch (err) {
    cardIds.forEach((cardId) => {
      if (state.pendingCardOps.get(cardId) === tokens.get(cardId)) {
        state.pendingCardOps.delete(cardId);
      }
    });
    if (err && (err.status === 401 || err.status === 403)) {
      state.syncNeedsRulesUpdate = true;
      renderSyncBar();
      if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
        renderSyncModalState();
      }
    }
  }
}

async function putLessonRemote(dbUrl, lessonId, entry) {
  const response = await fetch(getLessonUrl(dbUrl, lessonId), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(toRemoteHomeworkPayload(entry))
  });
  if (!response.ok) {
    throw createHttpError(response.status, `HTTP ${response.status}`);
  }
  const data = await response.json();
  return normalizeHomeworkEntry(data);
}

function disconnectRealtimeStream() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  state.streamConnected = false;
}

function applyRootLessonFieldUpdate(levelId, lessonId, field, value) {
  if (state.pendingLessonOps.has(lessonId)) return;
  const map = state.homeworkByLevel[levelId];
  if (!map) return;
  const prev = map[lessonId] || createEmptyHomeworkEntry();
  map[lessonId] = normalizeHomeworkEntry({ ...prev, [field]: value });
  state.homeworkMap = state.homeworkByLevel[state.activeLevel];
}

function handleFirebaseRootStreamPut(rawData) {
  let payload;
  try {
    payload = JSON.parse(rawData);
  } catch {
    return;
  }
  if (!payload || typeof payload !== "object") return;

  const path = String(payload.path || "");
  const data = payload.data;
  let updated = false;

  if (path === "/") {
    applyRemoteRootSnapshot(data);
    updated = true;
  } else if (path === "/exam_history") {
    const missing = applyRemoteExamHistory(data);
    saveState();
    if (state.syncUrl && missing.length > 0) {
      syncMissingExamHistoryToRemote(state.syncUrl, missing);
    }
    updated = true;
  } else if (path === "/cards") {
    applyRemoteCards(data);
    saveState();
    updated = true;
  } else {
    const topKey = path.startsWith("/") ? path.slice(1) : "";
    const topLevelByHw = topKey && !topKey.includes("/") ? findLevelByHwKey(topKey) : null;
    const topLevelByExam = topKey && !topKey.includes("/") ? findLevelByExamKey(topKey) : null;

    if (topLevelByHw) {
      applyRemoteLessonsForLevel(topLevelByHw.id, data);
      saveState();
      updated = true;
    } else if (topLevelByExam) {
      applyRemoteExamForLevel(topLevelByExam.id, data);
      saveState();
      updated = true;
    } else {
      let m;
      if ((m = path.match(/^\/exam_history\/([A-Za-z0-9_-]+)$/))) {
        const [, recordId] = m;
        if (!state.pendingExamHistoryOps.has(recordId)) {
          if (data && typeof data === "object") {
            const norm = normalizeExamHistoryRecord(data, recordId);
            if (norm) {
              state.examHistory[recordId] = norm;
              recomputeExamSummaryForLevel(norm.levelId, null, state.examHistory, state.examResultByLevel);
              saveState();
              updated = true;
            }
          }
        } else {
          updated = true;
        }
      } else if ((m = path.match(/^\/exam_history\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)$/))) {
        const [, recordId, field] = m;
        if (!state.pendingExamHistoryOps.has(recordId) && state.examHistory[recordId]) {
          const nextRec = normalizeExamHistoryRecord(
            { ...state.examHistory[recordId], [field]: data },
            recordId
          );
          if (nextRec) {
            state.examHistory[recordId] = nextRec;
            recomputeExamSummaryForLevel(nextRec.levelId, null, state.examHistory, state.examResultByLevel);
            saveState();
            updated = true;
          }
        }
      } else if ((m = path.match(/^\/([^/]+)\/([^/]+)$/))) {
        const [, seg1, seg2] = m;
        const levelByHw = findLevelByHwKey(seg1);
        const levelByExam = findLevelByExamKey(seg1);
        if (levelByHw && levelByHw.lessons.some((l) => l.id === seg2)) {
          if (!state.pendingLessonOps.has(seg2)) {
            state.homeworkByLevel[levelByHw.id][seg2] = normalizeHomeworkEntry(data);
            state.homeworkMap = state.homeworkByLevel[state.activeLevel];
            saveState();
          }
          updated = true;
        } else if (
          levelByExam &&
          /^(lastScore|bestScore|totalQuestions|passed|updatedAt)$/.test(seg2)
        ) {
          const prevExam = state.examResultByLevel[levelByExam.id] || createEmptyExamResult();
          applyRemoteExamForLevel(levelByExam.id, { ...prevExam, [seg2]: data });
          saveState();
          updated = true;
        } else if (seg1 === "cards" && ALL_CARD_ID_SET.has(seg2)) {
          applySingleCardStatus(seg2, data);
          saveState();
          updated = true;
        }
      } else if (
        (m = path.match(
          /^\/([^/]+)\/([^/]+)\/(checked|source|updatedAt|lastScore|bestScore|totalQuestions)$/
        ))
      ) {
        const [, hwKey, lessonId, field] = m;
        const levelByHw = findLevelByHwKey(hwKey);
        if (levelByHw && levelByHw.lessons.some((l) => l.id === lessonId)) {
          applyRootLessonFieldUpdate(levelByHw.id, lessonId, field, data);
          saveState();
          updated = true;
        }
      }
    }
  }

  if (!updated) return;

  state.streamConnected = true;
  state.lastStreamEventAt = Date.now();
  state.syncStatus = "synced";
  state.syncNeedsRulesUpdate = false;
  state.syncMessage = "";
  state.lastSyncedAt = formatNowTimeShort();
  renderSyncedViews();
}

function handleFirebaseRootStreamPatch(rawData) {
  let payload;
  try {
    payload = JSON.parse(rawData);
  } catch {
    return;
  }
  if (!payload || typeof payload !== "object") return;

  const path = String(payload.path || "");
  const data = payload.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;

  let updated = false;

  if (path === "/") {
    let touchedMissingHistory = [];
    Object.keys(data).forEach((key) => {
      const lvlByHw = findLevelByHwKey(key);
      if (lvlByHw) {
        applyRemoteLessonsForLevel(lvlByHw.id, data[key]);
        updated = true;
        return;
      }
      const lvlByExam = findLevelByExamKey(key);
      if (lvlByExam) {
        applyRemoteExamForLevel(lvlByExam.id, data[key]);
        updated = true;
        return;
      }
      if (key === "exam_history") {
        touchedMissingHistory = applyRemoteExamHistory(data.exam_history);
        updated = true;
        return;
      }
      if (key === "cards") {
        applyRemoteCards(data.cards);
        updated = true;
      }
    });
    if (state.syncUrl && touchedMissingHistory.length > 0) {
      syncMissingExamHistoryToRemote(state.syncUrl, touchedMissingHistory);
    }
  } else if (path === "/exam_history") {
    Object.entries(data).forEach(([recordId, recData]) => {
      if (state.pendingExamHistoryOps.has(recordId)) return;
      const norm = normalizeExamHistoryRecord(recData, recordId);
      if (norm) {
        state.examHistory[recordId] = norm;
        recomputeExamSummaryForLevel(norm.levelId, null, state.examHistory, state.examResultByLevel);
        updated = true;
      }
    });
  } else if (path === "/cards") {
    Object.entries(data).forEach(([cardId, status]) => {
      if (ALL_CARD_ID_SET.has(cardId)) {
        applySingleCardStatus(cardId, status);
        updated = true;
      }
    });
  } else {
    const topKey = path.startsWith("/") ? path.slice(1) : "";
    const topLevelByHw = topKey && !topKey.includes("/") ? findLevelByHwKey(topKey) : null;
    const topLevelByExam = topKey && !topKey.includes("/") ? findLevelByExamKey(topKey) : null;

    if (topLevelByHw) {
      Object.keys(data).forEach((lessonId) => {
        if (
          topLevelByHw.lessons.some((l) => l.id === lessonId) &&
          !state.pendingLessonOps.has(lessonId)
        ) {
          state.homeworkByLevel[topLevelByHw.id][lessonId] = normalizeHomeworkEntry(data[lessonId]);
          updated = true;
        }
      });
      state.homeworkMap = state.homeworkByLevel[state.activeLevel];
    } else if (topLevelByExam) {
      const prev = state.examResultByLevel[topLevelByExam.id] || createEmptyExamResult();
      applyRemoteExamForLevel(topLevelByExam.id, { ...prev, ...data });
      updated = true;
    } else {
      let m;
      if ((m = path.match(/^\/exam_history\/([A-Za-z0-9_-]+)$/))) {
        const [, recordId] = m;
        if (!state.pendingExamHistoryOps.has(recordId)) {
          const prev = state.examHistory[recordId] || {};
          const nextRec = normalizeExamHistoryRecord({ ...prev, ...data }, recordId);
          if (nextRec) {
            state.examHistory[recordId] = nextRec;
            recomputeExamSummaryForLevel(nextRec.levelId, null, state.examHistory, state.examResultByLevel);
            updated = true;
          }
        }
      } else if ((m = path.match(/^\/([^/]+)\/([^/]+)$/))) {
        const [, hwKey, lessonId] = m;
        const levelByHw = findLevelByHwKey(hwKey);
        if (levelByHw && levelByHw.lessons.some((l) => l.id === lessonId)) {
          if (!state.pendingLessonOps.has(lessonId)) {
            const prev = state.homeworkByLevel[levelByHw.id][lessonId] || createEmptyHomeworkEntry();
            state.homeworkByLevel[levelByHw.id][lessonId] = normalizeHomeworkEntry({
              ...prev,
              ...data
            });
            state.homeworkMap = state.homeworkByLevel[state.activeLevel];
          }
          updated = true;
        }
      }
    }
  }

  if (!updated) return;

  saveState();
  state.streamConnected = true;
  state.lastStreamEventAt = Date.now();
  state.syncStatus = "synced";
  state.syncNeedsRulesUpdate = false;
  state.syncMessage = "";
  state.lastSyncedAt = formatNowTimeShort();
  renderSyncedViews();
}

function handleFirebaseLegacyStreamPut(rawData) {
  let payload;
  try {
    payload = JSON.parse(rawData);
  } catch {
    return;
  }
  if (!payload || typeof payload !== "object") return;

  const path = String(payload.path || "");
  const data = payload.data;

  if (path === "/") {
    applyRemoteLessons(data);
  } else {
    const lessonMatch = path.match(/^\/((?:l2-)?lesson-[1-6])$/);
    if (lessonMatch) {
      const lessonId = lessonMatch[1];
      const levelId = getLevelForLessonId(lessonId).id;
      if (!state.pendingLessonOps.has(lessonId)) {
        state.homeworkByLevel[levelId][lessonId] = normalizeHomeworkEntry(data);
        state.homeworkMap = state.homeworkByLevel[state.activeLevel];
        saveState();
      }
    } else {
      const fieldMatch = path.match(
        /^\/((?:l2-)?lesson-[1-6])\/(checked|source|updatedAt|lastScore|bestScore|totalQuestions)$/
      );
      if (fieldMatch) {
        const [, lessonId, field] = fieldMatch;
        const levelId = getLevelForLessonId(lessonId).id;
        applyRootLessonFieldUpdate(levelId, lessonId, field, data);
        saveState();
      } else {
        return;
      }
    }
  }

  state.streamConnected = true;
  state.lastStreamEventAt = Date.now();
  state.syncStatus = "synced";
  state.syncMessage = "";
  state.lastSyncedAt = formatNowTimeShort();
  renderSyncedViews();
}

function handleFirebaseLegacyStreamPatch(rawData) {
  let payload;
  try {
    payload = JSON.parse(rawData);
  } catch {
    return;
  }
  if (!payload || typeof payload !== "object") return;

  const path = String(payload.path || "");
  const data = payload.data;
  if (!data || typeof data !== "object") return;

  if (path === "/") {
    Object.keys(data).forEach((key) => {
      if (isValidLessonId(key) && !state.pendingLessonOps.has(key)) {
        const levelId = getLevelForLessonId(key).id;
        state.homeworkByLevel[levelId][key] = normalizeHomeworkEntry(data[key]);
      }
    });
    state.homeworkMap = state.homeworkByLevel[state.activeLevel];
    saveState();
  } else {
    const lessonMatch = path.match(/^\/((?:l2-)?lesson-[1-6])$/);
    if (lessonMatch) {
      const lessonId = lessonMatch[1];
      const levelId = getLevelForLessonId(lessonId).id;
      if (!state.pendingLessonOps.has(lessonId)) {
        const prev = state.homeworkByLevel[levelId][lessonId] || createEmptyHomeworkEntry();
        state.homeworkByLevel[levelId][lessonId] = normalizeHomeworkEntry({ ...prev, ...data });
        state.homeworkMap = state.homeworkByLevel[state.activeLevel];
        saveState();
      }
    } else {
      return;
    }
  }

  state.streamConnected = true;
  state.lastStreamEventAt = Date.now();
  state.syncStatus = "synced";
  state.syncMessage = "";
  state.lastSyncedAt = formatNowTimeShort();
  renderSyncedViews();
}

function connectRealtimeStream() {
  disconnectRealtimeStream();
  if (!state.syncUrl || typeof window.EventSource !== "function") return;

  const isLegacyMode = state.syncRootFallback;
  const streamUrl = isLegacyMode
    ? getHomeworkCollectionUrl(state.syncUrl, state.activeLevel)
    : getRootSyncUrl(state.syncUrl);

  const es = new window.EventSource(streamUrl);
  state.eventSource = es;

  es.addEventListener("put", (event) => {
    if (state.eventSource !== es) return;
    if (isLegacyMode) {
      handleFirebaseLegacyStreamPut(event.data);
    } else {
      handleFirebaseRootStreamPut(event.data);
    }
  });

  es.addEventListener("patch", (event) => {
    if (state.eventSource !== es) return;
    if (isLegacyMode) {
      handleFirebaseLegacyStreamPatch(event.data);
    } else {
      handleFirebaseRootStreamPatch(event.data);
    }
  });

  es.addEventListener("keep-alive", () => {
    if (state.eventSource !== es) return;
    state.streamConnected = true;
    state.lastStreamEventAt = Date.now();
  });

  const handlePermissionError = () => {
    if (state.eventSource !== es) return;
    if (!isLegacyMode) {
      state.syncRootFallback = true;
      state.syncNeedsRulesUpdate = true;
      connectRealtimeStream();
      pullHomeworkFromRemote({ silent: true });
      return;
    }
    disconnectRealtimeStream();
    state.syncStatus = "error";
    state.syncMessage =
      "Firebase 권한 오류(401)예요. '연결 설정'에서 최신 규칙을 복사해 Firebase 콘솔에 게시해 주세요.";
    renderSyncBar();
  };

  es.addEventListener("cancel", handlePermissionError);
  es.addEventListener("auth_revoked", handlePermissionError);

  es.onerror = () => {
    if (state.eventSource !== es) return;
    state.streamConnected = false;
    renderSyncBar();
  };
}

async function pullHomeworkFromRemote({ silent = false } = {}) {
  if (!state.syncUrl) return;
  const pullStartSeq = state.syncWriteSeq;
  if (!silent) {
    state.syncStatus = "syncing";
    state.syncMessage = "";
    renderSyncBar();
  }

  if (silent && state.syncRootFallback) {
    try {
      const lessonsData = await fetchRemoteState(state.syncUrl, state.activeLevel);
      if (state.syncWriteSeq !== pullStartSeq) return;
      applyRemoteLessonsForLevel(state.activeLevel, lessonsData);
      saveState();
      state.syncStatus = "synced";
      state.syncMessage = "";
      state.lastSyncedAt = formatNowTimeShort();
      renderSyncedViews();
    } catch {
      // Keep current sync indicator if a silent background poll fails
    }
    return;
  }

  try {
    const rootData = await fetchRemoteRootState(state.syncUrl);
    if (state.syncWriteSeq !== pullStartSeq) return;
    const wasFallback = state.syncRootFallback;
    state.syncRootFallback = false;
    state.syncNeedsRulesUpdate = false;
    applyRemoteRootSnapshot(rootData);
    state.syncStatus = "synced";
    state.syncMessage = "";
    state.lastSyncedAt = formatNowTimeShort();
    if (wasFallback) {
      connectRealtimeStream();
    }
    renderSyncedViews();
  } catch (err) {
    if (state.syncWriteSeq !== pullStartSeq) return;
    if (err && (err.status === 401 || err.status === 403)) {
      const wasFallback = state.syncRootFallback;
      state.syncRootFallback = true;
      state.syncNeedsRulesUpdate = true;
      try {
        const [lessonsData, remoteExam, remoteCards, remoteHistory] = await Promise.all([
          fetchRemoteState(state.syncUrl, state.activeLevel),
          fetchRemoteExam(state.syncUrl, state.activeLevel),
          fetchRemoteCards(state.syncUrl),
          fetchRemoteExamHistory(state.syncUrl)
        ]);
        if (state.syncWriteSeq !== pullStartSeq) return;
        applyRemoteLessonsForLevel(state.activeLevel, lessonsData);
        if (remoteExam && remoteExam.lastScore !== null) {
          applyRemoteExamForLevel(state.activeLevel, remoteExam);
        }
        if (remoteCards !== null) {
          applyRemoteCards(remoteCards);
        }
        if (remoteHistory !== null) {
          applyRemoteExamHistory(remoteHistory);
        }
        saveState();
        state.syncStatus = "synced";
        state.syncMessage = "";
        state.lastSyncedAt = formatNowTimeShort();
        if (!wasFallback) {
          connectRealtimeStream();
        }
        renderSyncedViews();
        return;
      } catch (fallbackErr) {
        if (!silent || state.syncStatus !== "synced") {
          state.syncStatus = "error";
          state.syncMessage = formatSyncErrorMessage(fallbackErr);
          renderSyncBar();
        }
        return;
      }
    }

    if (!silent || state.syncStatus !== "synced") {
      state.syncStatus = "error";
      state.syncMessage = formatSyncErrorMessage(err);
      renderSyncBar();
    }
  }
}

async function saveLessonHomeworkEntry(lessonId, rawEntry) {
  state.syncWriteSeq += 1;
  const opToken = (state.pendingLessonOps.get(lessonId) || 0) + 1;
  state.pendingLessonOps.set(lessonId, opToken);
  const targetLevelId = getLevelForLessonId(lessonId).id;

  const nextEntry = normalizeHomeworkEntry(rawEntry);
  state.homeworkByLevel[targetLevelId][lessonId] = nextEntry;
  state.homeworkMap = state.homeworkByLevel[state.activeLevel];
  saveState();
  renderHeaderAndNav();
  renderExamBanner();
  renderUnitBanner();
  renderQuizHomeworkBar();

  if (!state.syncUrl) {
    state.pendingLessonOps.delete(lessonId);
    return;
  }

  state.syncStatus = "syncing";
  state.syncMessage = "";
  renderSyncBar();

  try {
    const savedEntry = await putLessonRemote(state.syncUrl, lessonId, nextEntry);
    if (state.pendingLessonOps.get(lessonId) === opToken) {
      state.pendingLessonOps.delete(lessonId);
      state.homeworkByLevel[targetLevelId][lessonId] = savedEntry;
      state.homeworkMap = state.homeworkByLevel[state.activeLevel];
      saveState();
      state.syncStatus = "synced";
      state.syncMessage = "";
      state.lastSyncedAt = formatNowTimeShort();
      renderSyncedViews();
    }
  } catch (err) {
    if (state.pendingLessonOps.get(lessonId) === opToken) {
      state.pendingLessonOps.delete(lessonId);
      state.syncStatus = "error";
      state.syncMessage = formatSyncErrorMessage(
        err,
        "Firebase 저장에 실패했어요. 잠시 후 새로고침을 눌러 확인해 주세요."
      );
      if (err && (err.status === 401 || err.status === 403)) {
        state.syncNeedsRulesUpdate = true;
      }
      renderSyncBar();
    }
  }
}

function setLessonHomework(lessonId, checked, source = "manual") {
  const prev = getHomeworkEntry(lessonId);
  const hasScore = prev.lastScore !== null;
  const nextEntry = {
    ...prev,
    checked: Boolean(checked),
    source: checked
      ? source === "quiz"
        ? "퀴즈 통과"
        : "직접 체크"
      : hasScore
        ? "퀴즈 기록"
        : "",
    updatedAt: checked
      ? formatNowTimestampKst()
      : hasScore
        ? prev.updatedAt || formatNowTimestampKst()
        : ""
  };
  return saveLessonHomeworkEntry(lessonId, nextEntry);
}

function recordLessonQuizResult(lessonId, score, totalQuestions) {
  const prev = getHomeworkEntry(lessonId);
  const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
  const cleanTotal = Math.max(1, Math.floor(Number(totalQuestions) || 6));
  const passed = cleanScore >= 5;
  const checked = prev.checked || passed;
  const bestScore =
    prev.bestScore !== null ? Math.max(prev.bestScore, cleanScore) : cleanScore;
  const source = passed
    ? "퀴즈 통과"
    : prev.checked
      ? prev.source || "퀴즈 통과"
      : "퀴즈 도전";

  return saveLessonHomeworkEntry(lessonId, {
    checked,
    source,
    updatedAt: formatNowTimestampKst(),
    lastScore: cleanScore,
    bestScore,
    totalQuestions: cleanTotal
  });
}

function resetLessonHomework(lessonId) {
  return saveLessonHomeworkEntry(lessonId, createEmptyHomeworkEntry());
}

function renderLevelSwitcher() {
  if (!els.levelSwitcher) return;
  els.levelSwitcher.innerHTML = "";
  LEVELS.forEach((level) => {
    const hwMap = state.homeworkByLevel[level.id] || {};
    const doneCount = level.lessons.filter((l) => Boolean(hwMap[l.id]?.checked)).length;
    const isActive = state.activeLevel === level.id;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "level-btn";
    if (isActive) {
      btn.classList.add("is-active");
    }
    btn.setAttribute("aria-pressed", String(isActive));

    const main = document.createElement("div");
    main.className = "level-btn-main";

    const title = document.createElement("span");
    title.className = "level-btn-title";
    title.textContent = level.label;

    const sub = document.createElement("span");
    sub.className = "level-btn-sub";
    sub.textContent = level.subtitle;

    main.append(title, sub);

    const badge = document.createElement("span");
    badge.className = "level-btn-badge";
    badge.textContent = `${doneCount} / ${level.lessons.length}`;

    btn.append(main, badge);
    btn.addEventListener("click", () => setActiveLevel(level.id));
    els.levelSwitcher.append(btn);
  });
}

function setActiveLevel(levelId) {
  if (state.activeLevel === levelId) return;
  const targetLevel = getLevelConfig(levelId);
  stopSpeech();
  clearImageryTimer();

  state.homeworkByLevel[state.activeLevel] = state.homeworkMap;
  state.examResultByLevel[state.activeLevel] = state.examResult;
  state.activeLessonByLevel[state.activeLevel] = state.activeLessonId;

  state.activeLevel = targetLevel.id;
  state.homeworkMap = state.homeworkByLevel[targetLevel.id];
  state.examResult = state.examResultByLevel[targetLevel.id];
  state.activeLessonId = state.activeLessonByLevel[targetLevel.id] || targetLevel.lessons[0].id;
  state.quiz = null;
  state.sentences = null;
  state.imagery.index = 0;
  state.imagery.revealed = false;
  state.imagery.matchSelectedId = null;
  state.imagery.matchOptions = [];

  resetCardOrderForLesson(false);
  saveState();
  renderAll();

  if (state.syncUrl) {
    if (state.syncRootFallback || !state.streamConnected) {
      pullHomeworkFromRemote({ silent: false });
      connectRealtimeStream();
    }
  }
}

// Rendering
function renderHeaderAndNav() {
  const activeLevel = getActiveLevelConfig();
  const activeLessons = activeLevel.lessons;

  if (els.headerGradeCaption) {
    els.headerGradeCaption.textContent = `${activeLevel.badge} · ${activeLevel.label} · 핵심 ${activeLessons.length}단원`;
  }
  renderLevelSwitcher();

  const totalItems = getAllItemsCount();
  const totalMastered = activeLessons.reduce(
    (sum, l) => sum + l.items.filter((item) => state.masteredSet.has(item.id)).length,
    0
  );
  const totalPct = totalItems > 0 ? Math.round((totalMastered / totalItems) * 100) : 0;

  els.totalMasteredText.textContent = `${totalMastered} / ${totalItems}`;
  els.totalProgressFill.style.width = `${totalPct}%`;

  const totalHwChecked = getHomeworkCheckedCount();
  const totalHwPct =
    activeLessons.length > 0 ? Math.round((totalHwChecked / activeLessons.length) * 100) : 0;
  if (els.totalHomeworkText) {
    els.totalHomeworkText.textContent = `${totalHwChecked} / ${activeLessons.length}`;
  }
  if (els.totalHomeworkFill) {
    els.totalHomeworkFill.style.width = `${totalHwPct}%`;
  }
  if (els.totalQuizScoreText) {
    const scoreTotals = getSyncedQuizScoreTotals();
    if (scoreTotals.attemptedCount > 0) {
      els.totalQuizScoreText.hidden = false;
      els.totalQuizScoreText.textContent = `퀴즈 맞힘 ${scoreTotals.correct} / ${scoreTotals.total}`;
    } else {
      els.totalQuizScoreText.hidden = true;
      els.totalQuizScoreText.textContent = "";
    }
  }

  els.btnRateSlow.classList.toggle("is-active", state.rate === 0.75);
  els.btnRateNormal.classList.toggle("is-active", state.rate === 1);
  els.toggleRepeat.checked = state.repeatTwice;

  renderSyncBar();

  els.lessonNav.innerHTML = "";
  activeLessons.forEach((lesson) => {
    const masteredInLesson = lesson.items.filter((item) => state.masteredSet.has(item.id)).length;
    const hwEntry = getHomeworkEntry(lesson.id);
    const hwDone = hwEntry.checked;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lesson-btn";
    if (lesson.id === state.activeLessonId) {
      btn.classList.add("is-active");
    }
    if (hwDone) {
      btn.classList.add("is-homework-done");
    }
    btn.dataset.lessonId = lesson.id;

    const top = document.createElement("div");
    top.className = "lesson-btn-top";

    const num = document.createElement("span");
    num.className = "lesson-btn-num";
    num.textContent = `Lesson ${lesson.number}`;

    const meta = document.createElement("span");
    meta.className = "lesson-btn-meta";

    const rightMeta = document.createElement("span");
    rightMeta.className = "lesson-btn-count";
    rightMeta.textContent = `${masteredInLesson}/${lesson.items.length}`;
    meta.append(rightMeta);

    if (hwDone) {
      const hwCheck = document.createElement("span");
      hwCheck.className = "lesson-hw-check";
      hwCheck.title = "숙제 확인 완료";
      hwCheck.setAttribute("aria-label", "숙제 확인 완료");
      hwCheck.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4L6.4 11.6L12.8 4.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      meta.append(hwCheck);
    }

    top.append(num, meta);

    const title = document.createElement("span");
    title.className = "lesson-btn-title";
    title.textContent = lesson.titleKo;

    btn.append(top, title);

    if (hwEntry.lastScore !== null) {
      const scoreBadge = document.createElement("span");
      scoreBadge.className = "lesson-quiz-score";
      if (hwDone || hwEntry.lastScore >= 5) {
        scoreBadge.classList.add("is-passed");
      }
      scoreBadge.textContent = `퀴즈 ${hwEntry.lastScore}/${hwEntry.totalQuestions}`;
      btn.append(scoreBadge);
    }

    btn.addEventListener("click", () => selectLesson(lesson.id));
    els.lessonNav.append(btn);
  });
}

function renderUnitBanner() {
  const lesson = getActiveLesson();
  applyUnitTheme(lesson);

  const masteredInUnit = lesson.items.filter((item) => state.masteredSet.has(item.id)).length;
  const pct = Math.round((masteredInUnit / lesson.items.length) * 100);
  const hwEntry = getHomeworkEntry(lesson.id);

  els.unitNumberTag.textContent = `Lesson ${lesson.number}`;
  els.btnToggleHomework.classList.toggle("is-checked", hwEntry.checked);
  els.btnToggleHomework.setAttribute("aria-checked", String(hwEntry.checked));
  els.unitHwLabel.textContent = hwEntry.checked ? "숙제 확인 완료" : "숙제 확인 체크";

  if (hwEntry.checked || hwEntry.lastScore !== null) {
    const parts = [];
    if (hwEntry.lastScore !== null) {
      let scoreStr = `맞힌 개수 ${hwEntry.lastScore}/${hwEntry.totalQuestions}`;
      if (hwEntry.bestScore !== null && hwEntry.bestScore > hwEntry.lastScore) {
        scoreStr += ` (최고 ${hwEntry.bestScore}/${hwEntry.totalQuestions})`;
      }
      parts.push(scoreStr);
    }
    if (hwEntry.source) parts.push(hwEntry.source);
    if (hwEntry.updatedAt) parts.push(hwEntry.updatedAt);

    if (parts.length > 0) {
      els.unitHwMeta.hidden = false;
      els.unitHwMeta.classList.toggle("is-unpassed", !hwEntry.checked);
      els.unitHwMeta.textContent = parts.join(" · ");
    } else {
      els.unitHwMeta.hidden = true;
      els.unitHwMeta.classList.remove("is-unpassed");
      els.unitHwMeta.textContent = "";
    }
  } else {
    els.unitHwMeta.hidden = true;
    els.unitHwMeta.classList.remove("is-unpassed");
    els.unitHwMeta.textContent = "";
  }

  els.unitTitleEn.textContent = lesson.titleEn;
  els.unitSubtitle.textContent = `${lesson.titleKo} · ${lesson.topic}`;
  els.unitProgressText.textContent = `${masteredInUnit} / ${lesson.items.length}`;
  els.unitProgressFill.style.width = `${pct}%`;
}

function renderQuizHomeworkBar() {
  if (!els.btnQuizToggleHomework) return;
  const lesson = getActiveLesson();
  const hwEntry = getHomeworkEntry(lesson.id);

  els.btnQuizToggleHomework.classList.toggle("is-checked", hwEntry.checked);
  els.btnQuizToggleHomework.setAttribute("aria-checked", String(hwEntry.checked));
  els.quizHwBtnLabel.textContent = hwEntry.checked ? "숙제 확인 완료" : "숙제 확인 체크";

  if (els.quizHwScoreBadge) {
    if (hwEntry.lastScore !== null) {
      els.quizHwScoreBadge.hidden = false;
      els.quizHwScoreBadge.classList.toggle(
        "is-passed",
        hwEntry.checked || hwEntry.lastScore >= 5
      );
      if (hwEntry.bestScore !== null && hwEntry.bestScore > hwEntry.lastScore) {
        els.quizHwScoreBadge.textContent = `최근 ${hwEntry.lastScore}/${hwEntry.totalQuestions} · 최고 ${hwEntry.bestScore}/${hwEntry.totalQuestions}`;
      } else {
        els.quizHwScoreBadge.textContent = `최근 맞힌 개수 ${hwEntry.lastScore} / ${hwEntry.totalQuestions}`;
      }
    } else {
      els.quizHwScoreBadge.hidden = true;
      els.quizHwScoreBadge.classList.remove("is-passed");
      els.quizHwScoreBadge.textContent = "";
    }
  }

  if (hwEntry.checked) {
    els.quizHwTitle.textContent = `Lesson ${lesson.number} 숙제 확인 완료`;
    const meta = [hwEntry.source, hwEntry.updatedAt].filter(Boolean).join(" · ");
    els.quizHwDesc.textContent = meta
      ? `${meta} · 다시 누르면 체크를 해제할 수 있어요.`
      : "체크가 완료되었어요. 다시 누르면 체크를 해제할 수 있어요.";
  } else if (hwEntry.lastScore !== null) {
    els.quizHwTitle.textContent = `Lesson ${lesson.number} 숙제 확인`;
    els.quizHwDesc.textContent =
      "5문제 이상 맞히면 자동 체크되며, 직접 체크할 수도 있어요.";
  } else {
    els.quizHwTitle.textContent = `Lesson ${lesson.number} 숙제 확인`;
    els.quizHwDesc.textContent =
      "5문제 이상 맞히면 자동 체크되며, 직접 체크하거나 해제할 수도 있어요.";
  }
}

function renderModeTabs() {
  const tabs = [
    { key: "flashcards", tab: els.tabFlashcards, panel: els.panelFlashcards },
    { key: "imagery", tab: els.tabImagery, panel: els.panelImagery },
    { key: "sentences", tab: els.tabSentences, panel: els.panelSentences },
    { key: "list", tab: els.tabList, panel: els.panelList },
    { key: "quiz", tab: els.tabQuiz, panel: els.panelQuiz },
    { key: "exam-history", tab: els.tabExamHistory, panel: els.panelExamHistory }
  ];

  tabs.forEach(({ key, tab, panel }) => {
    if (!tab || !panel) return;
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
  if (els.cardVisualFront) {
    els.cardVisualFront.innerHTML = renderSceneMarkup(item, lesson);
  }
  if (els.cardCueFront) {
    els.cardCueFront.textContent = getImageCue(item, lesson);
  }
  els.cardEmojiFront.textContent = item.emoji;
  els.cardEmojiBack.textContent = item.emoji;
  els.cardEnglishFront.textContent = item.en;
  els.cardEnglishBack.textContent = item.en;
  const hasPhonetic = Boolean(item.phonetic);
  if (els.cardPhoneticFront) {
    els.cardPhoneticFront.hidden = !hasPhonetic;
    els.cardPhoneticFront.textContent = hasPhonetic ? item.phonetic : "";
  }
  if (els.cardPhoneticBack) {
    els.cardPhoneticBack.hidden = !hasPhonetic;
    els.cardPhoneticBack.textContent = hasPhonetic ? item.phonetic : "";
  }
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

  if (item.phonetic) {
    const phonetic = document.createElement("span");
    phonetic.className = "list-phonetic";
    phonetic.textContent = item.phonetic;
    top.append(emoji, en, phonetic, ko);
  } else {
    top.append(emoji, en, ko);
  }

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
    finished: false,
    resultRecorded: false
  };
}

function renderQuizPanel() {
  const lesson = getActiveLesson();
  if (!state.quiz || state.quiz.lessonId !== lesson.id) {
    state.quiz = buildQuizForLesson(lesson);
  }

  renderQuizHomeworkBar();

  const quiz = state.quiz;
  els.quizBox.innerHTML = "";

  if (quiz.finished) {
    const result = document.createElement("div");
    result.className = "quiz-result";

    if (!quiz.resultRecorded) {
      quiz.resultRecorded = true;
      recordLessonQuizResult(lesson.id, quiz.score, quiz.questions.length);
    }

    const passed = quiz.score >= 5;
    if (passed) {
      const stampBadge = document.createElement("div");
      stampBadge.className = "quiz-stamp-earned";
      stampBadge.textContent = "참 잘했어요! 숙제 확인 체크 완료";
      result.append(stampBadge);
    }

    const title = document.createElement("h3");
    title.textContent = passed
      ? `축하해요, 찬하! ${quiz.score} / ${quiz.questions.length}점 — 숙제 확인 체크 완료!`
      : `이번 점수는 ${quiz.score} / ${quiz.questions.length}점이에요.`;

    const desc = document.createElement("p");
    desc.textContent = passed
      ? `Lesson ${lesson.number} (${lesson.titleKo}) 핵심 표현과 단어를 멋지게 해냈어요.`
      : "맞힌 개수가 기록되었어요. 5문제 이상 맞히면 숙제 확인에 체크 표시가 됩니다!";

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

    promptCard.append(kindLabel, promptText);
    if (q.mode === "en-to-ko" && q.target.phonetic) {
      const phonEl = document.createElement("p");
      phonEl.className = "quiz-phonetic";
      phonEl.textContent = q.target.phonetic;
      promptCard.append(phonEl);
    }
    promptCard.append(speakPromptBtn);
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
        syncCardStatusChange(q.target.id, "review");
        renderHeaderAndNav();
        renderUnitBanner();
        renderFlashcards();
        renderListPanel();
      }
      if (quiz.index === quiz.questions.length - 1 && !quiz.resultRecorded) {
        quiz.resultRecorded = true;
        recordLessonQuizResult(lesson.id, quiz.score, quiz.questions.length);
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

function renderExamBanner() {
  if (!els.examBanner || !els.btnOpenExam) return;
  const activeLessons = getActiveLessons();
  const activeLevel = getActiveLevelConfig();
  const checkedCount = getHomeworkCheckedCount();
  const totalLessons = activeLessons.length;
  const unlocked = checkedCount === totalLessons;

  els.examBanner.classList.toggle("is-unlocked", unlocked);
  els.btnOpenExam.disabled = !unlocked;

  if (unlocked) {
    els.examBannerTitle.textContent = `${activeLevel.shortLabel} 6단원 숙제 완료! 종합 시험에 도전하세요`;
    els.examBannerDesc.textContent =
      "1~6단원 핵심 표현과 단어가 골고루 나와요 (12문제 · 10문제 이상 통과 · 비밀번호 필요).";
    els.btnOpenExam.textContent = "종합 시험 보기";
  } else {
    els.examBannerTitle.textContent = `${activeLevel.shortLabel} 6단원 완료 종합 시험 (${checkedCount} / ${totalLessons} 단원 완료)`;
    els.examBannerDesc.textContent =
      "1단원부터 6단원까지 숙제 확인 체크를 모두 완료하면 종합 시험이 열립니다.";
    els.btnOpenExam.textContent = `${totalLessons - checkedCount}단원 남음`;
  }

  if (els.examScorePill) {
    const res = state.examResult;
    const attempts = getSortedExamHistoryList(activeLevel.id).length;
    if (res && res.lastScore !== null) {
      const total = res.totalQuestions > 0 ? res.totalQuestions : EXAM_TOTAL_QUESTIONS;
      const attemptPrefix = attempts > 0 ? `총 ${attempts}회 · ` : "";
      const bestText =
        res.bestScore !== null && res.bestScore > res.lastScore
          ? ` (최고 ${res.bestScore}점)`
          : "";
      els.examScorePill.hidden = false;
      els.examScorePill.textContent = `${attemptPrefix}최근 시험 ${res.lastScore} / ${total}${bestText}`;
    } else {
      els.examScorePill.hidden = true;
      els.examScorePill.textContent = "";
    }
  }
}

function buildComprehensiveExam() {
  const activeLevel = getActiveLevelConfig();
  const activeLessons = activeLevel.lessons;
  const allByType = {
    expression: activeLessons.flatMap((l) => l.items.filter((i) => i.type === "expression")),
    word: activeLessons.flatMap((l) => l.items.filter((i) => i.type === "word"))
  };

  const selectedTargets = [];
  activeLessons.forEach((lesson) => {
    const exps = shuffleArray(lesson.items.filter((i) => i.type === "expression"));
    const words = shuffleArray(lesson.items.filter((i) => i.type === "word"));
    if (exps[0]) {
      selectedTargets.push({ item: exps[0], lesson });
    }
    if (words[0]) {
      selectedTargets.push({ item: words[0], lesson });
    }
  });

  const shuffledTargets = shuffleArray(selectedTargets).slice(0, EXAM_TOTAL_QUESTIONS);
  const modes = ["en-to-ko", "listen-to-ko", "ko-to-en"];

  const questions = shuffledTargets.map(({ item, lesson }, idx) => {
    const mode = supportsTTS ? modes[idx % modes.length] : idx % 2 === 0 ? "en-to-ko" : "ko-to-en";
    const poolSameType = allByType[item.type] || [];
    const distractors = shuffleArray(
      poolSameType.filter((x) => x.id !== item.id && x.ko !== item.ko && x.en !== item.en)
    ).slice(0, 3);
    const optionItems = shuffleArray([item, ...distractors]);

    return {
      target: item,
      lessonNumber: lesson.number,
      lessonTitleKo: lesson.titleKo,
      mode,
      hintRevealed: false,
      options: optionItems.map((opt) => ({
        id: opt.id,
        label: mode === "ko-to-en" ? opt.en : opt.ko
      }))
    };
  });

  return {
    levelId: activeLevel.id,
    questions,
    index: 0,
    score: 0,
    selectedOptionId: null,
    wrongItems: [],
    finished: false,
    resultRecorded: false
  };
}

function openExamModal() {
  if (!els.examModalBackdrop) return;
  if (getHomeworkCheckedCount() < getActiveLessons().length) return;
  state.examUnlocked = false;
  state.examSession = null;
  els.examModalBackdrop.hidden = false;
  renderExamModal();
}

function closeExamModal() {
  if (!els.examModalBackdrop) return;
  els.examModalBackdrop.hidden = true;
  state.examUnlocked = false;
  state.examSession = null;
}

function renderExamModal(errorMessage = "") {
  if (!els.examModalBody) return;
  els.examModalBody.innerHTML = "";

  if (!state.examUnlocked) {
    const lockBox = document.createElement("div");
    lockBox.className = "exam-lock-box";

    const res = state.examResult;
    if (res && res.lastScore !== null) {
      const total = res.totalQuestions > 0 ? res.totalQuestions : EXAM_TOTAL_QUESTIONS;
      const prev = document.createElement("p");
      prev.className = "exam-prev-summary";
      prev.textContent = `이전 시험 기록: ${res.lastScore} / ${total}점 (최고 ${res.bestScore ?? res.lastScore}점${res.passed ? " · 통과" : ""})`;
      lockBox.append(prev);
    }

    const desc = document.createElement("p");
    desc.className = "exam-lock-desc";
    desc.textContent =
      "종합 시험은 부모님 또는 선생님이 확인 후 비밀번호를 입력해야 시작할 수 있어요.";

    const form = document.createElement("form");
    form.className = "sync-input-row";

    const input = document.createElement("input");
    input.type = "password";
    input.id = "input-exam-password";
    input.className = "exam-pass-input";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.placeholder = "비밀번호 입력";
    input.setAttribute("aria-label", "종합 시험 비밀번호");

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "sync-connect-btn";
    submitBtn.textContent = "시험 시작";

    form.append(input, submitBtn);
    lockBox.append(desc, form);

    const errorEl = document.createElement("p");
    errorEl.className = "sync-error-msg";
    errorEl.hidden = !errorMessage;
    errorEl.textContent = errorMessage;
    lockBox.append(errorEl);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (input.value.trim() === EXAM_PASSWORD) {
        state.examUnlocked = true;
        state.examSession = buildComprehensiveExam();
        renderExamModal();
      } else {
        renderExamModal("비밀번호가 맞지 않아요. 부모님께 여쭤보세요!");
      }
    });

    els.examModalBody.append(lockBox);
    setTimeout(() => input.focus(), 0);
    return;
  }

  const exam = state.examSession;
  if (!exam) return;

  if (exam.finished) {
    const result = document.createElement("div");
    result.className = "quiz-result";

    if (!exam.resultRecorded) {
      exam.resultRecorded = true;
      saveExamResult(exam.score, exam.questions.length, exam.wrongItems, exam.levelId);
    }

    const passed = exam.score >= EXAM_PASS_SCORE;
    if (passed) {
      const stampBadge = document.createElement("div");
      stampBadge.className = "quiz-stamp-earned";
      stampBadge.textContent = "6단원 종합 시험 통과! 참 잘했어요";
      result.append(stampBadge);
    }

    const title = document.createElement("h3");
    title.textContent = passed
      ? `축하해요, 찬하! ${exam.score} / ${exam.questions.length}점 — 종합 시험 통과!`
      : `이번 종합 시험 점수는 ${exam.score} / ${exam.questions.length}점이에요.`;

    const desc = document.createElement("p");
    desc.textContent = passed
      ? "1단원부터 6단원까지 핵심 표현과 단어를 모두 훌륭하게 마스터했어요!"
      : `조금만 더 연습해 봐요! ${EXAM_PASS_SCORE}문제 이상 맞히면 종합 시험을 통과해요.`;

    const savedNote = document.createElement("p");
    savedNote.className = "exam-result-saved-note";
    savedNote.textContent = "시험 기록 탭에 자동 저장되었어요! 부모님과 함께 결과를 확인할 수 있어요.";

    const actions = document.createElement("div");
    actions.className = "exam-result-actions";

    const historyBtn = document.createElement("button");
    historyBtn.type = "button";
    historyBtn.className = "exam-result-history-btn";
    historyBtn.textContent = "시험 기록 보기";
    historyBtn.addEventListener("click", () => {
      closeExamModal();
      switchMode("exam-history");
    });

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "quiz-restart-btn";
    retryBtn.textContent = "다시 시험 보기";
    retryBtn.addEventListener("click", () => {
      state.examSession = buildComprehensiveExam();
      renderExamModal();
    });

    actions.append(historyBtn, retryBtn);
    result.append(title, desc, savedNote, actions);
    els.examModalBody.append(result);
    return;
  }

  const q = exam.questions[exam.index];

  const header = document.createElement("div");
  header.className = "quiz-header";

  const prog = document.createElement("span");
  prog.className = "quiz-progress-text";
  prog.textContent = `종합 문제 ${exam.index + 1} / ${exam.questions.length}`;

  const scorePill = document.createElement("span");
  scorePill.className = "quiz-score-pill";
  scorePill.textContent = `현재 맞힌 개수: ${exam.score}`;

  header.append(prog, scorePill);

  const promptCard = document.createElement("div");
  promptCard.className = "quiz-prompt-card";

  const unitTag = document.createElement("p");
  unitTag.className = "exam-unit-tag";
  unitTag.textContent = `Lesson ${q.lessonNumber} · ${q.lessonTitleKo}`;
  promptCard.append(unitTag);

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
    listenBtn.dataset.speakId = "exam-prompt";
    listenBtn.innerHTML =
      '<svg class="speaker-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5zm4.5 2.5a6.5 6.5 0 0 1 0 9m2.8-11.8a10 10 0 0 1 0 14.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>발음 듣기</span>';
    listenBtn.addEventListener("click", () => {
      speakSingle(q.target.en, "exam-prompt");
    });

    const hintToggleBtn = document.createElement("button");
    hintToggleBtn.type = "button";
    hintToggleBtn.className = "quiz-hint-toggle-btn";
    hintToggleBtn.textContent = q.hintRevealed ? "영어 글자 힌트 숨기기" : "영어 글자 힌트 보기";
    hintToggleBtn.addEventListener("click", () => {
      q.hintRevealed = !q.hintRevealed;
      renderExamModal();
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
    speakPromptBtn.dataset.speakId = "exam-prompt";
    speakPromptBtn.textContent = q.mode === "en-to-ko" ? "영어 발음 듣기" : "정답 힌트 발음 듣기";
    speakPromptBtn.addEventListener("click", () => {
      speakSingle(q.target.en, "exam-prompt");
    });

    promptCard.append(kindLabel, promptText);
    if (q.mode === "en-to-ko" && q.target.phonetic) {
      const phonEl = document.createElement("p");
      phonEl.className = "quiz-phonetic";
      phonEl.textContent = q.target.phonetic;
      promptCard.append(phonEl);
    }
    promptCard.append(speakPromptBtn);
  }

  const optionsGrid = document.createElement("div");
  optionsGrid.className = "quiz-options";

  const answered = exam.selectedOptionId !== null;
  const isCorrect = exam.selectedOptionId === q.target.id;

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
      } else if (opt.id === exam.selectedOptionId) {
        btn.classList.add("is-wrong");
      }
    }

    btn.addEventListener("click", () => {
      if (exam.selectedOptionId !== null) return;
      exam.selectedOptionId = opt.id;
      if (opt.id === q.target.id) {
        exam.score += 1;
      } else {
        exam.wrongItems.push({
          lessonNumber: q.lessonNumber,
          en: q.target.en,
          ko: q.target.ko
        });
      }
      if (exam.index === exam.questions.length - 1 && !exam.resultRecorded) {
        exam.resultRecorded = true;
        saveExamResult(exam.score, exam.questions.length, exam.wrongItems, exam.levelId);
      }
      speakSingle(q.target.en, "exam-prompt");
      renderExamModal();
    });

    optionsGrid.append(btn);
  });

  els.examModalBody.append(header, promptCard, optionsGrid);

  if (answered) {
    const feedback = document.createElement("div");
    feedback.className = `quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}`;

    const msg = document.createElement("span");
    msg.textContent = isCorrect
      ? `정답이에요! (${q.target.en} = ${q.target.ko})`
      : `아쉬워요! 정답은 "${q.mode === "ko-to-en" ? q.target.en : q.target.ko}"(${q.target.en} = ${q.target.ko})예요.`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "quiz-next-btn";
    nextBtn.textContent =
      exam.index === exam.questions.length - 1 ? "시험 결과 보기" : "다음 문제";
    nextBtn.addEventListener("click", () => {
      if (exam.index === exam.questions.length - 1) {
        exam.finished = true;
      } else {
        exam.index += 1;
        exam.selectedOptionId = null;
      }
      renderExamModal();
    });

    feedback.append(msg, nextBtn);
    els.examModalBody.append(feedback);
  }
}

function renderExamHistoryTabBadge() {
  if (!els.examHistoryTabBadge) return;
  const totalCount = Object.keys(state.examHistory || {}).length;
  if (totalCount > 0) {
    els.examHistoryTabBadge.hidden = false;
    els.examHistoryTabBadge.textContent = String(totalCount);
  } else {
    els.examHistoryTabBadge.hidden = true;
    els.examHistoryTabBadge.textContent = "";
  }
}

function getAllTrackedLevelConfigs() {
  const knownIds = new Set(LEVELS.map((l) => l.id));
  const list = LEVELS.map((lvl) => ({
    ...lvl,
    isActiveInApp: true
  }));

  const archivedIds = new Set();
  Object.values(state.examHistory || {}).forEach((rec) => {
    if (rec?.levelId && !knownIds.has(rec.levelId) && !archivedIds.has(rec.levelId)) {
      archivedIds.add(rec.levelId);
      list.push({
        id: rec.levelId,
        grade: rec.grade || "이전 과정",
        shortLabel: rec.levelLabel || rec.levelId,
        label: rec.levelLabel || rec.levelId,
        badge: rec.grade || "이전 과정",
        lessons: [],
        isActiveInApp: false
      });
    }
  });

  return list;
}

function renderExamHistoryPanel() {
  if (!els.examHistoryBox) return;
  els.examHistoryBox.innerHTML = "";

  const allRecords = getSortedExamHistoryList("all");
  const attemptMap = getExamAttemptIndexMap();
  const totalAttempts = allRecords.length;
  const passedCount = allRecords.filter((r) => r.passed).length;
  const parentCheckedCount = allRecords.filter((r) => r.parentChecked).length;

  // 1. Hero + overall KPI chips
  const hero = document.createElement("div");
  hero.className = "exam-history-hero";

  const heroInfo = document.createElement("div");
  heroInfo.className = "exam-history-hero-info";

  const heroTitle = document.createElement("h3");
  heroTitle.className = "exam-history-hero-title";
  heroTitle.textContent = "학년·레벨별 종합 시험 기록장";

  const heroDesc = document.createElement("p");
  heroDesc.className = "exam-history-hero-desc";
  heroDesc.textContent =
    "비밀번호 없이 아이와 부모님 모두 언제든 시험 결과를 확인하고, 틀린 문제를 복습하며 부모님 확인 체크를 남길 수 있어요.";

  heroInfo.append(heroTitle, heroDesc);

  const statsRow = document.createElement("div");
  statsRow.className = "exam-history-stats";

  const statDefs = [
    { label: "총 응시", value: `${totalAttempts}회`, extraClass: "" },
    { label: "통과", value: `${passedCount}회`, extraClass: "is-pass" },
    { label: "부모님 확인", value: `${parentCheckedCount}회`, extraClass: "is-parent" }
  ];
  statDefs.forEach(({ label, value, extraClass }) => {
    const chip = document.createElement("div");
    chip.className = `exam-stat-chip${extraClass ? ` ${extraClass}` : ""}`;
    const lbl = document.createElement("span");
    lbl.className = "exam-stat-label";
    lbl.textContent = label;
    const val = document.createElement("strong");
    val.className = "exam-stat-value";
    val.textContent = value;
    chip.append(lbl, val);
    statsRow.append(chip);
  });

  hero.append(heroInfo, statsRow);
  els.examHistoryBox.append(hero);

  // 2. Per-level / grade overview cards
  const trackedLevels = getAllTrackedLevelConfigs();
  const overviewWrap = document.createElement("div");

  const overviewHeading = document.createElement("h4");
  overviewHeading.className = "exam-section-heading";
  overviewHeading.textContent = "과정별 학습·시험 현황";
  overviewWrap.append(overviewHeading);

  const overviewGrid = document.createElement("div");
  overviewGrid.className = "exam-level-overview-grid";

  trackedLevels.forEach((lvl) => {
    const lvlRecords = allRecords.filter((r) => r.levelId === lvl.id);
    const summary = state.examResultByLevel[lvl.id] || createEmptyExamResult();
    const hasSummary = summary.lastScore !== null;
    const hasPassed = lvlRecords.some((r) => r.passed) || Boolean(summary.passed);
    const attemptCount = lvlRecords.length;

    const card = document.createElement("div");
    card.className = "exam-level-card";
    if (lvl.id === state.activeLevel) {
      card.classList.add("is-current-level");
    }

    const topRow = document.createElement("div");
    topRow.className = "exam-level-card-top";

    const gradeTag = document.createElement("span");
    gradeTag.className = "exam-grade-tag";
    gradeTag.textContent = lvl.grade || lvl.badge || "과정";

    const passBadge = document.createElement("span");
    passBadge.className = "exam-level-pass-badge";
    if (hasPassed) {
      passBadge.classList.add("is-passed");
      passBadge.textContent = "종합 시험 통과 ✓";
    } else if (attemptCount > 0 || hasSummary) {
      passBadge.classList.add("is-attempted");
      passBadge.textContent = attemptCount > 0 ? `응시 ${attemptCount}회` : "응시 기록 있음";
    } else {
      passBadge.textContent = "미응시";
    }

    topRow.append(gradeTag, passBadge);

    const cardTitle = document.createElement("h5");
    cardTitle.className = "exam-level-card-title";
    cardTitle.textContent = lvl.label;

    const progressLine = document.createElement("p");
    progressLine.className = "exam-level-progress";
    let hwDone = 0;
    const hwTotal = lvl.lessons.length;
    if (lvl.isActiveInApp && hwTotal > 0) {
      const hwMap = state.homeworkByLevel[lvl.id] || {};
      hwDone = lvl.lessons.filter((l) => Boolean(hwMap[l.id]?.checked)).length;
      progressLine.textContent = `숙제 완료: ${hwDone} / ${hwTotal} 단원`;
    } else {
      progressLine.textContent = "보관된 과정 기록";
    }

    const summaryLine = document.createElement("p");
    summaryLine.className = "exam-level-summary-line";
    if (attemptCount > 0) {
      const best = Math.max(...lvlRecords.map((r) => r.score));
      const latest = lvlRecords[0];
      summaryLine.textContent = `응시 ${attemptCount}회 · 최고 ${best} / ${latest.totalQuestions}점 · 최근 ${latest.score}점`;
    } else if (hasSummary) {
      const totalQ = summary.totalQuestions > 0 ? summary.totalQuestions : EXAM_TOTAL_QUESTIONS;
      summaryLine.textContent = `최고 ${summary.bestScore ?? summary.lastScore} / ${totalQ}점 · 최근 ${summary.lastScore}점`;
    } else {
      summaryLine.textContent = "아직 시험 기록이 없어요";
    }

    card.append(topRow, cardTitle, progressLine, summaryLine);

    if (lvl.isActiveInApp) {
      const ctaBtn = document.createElement("button");
      ctaBtn.type = "button";
      ctaBtn.className = "exam-level-cta-btn";
      const allHwDone = hwTotal > 0 && hwDone === hwTotal;
      ctaBtn.textContent = allHwDone ? "종합 시험 응시" : "이 과정 학습하기";
      ctaBtn.addEventListener("click", () => {
        if (state.activeLevel !== lvl.id) {
          setActiveLevel(lvl.id);
        }
        if (allHwDone) {
          openExamModal();
        } else {
          switchMode("quiz");
        }
      });
      card.append(ctaBtn);
    }

    overviewGrid.append(card);
  });

  overviewWrap.append(overviewGrid);
  els.examHistoryBox.append(overviewWrap);

  // 3. Level/Grade Filter bar
  const filterValid =
    state.examHistoryFilter === "all" ||
    trackedLevels.some((lvl) => lvl.id === state.examHistoryFilter);
  if (!filterValid) {
    state.examHistoryFilter = "all";
  }

  const filterBar = document.createElement("div");
  filterBar.className = "exam-history-filter-bar";
  filterBar.setAttribute("role", "group");
  filterBar.setAttribute("aria-label", "시험 기록 과정 필터");

  const filterOptions = [
    { id: "all", label: `전체 (${allRecords.length})` },
    ...trackedLevels.map((lvl) => {
      const count = allRecords.filter((r) => r.levelId === lvl.id).length;
      return { id: lvl.id, label: `${getLevelLabelWithGrade(lvl)} (${count})` };
    })
  ];

  filterOptions.forEach((opt) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "exam-filter-pill";
    if (state.examHistoryFilter === opt.id) {
      pill.classList.add("is-active");
    }
    pill.textContent = opt.label;
    pill.addEventListener("click", () => {
      state.examHistoryFilter = opt.id;
      renderExamHistoryPanel();
    });
    filterBar.append(pill);
  });

  els.examHistoryBox.append(filterBar);

  // 4. Chronological records timeline
  const filteredRecords = getSortedExamHistoryList(state.examHistoryFilter);
  const legacyLevels = trackedLevels.filter((lvl) => {
    if (state.examHistoryFilter !== "all" && lvl.id !== state.examHistoryFilter) return false;
    const hasRecords = allRecords.some((r) => r.levelId === lvl.id);
    const summary = state.examResultByLevel[lvl.id];
    return !hasRecords && summary && summary.lastScore !== null;
  });

  if (filteredRecords.length === 0 && legacyLevels.length === 0) {
    const emptyBox = document.createElement("div");
    emptyBox.className = "exam-history-empty";

    const emptyMsg = document.createElement("p");
    emptyMsg.textContent =
      state.examHistoryFilter === "all"
        ? "아직 저장된 종합 시험 기록이 없어요."
        : "선택한 과정에 저장된 종합 시험 기록이 아직 없어요.";

    const emptySub = document.createElement("p");
    emptySub.className = "exam-history-empty-sub";
    emptySub.textContent =
      "각 과정의 6단원 숙제 확인 체크(✓)를 모두 마치고 종합 시험을 보면 이 곳에 회차별로 차곡차곡 저장됩니다.";

    emptyBox.append(emptyMsg, emptySub);
    els.examHistoryBox.append(emptyBox);
    return;
  }

  const listWrap = document.createElement("div");
  listWrap.className = "exam-history-list";

  filteredRecords.forEach((rec) => {
    const card = document.createElement("article");
    card.className = `exam-record-card ${rec.passed ? "is-passed" : "is-retry"}`;

    const header = document.createElement("div");
    header.className = "exam-record-header";

    const badges = document.createElement("div");
    badges.className = "exam-record-badges";

    const attemptBadge = document.createElement("span");
    attemptBadge.className = "exam-attempt-badge";
    attemptBadge.textContent = `${attemptMap.get(rec.id) || 1}회차`;

    const gradeBadge = document.createElement("span");
    gradeBadge.className = "exam-record-grade-badge";
    gradeBadge.textContent = `${rec.grade} · ${rec.levelLabel}`;

    badges.append(attemptBadge, gradeBadge);

    const dateEl = document.createElement("span");
    dateEl.className = "exam-record-date";
    dateEl.textContent = rec.takenAt || "기록 시간 미상";

    header.append(badges, dateEl);

    const mainRow = document.createElement("div");
    mainRow.className = "exam-record-main";

    const scoreGroup = document.createElement("div");
    scoreGroup.className = "exam-record-score-group";

    const scoreEl = document.createElement("strong");
    scoreEl.className = "exam-record-score";
    scoreEl.textContent = `${rec.score} / ${rec.totalQuestions}점`;

    const pct = Math.round((rec.score / Math.max(1, rec.totalQuestions)) * 100);
    const pctEl = document.createElement("span");
    pctEl.className = "exam-record-pct";
    pctEl.textContent = `(${pct}%)`;

    const statusBadge = document.createElement("span");
    statusBadge.className = `exam-record-status ${rec.passed ? "is-passed" : "is-retry"}`;
    statusBadge.textContent = rec.passed ? "통과 ✓" : `재도전 필요 (기준 ${rec.passScore}점)`;

    scoreGroup.append(scoreEl, pctEl, statusBadge);

    const checkWrap = document.createElement("div");
    checkWrap.className = "exam-parent-check-wrap";

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "exam-parent-check-btn";
    if (rec.parentChecked) {
      checkBtn.classList.add("is-checked");
    }
    checkBtn.setAttribute("role", "checkbox");
    checkBtn.setAttribute("aria-checked", String(rec.parentChecked));
    checkBtn.innerHTML =
      '<span class="hw-checkbox-box" aria-hidden="true"><svg class="hw-check-icon" viewBox="0 0 16 16"><path d="M3.2 8.4L6.4 11.6L12.8 4.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

    const checkText = document.createElement("span");
    checkText.textContent = rec.parentChecked ? "부모님 확인 완료" : "부모님 확인 체크";
    checkBtn.append(checkText);

    checkBtn.addEventListener("click", () => {
      toggleExamRecordParentCheck(rec.id);
    });

    const checkMeta = document.createElement("span");
    checkMeta.className = "exam-parent-check-meta";
    checkMeta.textContent =
      rec.parentChecked && rec.parentCheckedAt
        ? `확인: ${rec.parentCheckedAt}`
        : "부모님 확인 후 눌러 체크하세요";

    checkWrap.append(checkBtn, checkMeta);
    mainRow.append(scoreGroup, checkWrap);

    card.append(header, mainRow);

    if (rec.wrongItems && rec.wrongItems.length > 0) {
      const details = document.createElement("details");
      details.className = "exam-wrong-details";

      const summaryEl = document.createElement("summary");
      summaryEl.textContent = `틀린 문제 (${rec.wrongItems.length}개 · 눌러서 복습)`;
      details.append(summaryEl);

      const wrongList = document.createElement("ul");
      wrongList.className = "exam-wrong-list";

      rec.wrongItems.forEach((w, idx) => {
        const li = document.createElement("li");
        li.className = "exam-wrong-item";

        const textWrap = document.createElement("div");
        textWrap.className = "exam-wrong-text";

        if (w.lessonNumber > 0) {
          const lessonPill = document.createElement("span");
          lessonPill.className = "exam-wrong-lesson";
          lessonPill.textContent = `Lesson ${w.lessonNumber}`;
          textWrap.append(lessonPill);
        }

        const enSpan = document.createElement("span");
        enSpan.className = "exam-wrong-en";
        enSpan.textContent = w.en;

        const koSpan = document.createElement("span");
        koSpan.className = "exam-wrong-ko";
        koSpan.textContent = w.ko;

        textWrap.append(enSpan, koSpan);

        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "exam-wrong-speak-btn";
        speakBtn.dataset.speakId = `hist-${rec.id}-${idx}`;
        speakBtn.textContent = "🔊 발음";
        speakBtn.addEventListener("click", () => {
          speakSingle(w.en, `hist-${rec.id}-${idx}`);
        });

        li.append(textWrap, speakBtn);
        wrongList.append(li);
      });

      details.append(wrongList);
      card.append(details);
    } else if (rec.score >= rec.totalQuestions) {
      const perfect = document.createElement("p");
      perfect.className = "exam-record-perfect";
      perfect.textContent = "모든 문제를 맞혔어요! (100점)";
      card.append(perfect);
    }

    listWrap.append(card);
  });

  // Legacy pre-history summary fallback cards (if user tested before history was introduced)
  legacyLevels.forEach((lvl) => {
    const res = state.examResultByLevel[lvl.id];
    const total = res.totalQuestions > 0 ? res.totalQuestions : EXAM_TOTAL_QUESTIONS;
    const card = document.createElement("article");
    card.className = `exam-record-card ${res.passed ? "is-passed" : "is-retry"}`;

    const header = document.createElement("div");
    header.className = "exam-record-header";

    const badges = document.createElement("div");
    badges.className = "exam-record-badges";

    const legacyBadge = document.createElement("span");
    legacyBadge.className = "exam-attempt-badge";
    legacyBadge.textContent = "이전 요약 기록";

    const gradeBadge = document.createElement("span");
    gradeBadge.className = "exam-record-grade-badge";
    gradeBadge.textContent = getLevelLabelWithGrade(lvl);

    badges.append(legacyBadge, gradeBadge);

    const dateEl = document.createElement("span");
    dateEl.className = "exam-record-date";
    dateEl.textContent = res.updatedAt || "이전 응시";

    header.append(badges, dateEl);

    const mainRow = document.createElement("div");
    mainRow.className = "exam-record-main";

    const scoreGroup = document.createElement("div");
    scoreGroup.className = "exam-record-score-group";

    const scoreEl = document.createElement("strong");
    scoreEl.className = "exam-record-score";
    scoreEl.textContent = `최근 ${res.lastScore} / ${total}점 (최고 ${res.bestScore ?? res.lastScore}점)`;

    const statusBadge = document.createElement("span");
    statusBadge.className = `exam-record-status ${res.passed ? "is-passed" : "is-retry"}`;
    statusBadge.textContent = res.passed ? "통과 ✓" : "재도전 필요";

    scoreGroup.append(scoreEl, statusBadge);
    mainRow.append(scoreGroup);
    card.append(header, mainRow);
    listWrap.append(card);
  });

  els.examHistoryBox.append(listWrap);
}

function clearImageryTimer() {
  if (state.imagery.timerId !== null) {
    window.clearInterval(state.imagery.timerId);
    state.imagery.timerId = null;
  }
  state.imagery.countdown = 0;
}

function startImageryCountdown(item) {
  clearImageryTimer();
  state.imagery.revealed = false;
  state.imagery.countdown = 3;
  renderImageryPanel();

  state.imagery.timerId = window.setInterval(() => {
    state.imagery.countdown -= 1;
    if (state.imagery.countdown <= 0) {
      clearImageryTimer();
      state.imagery.revealed = true;
      renderImageryPanel();
      if (item) {
        speakSingle(item.en, "imagery-prompt");
      }
      return;
    }
    renderImageryPanel();
  }, 1000);
}

function buildImageryMatchOptions(item) {
  const pool = getActiveLessons()
    .flatMap((l) => l.items)
    .filter((x) => x.type === item.type && x.id !== item.id && x.en !== item.en);
  const distractors = shuffleArray(pool).slice(0, 3);
  return shuffleArray([item, ...distractors]).map((opt) => ({
    id: opt.id,
    en: opt.en,
    ko: opt.ko
  }));
}

function renderImageryPanel() {
  if (!els.imageryBox) return;
  const lesson = getActiveLesson();
  const items = lesson.items;
  if (!items.length) return;

  if (state.imagery.index >= items.length) {
    state.imagery.index = 0;
  }
  const item = items[state.imagery.index];

  if (els.btnImageryRecall && els.btnImageryMatch) {
    els.btnImageryRecall.classList.toggle("is-active", state.imagery.submode === "recall");
    els.btnImageryMatch.classList.toggle("is-active", state.imagery.submode === "match");
  }
  if (els.imageryCounter) {
    els.imageryCounter.textContent = `${state.imagery.index + 1} / ${items.length}`;
  }

  els.imageryBox.innerHTML = "";

  const stage = document.createElement("div");
  stage.className = "imagery-stage";

  const sceneWrap = document.createElement("div");
  sceneWrap.innerHTML = renderSceneMarkup(item, lesson);
  stage.append(sceneWrap.firstElementChild);

  const cueBox = document.createElement("p");
  cueBox.className = "imagery-cue-box";
  cueBox.textContent = getImageCue(item, lesson);
  stage.append(cueBox);

  if (state.imagery.submode === "recall") {
    if (state.imagery.countdown > 0) {
      const timerPill = document.createElement("div");
      timerPill.className = "imagery-timer-pill";
      timerPill.textContent = `머릿속으로 장면을 그려 보세요... ${state.imagery.countdown}초`;
      stage.append(timerPill);
    }

    if (state.imagery.revealed) {
      const revealCard = document.createElement("div");
      revealCard.className = "imagery-reveal-card";

      const enEl = document.createElement("p");
      enEl.className = "imagery-reveal-en";
      enEl.textContent = item.en;

      const koEl = document.createElement("p");
      koEl.className = "imagery-reveal-ko";
      koEl.textContent = item.ko;

      const exEl = document.createElement("p");
      exEl.className = "imagery-reveal-ex";
      exEl.textContent = `${item.exampleEn} — ${item.exampleKo}`;

      revealCard.append(enEl);
      if (item.phonetic) {
        const phonEl = document.createElement("p");
        phonEl.className = "imagery-reveal-phonetic";
        phonEl.textContent = item.phonetic;
        revealCard.append(phonEl);
      }
      revealCard.append(koEl, exEl);
      stage.append(revealCard);
    }

    const actions = document.createElement("div");
    actions.className = "imagery-actions";

    const listenBtn = document.createElement("button");
    listenBtn.type = "button";
    listenBtn.className = "imagery-secondary-btn";
    listenBtn.dataset.speakId = "imagery-prompt";
    listenBtn.textContent = "발음 먼저 듣기";
    listenBtn.addEventListener("click", () => speakSingle(item.en, "imagery-prompt"));

    if (!state.imagery.revealed) {
      const timerBtn = document.createElement("button");
      timerBtn.type = "button";
      timerBtn.className = "imagery-primary-btn";
      timerBtn.disabled = state.imagery.countdown > 0;
      timerBtn.textContent =
        state.imagery.countdown > 0 ? `${state.imagery.countdown}초 집중 중...` : "3초 이미지 훈련 시작";
      timerBtn.addEventListener("click", () => startImageryCountdown(item));

      const revealBtn = document.createElement("button");
      revealBtn.type = "button";
      revealBtn.className = "imagery-secondary-btn";
      revealBtn.textContent = "정답 바로 보기";
      revealBtn.addEventListener("click", () => {
        clearImageryTimer();
        state.imagery.revealed = true;
        renderImageryPanel();
        speakSingle(item.en, "imagery-prompt");
      });

      actions.append(timerBtn, listenBtn, revealBtn);
    } else {
      const goodBtn = document.createElement("button");
      goodBtn.type = "button";
      goodBtn.className = "imagery-primary-btn";
      goodBtn.textContent = "잘 떠올렸어요 · 다음";
      goodBtn.addEventListener("click", () => {
        syncCardStatusChange(item.id, "mastered");
        clearImageryTimer();
        state.imagery.index = (state.imagery.index + 1) % items.length;
        state.imagery.revealed = false;
        renderHeaderAndNav();
        renderUnitBanner();
        renderImageryPanel();
      });

      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "imagery-secondary-btn";
      retryBtn.textContent = "다시 볼래요 · 다음";
      retryBtn.addEventListener("click", () => {
        syncCardStatusChange(item.id, "review");
        clearImageryTimer();
        state.imagery.index = (state.imagery.index + 1) % items.length;
        state.imagery.revealed = false;
        renderHeaderAndNav();
        renderUnitBanner();
        renderImageryPanel();
      });

      actions.append(goodBtn, listenBtn, retryBtn);
    }

    stage.append(actions);
    els.imageryBox.append(stage);
    return;
  }

  // "match" submode: 그림 보고 영어 맞히기
  if (!state.imagery.matchOptions.length) {
    state.imagery.matchOptions = buildImageryMatchOptions(item);
  }

  const promptTitle = document.createElement("p");
  promptTitle.className = "quiz-kind-label";
  promptTitle.textContent = "위 그림과 장면에 가장 어울리는 영어 표현·단어를 고르세요";
  stage.append(promptTitle);

  const listenHintBtn = document.createElement("button");
  listenHintBtn.type = "button";
  listenHintBtn.className = "mini-speak-btn";
  listenHintBtn.dataset.speakId = "imagery-prompt";
  listenHintBtn.textContent = "발음 힌트 듣기";
  listenHintBtn.addEventListener("click", () => speakSingle(item.en, "imagery-prompt"));
  stage.append(listenHintBtn);

  els.imageryBox.append(stage);

  const optionsGrid = document.createElement("div");
  optionsGrid.className = "quiz-options";
  const answered = state.imagery.matchSelectedId !== null;
  const isCorrect = state.imagery.matchSelectedId === item.id;

  state.imagery.matchOptions.forEach((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiz-option-btn is-english";
    btn.textContent = opt.en;
    btn.disabled = answered;

    if (answered) {
      if (opt.id === item.id) {
        btn.classList.add("is-correct");
      } else if (opt.id === state.imagery.matchSelectedId) {
        btn.classList.add("is-wrong");
      }
    }

    btn.addEventListener("click", () => {
      if (state.imagery.matchSelectedId !== null) return;
      state.imagery.matchSelectedId = opt.id;
      syncCardStatusChange(item.id, opt.id === item.id ? "mastered" : "review");
      speakSingle(item.en, "imagery-prompt");
      renderHeaderAndNav();
      renderUnitBanner();
      renderImageryPanel();
    });

    optionsGrid.append(btn);
  });

  els.imageryBox.append(optionsGrid);

  if (answered) {
    const feedback = document.createElement("div");
    feedback.className = `quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}`;

    const msg = document.createElement("span");
    msg.textContent = isCorrect
      ? `정확해요! (${item.en} = ${item.ko})`
      : `정답은 "${item.en}" (${item.ko})예요! 그림과 함께 한 번 더 읽어 보세요.`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "quiz-next-btn";
    nextBtn.textContent = "다음 그림";
    nextBtn.addEventListener("click", () => {
      state.imagery.index = (state.imagery.index + 1) % items.length;
      state.imagery.matchSelectedId = null;
      state.imagery.matchOptions = [];
      renderImageryPanel();
    });

    feedback.append(msg, nextBtn);
    els.imageryBox.append(feedback);
  }
}

function tokenizeSentenceForBlocks(rawEn) {
  const trimmed = String(rawEn || "").trim();
  const punctMatch = trimmed.match(/([.!?])$/);
  const endingPunct = punctMatch ? punctMatch[1] : ".";
  const body = punctMatch ? trimmed.slice(0, -1).trim() : trimmed;
  const targetWords = body.split(/\s+/).filter(Boolean);
  return { targetWords, endingPunct };
}

function createShuffledWordBlocks(targetWords) {
  const ordered = targetWords.map((text, idx) => ({ id: idx, text }));
  if (ordered.length <= 1) return ordered;
  if (ordered.length === 2) {
    return [ordered[1], ordered[0]];
  }
  let shuffled = shuffleArray(ordered);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const sameOrder = shuffled.every((b, idx) => b.text === targetWords[idx]);
    if (!sameOrder) break;
    shuffled = shuffleArray(ordered);
  }
  return shuffled;
}

function buildSentenceSessionForLesson(lesson) {
  const exprPuzzles = lesson.items
    .filter((item) => item.type === "expression")
    .map((item) => {
      const { targetWords, endingPunct } = tokenizeSentenceForBlocks(item.en);
      return {
        sourceId: item.id,
        badge: "핵심 표현",
        emoji: item.emoji,
        en: item.en,
        ko: item.ko,
        tip: item.tip,
        targetWords,
        endingPunct,
        bankBlocks: createShuffledWordBlocks(targetWords),
        placedIds: [],
        status: "idle", // "idle" | "wrong" | "solved"
        hadMistake: false
      };
    });

  const shortWordExamples = lesson.items
    .filter(
      (item) =>
        item.type === "word" &&
        item.exampleEn &&
        !/[.!?].+[.!?]/.test(item.exampleEn) &&
        item.exampleEn.trim().split(/\s+/).length >= 3 &&
        item.exampleEn.trim().split(/\s+/).length <= 7
    )
    .slice(0, 2)
    .map((item) => {
      const { targetWords, endingPunct } = tokenizeSentenceForBlocks(item.exampleEn);
      return {
        sourceId: item.id,
        badge: "단원 예문",
        emoji: item.emoji,
        en: item.exampleEn,
        ko: item.exampleKo,
        tip: `"${item.en}"(${item.ko}) 단어가 들어간 문장이에요. 영어 어순을 소리 내어 읽어 보세요!`,
        targetWords,
        endingPunct,
        bankBlocks: createShuffledWordBlocks(targetWords),
        placedIds: [],
        status: "idle",
        hadMistake: false
      };
    });

  return {
    lessonId: lesson.id,
    puzzles: [...exprPuzzles, ...shortWordExamples],
    index: 0,
    solvedCount: 0,
    firstTryCount: 0,
    finished: false
  };
}

function renderSentencesPanel() {
  if (!els.sentencesBox) return;
  const lesson = getActiveLesson();
  if (!state.sentences || state.sentences.lessonId !== lesson.id) {
    state.sentences = buildSentenceSessionForLesson(lesson);
  }

  const session = state.sentences;
  els.sentencesBox.innerHTML = "";

  if (!session.puzzles.length) return;

  if (session.finished) {
    const result = document.createElement("div");
    result.className = "quiz-result";

    const badge = document.createElement("div");
    badge.className = "quiz-stamp-earned";
    badge.textContent = "문장 블록 놀이 완료! 어순 감각 쑥쑥";
    result.append(badge);

    const title = document.createElement("h3");
    title.textContent = `Lesson ${lesson.number} 문장 ${session.puzzles.length}개를 모두 완성했어요!`;

    const desc = document.createElement("p");
    desc.textContent = `한 번에 맞힌 문장: ${session.firstTryCount} / ${session.puzzles.length} · 문장 순서를 입으로 소리 내어 읽으면 자연스럽게 문법 감각이 쌓여요.`;

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "quiz-restart-btn";
    retryBtn.textContent = "다시 섞어서 연습하기";
    retryBtn.addEventListener("click", () => {
      state.sentences = buildSentenceSessionForLesson(lesson);
      renderSentencesPanel();
    });

    result.append(title, desc, retryBtn);
    els.sentencesBox.append(result);
    return;
  }

  const puzzle = session.puzzles[session.index];
  const blockById = new Map(puzzle.bankBlocks.map((b) => [b.id, b]));
  const isSolved = puzzle.status === "solved";

  const header = document.createElement("div");
  header.className = "quiz-header";

  const prog = document.createElement("span");
  prog.className = "quiz-progress-text";
  prog.textContent = `문장 ${session.index + 1} / ${session.puzzles.length}`;

  const scorePill = document.createElement("span");
  scorePill.className = "quiz-score-pill";
  scorePill.textContent = `완성한 문장: ${session.solvedCount} / ${session.puzzles.length}`;

  header.append(prog, scorePill);

  const promptCard = document.createElement("div");
  promptCard.className = "sentence-prompt-card";

  const badgeRow = document.createElement("div");
  badgeRow.className = "sentence-badge-row";

  const sourcePill = document.createElement("span");
  sourcePill.className = "sentence-source-pill";
  sourcePill.textContent = puzzle.badge;

  const emojiEl = document.createElement("span");
  emojiEl.className = "sentence-prompt-emoji";
  emojiEl.setAttribute("aria-hidden", "true");
  emojiEl.textContent = puzzle.emoji;

  badgeRow.append(emojiEl, sourcePill);

  const koEl = document.createElement("p");
  koEl.className = "sentence-prompt-ko";
  koEl.textContent = puzzle.ko;

  const promptActions = document.createElement("div");
  promptActions.className = "sentence-prompt-actions";

  const listenBtn = document.createElement("button");
  listenBtn.type = "button";
  listenBtn.className = "mini-speak-btn";
  listenBtn.dataset.speakId = "sentence-prompt";
  listenBtn.textContent = "발음 힌트 듣기";
  listenBtn.addEventListener("click", () => {
    speakSingle(puzzle.en, "sentence-prompt");
  });

  promptActions.append(listenBtn);
  promptCard.append(badgeRow, koEl, promptActions);

  // Answer tray
  const tray = document.createElement("div");
  tray.className = "sentence-answer-tray";
  tray.setAttribute("aria-label", "내가 만든 문장");
  if (puzzle.placedIds.length > 0) tray.classList.add("has-words");
  if (puzzle.status === "solved") tray.classList.add("is-correct");
  if (puzzle.status === "wrong") tray.classList.add("is-wrong");

  if (puzzle.placedIds.length === 0) {
    const placeholder = document.createElement("p");
    placeholder.className = "sentence-tray-placeholder";
    placeholder.textContent = "아래 단어 블록을 순서대로 눌러 문장을 완성해 보세요";
    tray.append(placeholder);
  } else {
    puzzle.placedIds.forEach((id, pos) => {
      const blk = blockById.get(id);
      if (!blk) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "word-block-btn is-placed";
      btn.textContent = blk.text;
      btn.disabled = isSolved;
      btn.addEventListener("click", () => {
        if (isSolved) return;
        puzzle.placedIds.splice(pos, 1);
        puzzle.status = "idle";
        renderSentencesPanel();
      });
      tray.append(btn);
    });
  }

  const punctEl = document.createElement("span");
  punctEl.className = "sentence-ending-punct";
  punctEl.setAttribute("aria-hidden", "true");
  punctEl.textContent = puzzle.endingPunct;
  tray.append(punctEl);

  // Word bank
  const bank = document.createElement("div");
  bank.className = "sentence-word-bank";
  bank.setAttribute("aria-label", "단어 블록 보기");

  const usedSet = new Set(puzzle.placedIds);
  puzzle.bankBlocks.forEach((blk) => {
    const isUsed = usedSet.has(blk.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "word-block-btn";
    if (isUsed) btn.classList.add("is-used");
    btn.textContent = blk.text;
    btn.disabled = isUsed || isSolved;
    btn.addEventListener("click", () => {
      if (isUsed || isSolved) return;
      puzzle.placedIds.push(blk.id);
      if (puzzle.status === "wrong") {
        puzzle.status = "idle";
      }
      renderSentencesPanel();
    });
    bank.append(btn);
  });

  // Action row
  const actionRow = document.createElement("div");
  actionRow.className = "sentence-action-row";

  const leftBtns = document.createElement("div");
  leftBtns.className = "sentence-action-left";

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "imagery-secondary-btn";
  clearBtn.textContent = "지우기";
  clearBtn.disabled = isSolved || puzzle.placedIds.length === 0;
  clearBtn.addEventListener("click", () => {
    puzzle.placedIds = [];
    puzzle.status = "idle";
    renderSentencesPanel();
  });

  const hintBtn = document.createElement("button");
  hintBtn.type = "button";
  hintBtn.className = "imagery-secondary-btn";
  hintBtn.textContent = "한 칸 힌트";
  hintBtn.disabled = isSolved;
  hintBtn.addEventListener("click", () => {
    // Keep only the longest correct prefix
    let validLen = 0;
    while (
      validLen < puzzle.placedIds.length &&
      blockById.get(puzzle.placedIds[validLen])?.text === puzzle.targetWords[validLen]
    ) {
      validLen += 1;
    }
    const nextPrefix = puzzle.placedIds.slice(0, validLen);
    if (validLen < puzzle.targetWords.length) {
      const nextWord = puzzle.targetWords[validLen];
      const prefixSet = new Set(nextPrefix);
      const nextBlk = puzzle.bankBlocks.find(
        (b) => b.text === nextWord && !prefixSet.has(b.id)
      );
      if (nextBlk) {
        nextPrefix.push(nextBlk.id);
      }
    }
    puzzle.placedIds = nextPrefix;
    puzzle.status = "idle";
    puzzle.hadMistake = true;
    renderSentencesPanel();
  });

  leftBtns.append(clearBtn, hintBtn);

  const rightBtns = document.createElement("div");
  rightBtns.className = "sentence-action-right";

  if (!isSolved) {
    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "imagery-primary-btn";
    checkBtn.textContent = "정답 확인";
    checkBtn.disabled = puzzle.placedIds.length !== puzzle.targetWords.length;
    checkBtn.addEventListener("click", () => {
      const assembled = puzzle.placedIds
        .map((id) => blockById.get(id)?.text || "")
        .join(" ");
      if (assembled === puzzle.targetWords.join(" ")) {
        puzzle.status = "solved";
        session.solvedCount += 1;
        if (!puzzle.hadMistake) {
          session.firstTryCount += 1;
        }
        speakSingle(puzzle.en, "sentence-prompt");
      } else {
        puzzle.status = "wrong";
        puzzle.hadMistake = true;
      }
      renderSentencesPanel();
    });
    rightBtns.append(checkBtn);
  }

  actionRow.append(leftBtns, rightBtns);
  els.sentencesBox.append(header, promptCard, tray, bank, actionRow);

  if (puzzle.status === "wrong") {
    const feedback = document.createElement("div");
    feedback.className = "quiz-feedback is-wrong";

    const msg = document.createElement("span");
    msg.textContent = "조금 달라요! 놓인 블록을 눌러 빼거나 '한 칸 힌트'를 눌러 다시 맞춰 보세요.";

    const revealBtn = document.createElement("button");
    revealBtn.type = "button";
    revealBtn.className = "quiz-next-btn";
    revealBtn.textContent = "정답 순서 채우기";
    revealBtn.addEventListener("click", () => {
      const used = new Set();
      puzzle.placedIds = puzzle.targetWords
        .map((word) => {
          const blk = puzzle.bankBlocks.find((b) => b.text === word && !used.has(b.id));
          if (blk) used.add(blk.id);
          return blk ? blk.id : null;
        })
        .filter((id) => id !== null);
      puzzle.status = "solved";
      session.solvedCount += 1;
      speakSingle(puzzle.en, "sentence-prompt");
      renderSentencesPanel();
    });

    feedback.append(msg, revealBtn);
    els.sentencesBox.append(feedback);
  } else if (puzzle.status === "solved") {
    const feedback = document.createElement("div");
    feedback.className = "quiz-feedback is-correct";

    const msg = document.createElement("span");
    msg.textContent = `완벽해요! "${puzzle.en}" (${puzzle.ko})`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "quiz-next-btn";
    nextBtn.textContent =
      session.index < session.puzzles.length - 1 ? "다음 문장" : "결과 보기";
    nextBtn.addEventListener("click", () => {
      if (session.index < session.puzzles.length - 1) {
        session.index += 1;
      } else {
        session.finished = true;
      }
      renderSentencesPanel();
    });

    feedback.append(msg, nextBtn);

    const tipBox = document.createElement("p");
    tipBox.className = "sentence-tip-box";
    tipBox.textContent = `어순 포인트: ${puzzle.tip}`;

    els.sentencesBox.append(feedback, tipBox);
  }
}

function renderAll() {
  renderHeaderAndNav();
  renderExamBanner();
  renderUnitBanner();
  renderQuizHomeworkBar();
  renderModeTabs();
  renderExamHistoryTabBadge();
  renderFlashcards();
  renderListPanel();
  if (state.activeMode === "imagery") {
    renderImageryPanel();
  } else if (state.activeMode === "sentences") {
    renderSentencesPanel();
  } else if (state.activeMode === "quiz") {
    renderQuizPanel();
  } else if (state.activeMode === "exam-history") {
    renderExamHistoryPanel();
  }
}

// Sync Modal & Polling
function setSyncModalFeedback(message, tone = "info") {
  if (!els.syncModalFeedback) return;
  if (!message) {
    els.syncModalFeedback.hidden = true;
    els.syncModalFeedback.textContent = "";
    els.syncModalFeedback.classList.remove("is-success", "is-error", "is-info");
    return;
  }
  els.syncModalFeedback.hidden = false;
  els.syncModalFeedback.textContent = message;
  els.syncModalFeedback.classList.remove("is-success", "is-error", "is-info");
  els.syncModalFeedback.classList.add(`is-${tone}`);
}

function renderSyncModalState() {
  if (!els.syncShareBox || !els.inputSyncUrl) return;
  els.inputSyncUrl.value = state.syncUrl || "";
  if (els.syncRulesNotice) {
    els.syncRulesNotice.hidden = !(state.syncUrl && state.syncNeedsRulesUpdate);
  }
  if (state.syncUrl) {
    els.syncShareBox.hidden = false;
    els.inputShareLink.value = buildShareLink(state.syncUrl);
  } else {
    els.syncShareBox.hidden = true;
    els.inputShareLink.value = "";
  }
}

function openSyncModal() {
  if (!els.syncModalBackdrop) return;
  setSyncModalFeedback("");
  renderSyncModalState();
  els.syncModalBackdrop.hidden = false;
  els.inputSyncUrl.focus();
}

function closeSyncModal() {
  if (!els.syncModalBackdrop) return;
  els.syncModalBackdrop.hidden = true;
}

function stopSyncPolling() {
  if (state.pollTimerId !== null) {
    window.clearInterval(state.pollTimerId);
    state.pollTimerId = null;
  }
}

function startSyncPolling() {
  stopSyncPolling();
  if (!state.syncUrl) return;
  state.pollTimerId = window.setInterval(() => {
    if (!state.syncUrl) return;
    if (document.visibilityState !== "visible") return;
    if (
      state.pendingLessonOps.size > 0 ||
      state.pendingCardOps.size > 0 ||
      state.pendingExamHistoryOps.size > 0
    ) {
      return;
    }

    const staleStream =
      !state.streamConnected ||
      (state.lastStreamEventAt > 0 && Date.now() - state.lastStreamEventAt > 35000);

    if (staleStream) {
      pullHomeworkFromRemote({ silent: true }).finally(() => {
        if (state.syncUrl && !state.streamConnected) {
          connectRealtimeStream();
        }
      });
    }
  }, 10000);
}

function triggerVisibilityPull({ forceReconnect = false } = {}) {
  if (!state.syncUrl) return;
  if (
    state.pendingLessonOps.size > 0 ||
    state.pendingCardOps.size > 0 ||
    state.pendingExamHistoryOps.size > 0
  ) {
    return;
  }
  const now = Date.now();
  if (!forceReconnect && now - state.lastVisibilityPullAt < 2500) return;
  state.lastVisibilityPullAt = now;
  const staleStream =
    forceReconnect ||
    !state.streamConnected ||
    (state.lastStreamEventAt > 0 && now - state.lastStreamEventAt > 20000);
  pullHomeworkFromRemote({ silent: true }).finally(() => {
    if (state.syncUrl && staleStream) {
      connectRealtimeStream();
    }
  });
}

// Actions
function selectLesson(lessonId) {
  if (state.activeLessonId === lessonId) return;
  stopSpeech();
  clearImageryTimer();
  disarmResetButton();
  state.activeLessonId = lessonId;
  state.filter = "all";
  state.quiz = null;
  state.sentences = null;
  state.imagery.index = 0;
  state.imagery.revealed = false;
  state.imagery.matchSelectedId = null;
  state.imagery.matchOptions = [];
  resetCardOrderForLesson(false);
  saveState();
  renderAll();
}

function switchMode(mode) {
  if (state.activeMode === mode) return;
  stopSpeech();
  clearImageryTimer();
  state.activeMode = mode;
  renderModeTabs();
  if (mode === "flashcards") {
    renderFlashcards();
  } else if (mode === "imagery") {
    renderImageryPanel();
  } else if (mode === "sentences") {
    renderSentencesPanel();
  } else if (mode === "list") {
    renderListPanel();
  } else if (mode === "quiz") {
    renderQuizPanel();
  } else if (mode === "exam-history") {
    renderExamHistoryPanel();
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

  let nextStatus = null;
  if (status === "mastered") {
    nextStatus = state.masteredSet.has(item.id) ? null : "mastered";
  } else if (status === "review") {
    nextStatus = state.reviewSet.has(item.id) ? null : "review";
  }

  syncCardStatusChange(item.id, nextStatus);
  renderHeaderAndNav();
  renderUnitBanner();
  renderFlashcards();
  renderListPanel();
}

function toggleMasteredFromList(itemId) {
  const nextStatus = state.masteredSet.has(itemId) ? null : "mastered";
  syncCardStatusChange(itemId, nextStatus);
  renderHeaderAndNav();
  renderUnitBanner();
  renderFlashcards();
  renderListPanel();
}

function toggleActiveLessonHomework() {
  const lesson = getActiveLesson();
  const nextChecked = !isHomeworkChecked(lesson.id);
  setLessonHomework(lesson.id, nextChecked, "manual");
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

if (els.btnToggleHomework) {
  els.btnToggleHomework.addEventListener("click", toggleActiveLessonHomework);
}

if (els.btnQuizToggleHomework) {
  els.btnQuizToggleHomework.addEventListener("click", toggleActiveLessonHomework);
}

if (els.btnSyncNow) {
  els.btnSyncNow.addEventListener("click", () => {
    pullHomeworkFromRemote({ silent: false });
    if (!state.streamConnected) {
      connectRealtimeStream();
    }
  });
}

if (els.btnOpenSyncModal) {
  els.btnOpenSyncModal.addEventListener("click", openSyncModal);
}

if (els.btnCloseSyncModal) {
  els.btnCloseSyncModal.addEventListener("click", closeSyncModal);
}

if (els.syncModalBackdrop) {
  els.syncModalBackdrop.addEventListener("click", (event) => {
    if (event.target === els.syncModalBackdrop) {
      closeSyncModal();
    }
  });
}

if (els.btnSaveSyncUrl) {
  els.btnSaveSyncUrl.addEventListener("click", async () => {
    const validUrl = normalizeFirebaseDbUrl(els.inputSyncUrl.value);
    if (!validUrl) {
      setSyncModalFeedback(
        "올바른 Firebase Realtime Database 주소(https://...firebasedatabase.app 또는 연결 공유 링크)를 입력해 주세요.",
        "error"
      );
      return;
    }

    els.inputSyncUrl.value = validUrl;
    els.btnSaveSyncUrl.disabled = true;
    setSyncModalFeedback("Firebase 연결을 확인하고 있어요...", "info");

    try {
      const rootData = await fetchRemoteRootState(validUrl);
      const nextRoot = {
        exam_history:
          rootData.exam_history && typeof rootData.exam_history === "object"
            ? { ...rootData.exam_history }
            : {},
        cards: rootData.cards && typeof rootData.cards === "object" ? { ...rootData.cards } : {}
      };
      LEVELS.forEach((level) => {
        const hwKey = getLevelHwKey(level);
        const examKey = getLevelExamKey(level);
        nextRoot[hwKey] =
          rootData[hwKey] && typeof rootData[hwKey] === "object" ? { ...rootData[hwKey] } : {};
        nextRoot[examKey] =
          rootData[examKey] && typeof rootData[examKey] === "object" ? { ...rootData[examKey] } : null;
      });

      const lessonsToMerge = [];
      LEVELS.forEach((level) => {
        const hwKey = getLevelHwKey(level);
        const localMap = state.homeworkByLevel[level.id] || {};
        const remoteMap = nextRoot[hwKey];
        level.lessons.forEach((lesson) => {
          const local = normalizeHomeworkEntry(localMap[lesson.id]);
          const remote = normalizeHomeworkEntry(remoteMap[lesson.id]);
          const localHasData = local.checked || local.lastScore !== null;
          if (!localHasData) return;

          const mergedChecked = remote.checked || local.checked;
          const needsCheckPush = mergedChecked && !remote.checked;
          const needsScorePush =
            local.lastScore !== null &&
            (remote.lastScore === null ||
              (local.bestScore !== null &&
                (remote.bestScore === null || local.bestScore > remote.bestScore)));

          if (!needsCheckPush && !needsScorePush) return;

          const lastScore =
            remote.lastScore !== null
              ? local.lastScore !== null &&
                (remote.bestScore === null || local.bestScore > remote.bestScore)
                ? local.lastScore
                : remote.lastScore
              : local.lastScore;
          const bestScore =
            local.bestScore !== null && remote.bestScore !== null
              ? Math.max(local.bestScore, remote.bestScore)
              : local.bestScore !== null
                ? local.bestScore
                : remote.bestScore;
          const totalQuestions =
            remote.totalQuestions > 0 ? remote.totalQuestions : local.totalQuestions;

          lessonsToMerge.push({
            hwKey,
            lessonId: lesson.id,
            payload: {
              checked: mergedChecked,
              source: needsCheckPush
                ? local.source || "직접 체크"
                : remote.source || local.source || "퀴즈 도전",
              updatedAt: remote.updatedAt || local.updatedAt || formatNowTimestampKst(),
              lastScore,
              bestScore,
              totalQuestions
            }
          });
        });
      });

      if (lessonsToMerge.length > 0) {
        const mergedEntries = await Promise.all(
          lessonsToMerge.map(async ({ hwKey, lessonId, payload }) => {
            const saved = await putLessonRemote(validUrl, lessonId, payload);
            return [hwKey, lessonId, saved];
          })
        );
        mergedEntries.forEach(([hwKey, lessonId, saved]) => {
          nextRoot[hwKey][lessonId] = saved;
        });
      }

      const localHistoryEntries = Object.values(state.examHistory || {});
      const missingLocalHistory = localHistoryEntries.filter(
        (rec) => rec && rec.id && !Object.prototype.hasOwnProperty.call(nextRoot.exam_history, rec.id)
      );
      if (missingLocalHistory.length > 0) {
        const pushedHistory = await Promise.all(
          missingLocalHistory.map(async (rec) => {
            const res = await putExamHistoryRecordRemote(validUrl, rec);
            return [rec, res];
          })
        );
        pushedHistory.forEach(([rec, res]) => {
          if (res.ok) {
            nextRoot.exam_history[rec.id] = rec;
          }
        });
      }

      for (const level of LEVELS) {
        const examKey = getLevelExamKey(level);
        const localExam = state.examResultByLevel[level.id] || createEmptyExamResult();
        const remoteExam = normalizeExamResult(nextRoot[examKey]);
        const needsExamPush =
          localExam.lastScore !== null &&
          (remoteExam.lastScore === null ||
            (localExam.bestScore !== null &&
              (remoteExam.bestScore === null || localExam.bestScore > remoteExam.bestScore)));
        if (needsExamPush) {
          const mergedExam = normalizeExamResult({
            lastScore: localExam.lastScore,
            bestScore:
              remoteExam.bestScore !== null
                ? Math.max(localExam.bestScore ?? localExam.lastScore, remoteExam.bestScore)
                : localExam.bestScore,
            totalQuestions: localExam.totalQuestions || EXAM_TOTAL_QUESTIONS,
            passed: localExam.passed || remoteExam.passed,
            updatedAt: localExam.updatedAt || formatNowTimestampKst()
          });
          const res = await putExamRemote(validUrl, mergedExam, level.id);
          if (res.ok) {
            nextRoot[examKey] = mergedExam;
          }
        }
      }

      const cardsDelta = {};
      state.masteredSet.forEach((cardId) => {
        if (ALL_CARD_ID_SET.has(cardId) && !nextRoot.cards[cardId]) {
          cardsDelta[cardId] = "mastered";
          nextRoot.cards[cardId] = "mastered";
        }
      });
      state.reviewSet.forEach((cardId) => {
        if (ALL_CARD_ID_SET.has(cardId) && !nextRoot.cards[cardId]) {
          cardsDelta[cardId] = "review";
          nextRoot.cards[cardId] = "review";
        }
      });
      if (Object.keys(cardsDelta).length > 0) {
        await patchCardsRemote(validUrl, cardsDelta);
      }

      state.syncUrl = validUrl;
      state.syncRootFallback = false;
      state.syncNeedsRulesUpdate = false;
      saveSyncUrl(validUrl);
      syncLocationHash(validUrl);
      applyRemoteRootSnapshot(nextRoot);
      state.syncStatus = "synced";
      state.syncMessage = "";
      state.lastSyncedAt = formatNowTimeShort();

      connectRealtimeStream();
      renderSyncModalState();
      renderAll();
      startSyncPolling();
      setSyncModalFeedback(
        "연결 완료! 이제 찬하와 부모님 기기에서 숙제 체크, 퀴즈·시험 기록, 외운 카드가 실시간으로 함께 보입니다.",
        "success"
      );
    } catch (rootErr) {
      if (rootErr && (rootErr.status === 401 || rootErr.status === 403)) {
        try {
          const remoteL1 = await fetchRemoteState(validUrl, "level-1");
          const l1Map = state.homeworkByLevel["level-1"] || {};
          const l1ToMerge = LESSONS.map((lesson) => {
            const local = normalizeHomeworkEntry(l1Map[lesson.id]);
            const remote = normalizeHomeworkEntry(remoteL1[lesson.id]);
            const localHasData = local.checked || local.lastScore !== null;
            if (!localHasData) return null;

            const mergedChecked = remote.checked || local.checked;
            const needsCheckPush = mergedChecked && !remote.checked;
            const needsScorePush =
              local.lastScore !== null &&
              (remote.lastScore === null ||
                (local.bestScore !== null &&
                  (remote.bestScore === null || local.bestScore > remote.bestScore)));

            if (!needsCheckPush && !needsScorePush) return null;

            return {
              lessonId: lesson.id,
              payload: {
                checked: mergedChecked,
                source: needsCheckPush
                  ? local.source || "직접 체크"
                  : remote.source || local.source || "퀴즈 도전",
                updatedAt: remote.updatedAt || local.updatedAt || formatNowTimestampKst(),
                lastScore: remote.lastScore !== null ? remote.lastScore : local.lastScore,
                bestScore:
                  local.bestScore !== null && remote.bestScore !== null
                    ? Math.max(local.bestScore, remote.bestScore)
                    : local.bestScore ?? remote.bestScore,
                totalQuestions:
                  remote.totalQuestions > 0 ? remote.totalQuestions : local.totalQuestions
              }
            };
          }).filter(Boolean);

          if (l1ToMerge.length > 0) {
            const savedList = await Promise.all(
              l1ToMerge.map(async ({ lessonId, payload }) => {
                const saved = await putLessonRemote(validUrl, lessonId, payload);
                return [lessonId, saved];
              })
            );
            savedList.forEach(([lessonId, saved]) => {
              remoteL1[lessonId] = saved;
            });
          }

          state.syncUrl = validUrl;
          state.syncRootFallback = true;
          state.syncNeedsRulesUpdate = true;
          saveSyncUrl(validUrl);
          syncLocationHash(validUrl);
          applyRemoteLessonsForLevel("level-1", remoteL1);
          saveState();
          state.syncStatus = "synced";
          state.syncMessage = "";
          state.lastSyncedAt = formatNowTimeShort();

          connectRealtimeStream();
          renderSyncModalState();
          renderAll();
          startSyncPolling();
          setSyncModalFeedback(
            "기본 연결 완료! 아래 노란 박스의 '최신 Firebase 규칙 복사'를 눌러 콘솔에 게시해 주세요.",
            "info"
          );
          return;
        } catch (fallbackErr) {
          setSyncModalFeedback(
            formatSyncErrorMessage(
              fallbackErr,
              "연결에 실패했어요. Firebase Realtime Database 주소와 규칙을 확인해 주세요."
            ),
            "error"
          );
          return;
        }
      }

      setSyncModalFeedback(
        formatSyncErrorMessage(
          rootErr,
          "연결에 실패했어요. Firebase Realtime Database 주소와 규칙을 확인해 주세요."
        ),
        "error"
      );
    } finally {
      els.btnSaveSyncUrl.disabled = false;
    }
  });
}

if (els.btnCopyShareLink) {
  els.btnCopyShareLink.addEventListener("click", async () => {
    const shareLink = els.inputShareLink.value;
    if (!shareLink) return;
    let copied = false;
    const clipPromise =
      navigator.clipboard && typeof navigator.clipboard.writeText === "function"
        ? navigator.clipboard.writeText(shareLink).then(
            () => true,
            () => false
          )
        : null;
    if (clipPromise) {
      copied = await clipPromise;
    }
    if (!copied) {
      els.inputShareLink.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
    }
    setSyncModalFeedback(
      copied
        ? "연결 링크를 복사했어요! 찬하 기기나 부모님 폰에서 이 링크를 열면 바로 실시간 연결됩니다."
        : "아래 링크를 길게 눌러 전체 복사해 주세요.",
      copied ? "success" : "info"
    );
  });
}

async function copyFirebaseRulesToClipboard() {
  let copied = false;
  const clipPromise =
    navigator.clipboard && typeof navigator.clipboard.writeText === "function"
      ? navigator.clipboard.writeText(FIREBASE_RULES_TEMPLATE).then(
          () => true,
          () => false
        )
      : null;
  if (clipPromise) {
    copied = await clipPromise;
  }
  if (!copied) {
    const ta = document.createElement("textarea");
    ta.value = FIREBASE_RULES_TEMPLATE;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    ta.remove();
  }
  setSyncModalFeedback(
    copied
      ? "최신 Firebase 규칙을 복사했어요! Firebase 콘솔 → Realtime Database → 규칙 탭에 붙여 넣고 '게시'를 눌러 주세요."
      : "복사에 실패했어요. 저장소의 firebase/database.rules.json 파일 내용을 복사해 주세요.",
    copied ? "success" : "error"
  );
}

if (els.btnCopyFirebaseRules) {
  els.btnCopyFirebaseRules.addEventListener("click", copyFirebaseRulesToClipboard);
}

if (els.btnCopyFirebaseRulesNotice) {
  els.btnCopyFirebaseRulesNotice.addEventListener("click", copyFirebaseRulesToClipboard);
}

if (els.btnDisconnectSync) {
  els.btnDisconnectSync.addEventListener("click", () => {
    disconnectRealtimeStream();
    stopSyncPolling();
    state.syncUrl = "";
    state.syncStatus = "disconnected";
    state.syncMessage = "";
    state.lastSyncedAt = "";
    state.syncRootFallback = false;
    state.syncNeedsRulesUpdate = false;
    saveSyncUrl("");
    syncLocationHash("");
    renderSyncModalState();
    renderSyncBar();
    setSyncModalFeedback("Firebase 연결을 해제했어요. 이 기기에만 저장됩니다.", "info");
  });
}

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
  const cardDeletes = {};
  lesson.items.forEach((item) => {
    state.masteredSet.delete(item.id);
    state.reviewSet.delete(item.id);
    if (ALL_CARD_ID_SET.has(item.id)) {
      cardDeletes[item.id] = null;
    }
  });
  state.quiz = null;
  state.sentences = null;
  resetCardOrderForLesson(false);
  saveState();
  syncCardStatusesBatch(cardDeletes);
  resetLessonHomework(lesson.id);
  renderAll();
});

els.tabFlashcards.addEventListener("click", () => switchMode("flashcards"));
if (els.tabImagery) {
  els.tabImagery.addEventListener("click", () => switchMode("imagery"));
}
if (els.tabSentences) {
  els.tabSentences.addEventListener("click", () => switchMode("sentences"));
}
els.tabList.addEventListener("click", () => switchMode("list"));
els.tabQuiz.addEventListener("click", () => switchMode("quiz"));
if (els.tabExamHistory) {
  els.tabExamHistory.addEventListener("click", () => switchMode("exam-history"));
}

if (els.btnImageryRecall) {
  els.btnImageryRecall.addEventListener("click", () => {
    clearImageryTimer();
    stopSpeech();
    state.imagery.submode = "recall";
    state.imagery.revealed = false;
    renderImageryPanel();
  });
}

if (els.btnImageryMatch) {
  els.btnImageryMatch.addEventListener("click", () => {
    clearImageryTimer();
    stopSpeech();
    state.imagery.submode = "match";
    state.imagery.matchSelectedId = null;
    state.imagery.matchOptions = [];
    renderImageryPanel();
  });
}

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

if (els.btnViewExamHistory) {
  els.btnViewExamHistory.addEventListener("click", () => {
    switchMode("exam-history");
    els.tabExamHistory?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

if (els.btnOpenExam) {
  els.btnOpenExam.addEventListener("click", openExamModal);
}

if (els.btnCloseExamModal) {
  els.btnCloseExamModal.addEventListener("click", closeExamModal);
}

if (els.examModalBackdrop) {
  els.examModalBackdrop.addEventListener("click", (event) => {
    if (event.target === els.examModalBackdrop) {
      closeExamModal();
    }
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
    closeSyncModal();
    return;
  }

  if (event.key === "Escape" && els.examModalBackdrop && !els.examModalBackdrop.hidden) {
    closeExamModal();
    return;
  }

  if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) return;
  if (els.examModalBackdrop && !els.examModalBackdrop.hidden) return;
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

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    state.lastHiddenAt = Date.now();
  } else if (document.visibilityState === "visible") {
    const wasHiddenLong = state.lastHiddenAt > 0 && Date.now() - state.lastHiddenAt > 3000;
    triggerVisibilityPull({ forceReconnect: wasHiddenLong });
  }
});

window.addEventListener("focus", () => triggerVisibilityPull());
window.addEventListener("pageshow", () => triggerVisibilityPull({ forceReconnect: true }));
window.addEventListener("online", () => triggerVisibilityPull({ forceReconnect: true }));
window.addEventListener("hashchange", () => {
  const fromHash = extractSyncUrlFromLocation();
  if (!fromHash) return;
  if (fromHash === state.syncUrl && state.syncStatus === "synced" && state.streamConnected) return;
  state.syncUrl = fromHash;
  state.syncRootFallback = false;
  state.syncNeedsRulesUpdate = false;
  saveSyncUrl(fromHash);
  pullHomeworkFromRemote({ silent: false }).finally(() => {
    if (state.syncUrl && !state.streamConnected) {
      connectRealtimeStream();
    }
  });
  startSyncPolling();
  if (els.syncModalBackdrop && !els.syncModalBackdrop.hidden) {
    renderSyncModalState();
  }
});

// Initialize
resetCardOrderForLesson(false);
renderAll();
if (state.syncUrl) {
  pullHomeworkFromRemote({ silent: false }).finally(() => {
    if (state.syncUrl && !state.streamConnected) {
      connectRealtimeStream();
    }
  });
  startSyncPolling();
}

