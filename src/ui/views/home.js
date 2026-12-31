// Tab Home — Trung tâm điều hành học tập (Bento Grid, SRS Leitner 5 hộp, Starter Decks, Daily Goal).
import { addQuiz, getState, subscribe, unsyncedQuizzes, updateQuiz } from "../../core/store.js";
import { saveQuizToCloud } from "../../core/storage/cloud.js";
import { loadSession, clearSession, getStudyStats, getAttemptsForQuiz, genId, getDailyGoal } from "../../core/storage/local.js";
import { dueEntries, getSrsStats } from "../../core/srs.js";
import { importantCount } from "../../core/flags.js";
import { parseQuizData } from "../../core/quiz-parser.js";
import { SAMPLE_DECKS, countDeckQuestions } from "../../core/sample-decks.js";
import { loadSampleQuiz } from "../../core/sample-quiz.js";
import { showTab } from "../router.js";
import { iconSvg } from "../icons.js";
import { toast, toastError, toastSuccess } from "../toast.js";
import { escapeHtml } from "../util.js";
import { t, tHtml } from "../../i18n/index.js";

let startQuizHandler = null;

function isSampleImported(sample, quizzes) {
  const localizedTitle = t(`samples.${sample.key}.title`);
  return quizzes.some(
    (q) => q.sampleKey === sample.key || q.fileName === sample.title || q.fileName === localizedTitle
  );
}

/**
 * Nạp toàn bộ bộ đề mẫu vào thư viện nếu chưa tồn tại
 */
export function loadAllSampleDecks() {
  const quizzes = getState().quizzes;
  let added = 0;
  let firstAdded = null;

  for (const sample of SAMPLE_DECKS) {
    if (isSampleImported(sample, quizzes)) continue;
    try {
      const parsed = parseQuizData(sample.payload, sample.title);
      if (!parsed) continue;
      const saved = addQuiz({
        ...parsed,
        sampleKey: sample.key,
        fileName: sample.title,
        id: genId(),
        createdAt: Date.now() + added,
        settings: { icon: sample.icon || "GraduationCap", timer: { enabled: false } }
      });
      if (!firstAdded) firstAdded = saved;
      added++;
    } catch (err) {
      console.warn("Sample deck load error:", err);
    }
  }

  if (added > 0) {
    toastSuccess(t("home.sampleLoadedCount", { count: added }));
  } else {
    toast(t("home.sampleAllLoaded"), { type: "info" });
  }
  return firstAdded;
}

/**
 * @param {object} hooks
 *  - onResumeSession(): tiếp tục phiên dở (engine.restore + enterQuizScreen)
 *  - onReviewDue(): ôn các câu yếu đến hạn SRS
 *  - onImportant(): ôn câu quan trọng (bookmark)
 *  - onQuick(n): ôn nhanh n câu
 *  - onStartQuiz(quiz): mở màn chọn chủ đề của bộ đề
 */
export function initHomeView({ onResumeSession, onReviewDue, onImportant, onQuick, onStartQuiz }) {
  startQuizHandler = onStartQuiz;

  document.getElementById("quickStartBtn")?.addEventListener("click", () => {
    const session = loadSession();
    if (session && session.questions && session.questions.length > 0) {
      onResumeSession();
      return;
    }
    if (onReviewDue && dueEntries().length > 0) {
      onReviewDue();
      return;
    }
    if (getState().quizzes.length > 0) {
      onQuick(10);
      return;
    }
    // Chưa có dữ liệu — tự động nạp bộ đề mẫu đầu tiên và vào học ngay
    const first = loadAllSampleDecks();
    if (first && startQuizHandler) {
      startQuizHandler(first);
      return;
    }
    showTab("createScreen");
  });

  document.getElementById("quickExploreLibBtn")?.addEventListener("click", () => {
    showTab("libraryScreen");
  });

  document.getElementById("trySampleQuizBtn")?.addEventListener("click", () => {
    onStartQuiz(loadSampleQuiz());
  });

  document.getElementById("quickTenBtn")?.addEventListener("click", () => onQuick(10));
  document.getElementById("reviewDueBtn")?.addEventListener("click", () => onReviewDue && onReviewDue());
  document.getElementById("importantBtn")?.addEventListener("click", onImportant);

  document.getElementById("homeAiStudioBtn")?.addEventListener("click", () => {
    showTab("createScreen");
    setTimeout(() => {
      document.getElementById("openAiBtn")?.click();
    }, 60);
  });

  document.getElementById("homeLoadSamplesBtn")?.addEventListener("click", () => {
    loadAllSampleDecks();
  });

  document.getElementById("sidebarSampleBtn")?.addEventListener("click", () => {
    loadAllSampleDecks();
    showTab("libraryScreen");
  });

  document.getElementById("streakBtn")?.addEventListener("click", () => {
    const { streak, todayCount } = getStudyStats();
    const goal = getDailyGoal();
    toast(
      streak > 0
        ? t("home.streakToastActive", { streak, today: todayCount, goal })
        : t("home.streakToastEmpty", { today: todayCount, goal }),
      { duration: 2600 }
    );
  });

  setupResumeBanner(onResumeSession);
  setupSyncBanner();
  updateGreeting();

  subscribe("quizzes", renderStats);
  window.addEventListener("quitz:goal", renderStats);
  window.addEventListener("quitz:language", () => {
    updateGreeting();
    renderStats();
    renderSyncBanner(getState().user);
  });
  window.addEventListener("quitz:tab", (e) => {
    if (e.detail === "homeScreen") {
      updateGreeting();
      renderStats();
    }
  });
  renderStats();
}

function updateGreeting() {
  const hour = new Date().getHours();
  const titleEl = document.getElementById("greetTitle") || document.getElementById("homeGreetingTitle");
  if (!titleEl) return;
  if (hour >= 5 && hour < 12) {
    titleEl.textContent = t("home.greetMorning");
  } else if (hour >= 12 && hour < 18) {
    titleEl.textContent = t("home.greetAfternoon");
  } else if (hour >= 18 && hour < 22) {
    titleEl.textContent = t("home.greetEvening");
  } else {
    titleEl.textContent = t("home.greetNight");
  }
}

// ---------- Stats + SRS Leitner + Starter Decks ----------
export function renderStats() {
  const quizzes = getState().quizzes;
  const flagged = importantCount();
  const dueCount = dueEntries().length;
  const { streak, todayCount } = getStudyStats();
  const DAILY_TARGET = getDailyGoal();

  // Cập nhật badge số đề trên sidebar (ẩn Alt 2 khi có badge để tránh chồng chật)
  const sidebarBadge = document.getElementById("sidebarLibBadge");
  const sidebarKbd = document.getElementById("sidebarLibKbd");
  if (sidebarBadge) {
    sidebarBadge.textContent = quizzes.length;
    sidebarBadge.hidden = quizzes.length === 0;
  }
  if (sidebarKbd) {
    sidebarKbd.hidden = quizzes.length > 0;
  }

  // Streak pill trên topbar
  const streakPill = document.getElementById("streakPill");
  if (streakPill) {
    if (streak > 0) {
      streakPill.textContent = t("home.streakDays", { streak, count: todayCount });
    } else if (todayCount > 0) {
      streakPill.textContent = t("home.streakToday", { count: todayCount });
    } else {
      streakPill.textContent = t("home.streakZero");
    }
  }

  // Tiến độ mục tiêu ngày (Home Hero & Sidebar)
  const pct = Math.min(100, Math.round((todayCount / DAILY_TARGET) * 100));
  const dailyGoalText = document.getElementById("dailyGoalText");
  const dailyGoalFill = document.getElementById("dailyGoalFill");
  if (dailyGoalText) dailyGoalText.textContent = t("home.goalPill", { done: todayCount, goal: DAILY_TARGET });
  if (dailyGoalFill) dailyGoalFill.style.width = `${pct}%`;
  const goalTrack = dailyGoalFill?.parentElement;
  if (goalTrack) goalTrack.title = t("home.goalTrackTitle", { goal: DAILY_TARGET });

  const sidebarGoalVal = document.getElementById("sidebarGoalVal");
  const sidebarGoalFill = document.getElementById("sidebarGoalFill");
  if (sidebarGoalVal) sidebarGoalVal.textContent = t("sidebar.goalVal", { done: todayCount, goal: DAILY_TARGET });
  if (sidebarGoalFill) sidebarGoalFill.style.width = `${pct}%`;

  // Ôn câu yếu đến hạn SRS
  const reviewDueBtn = document.getElementById("reviewDueBtn");
  if (reviewDueBtn) {
    reviewDueBtn.hidden = dueCount === 0;
    const duePill = document.getElementById("duePill");
    if (duePill) duePill.textContent = dueCount;
  }

  // Ôn câu quan trọng (Bookmark)
  const importantBtn = document.getElementById("importantBtn");
  if (importantBtn) {
    importantBtn.hidden = flagged === 0;
    const impPill = document.getElementById("importantPill");
    if (impPill) impPill.textContent = flagged;
  }

  // Hero subtitle — ngữ cảnh ưu tiên SRS → thư viện → đề mẫu
  const quickSub = document.getElementById("quickSub");
  if (quickSub) {
    if (dueCount > 0) {
      quickSub.textContent = t("home.quickSubDue", { count: dueCount });
    } else if (quizzes.length > 0) {
      quickSub.textContent = t("home.quickSubLibrary", { count: quizzes.length });
    } else {
      quickSub.textContent = t("home.quickSubEmpty");
    }
  }

  refreshResumeBanner();
  renderSrsMatrix();
  renderStarterAndRecentDecks();
}

function renderSrsMatrix() {
  const stats = getSrsStats();
  const badge = document.getElementById("srsTotalBadge");
  if (badge) {
    badge.textContent =
      stats.total > 0
        ? t("home.srsTotalBadge", { total: stats.total, mastered: stats.mastered })
        : t("home.srsTotalBadgeEmpty");
  }

  const maxBox = Math.max(1, ...stats.boxes);
  for (let i = 0; i < 5; i++) {
    const count = stats.boxes[i] || 0;
    const numEl = document.getElementById(`srsBox${i + 1}`);
    const barEl = document.getElementById(`srsBar${i + 1}`);
    if (numEl) numEl.textContent = count;
    if (barEl) {
      const h = count > 0 ? Math.max(12, Math.round((count / maxBox) * 100)) : 0;
      barEl.style.height = `${h}%`;
    }
  }
}

function renderStarterAndRecentDecks() {
  const container = document.getElementById("homeStarterList");
  if (!container) return;

  const quizzes = getState().quizzes;
  const missingSamples = SAMPLE_DECKS.filter((s) => !isSampleImported(s, quizzes));

  // Cập nhật tiêu đề và nút Nạp đề mẫu theo trạng thái thực tế
  const panelTitle = document.getElementById("homeDecksPanelTitle");
  if (panelTitle) {
    panelTitle.textContent = quizzes.length > 0 ? t("home.decksPanelRecent") : t("home.decksPanelExplore");
  }
  const loadBtn = document.getElementById("homeLoadSamplesBtn");
  if (loadBtn) {
    loadBtn.hidden = missingSamples.length === 0;
  }

  container.innerHTML = "";

  // Hiển thị tối đa 3 bộ đề MỚI NHẤT của người dùng
  const recentQuizzes = [...quizzes]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 3);

  recentQuizzes.forEach((quiz) => {
    const attempts = getAttemptsForQuiz(quiz.id);
    const lastAttempt = attempts.length > 0 ? attempts[0] : null;
    const card = document.createElement("div");
    card.className = "starter-deck-card is-user-deck";
    card.setAttribute("role", "button");
    card.tabIndex = 0;

    const badgeText =
      quiz.quizType === "thpt2026"
        ? t("types.thpt2026")
        : quiz.quizType === "mixed"
          ? t("types.mixed")
          : quiz.quizType === "essay"
            ? t("types.essay")
            : quiz.quizType === "short_answer"
              ? t("types.short_answer")
              : quiz.quizType === "flashcard"
                ? t("types.flashcard")
                : t("types.multiple_choice");

    card.innerHTML = `
      <div class="starter-deck-top">
        <span class="starter-deck-badge">${escapeHtml(badgeText)}</span>
        <span class="starter-deck-count">${escapeHtml(t("common.questionShort", { count: quiz.totalQuestions }))}</span>
      </div>
      <h4 class="starter-deck-title">${escapeHtml(quiz.fileName)}</h4>
      <p class="starter-deck-desc">${escapeHtml(quiz.mainTopic || t("home.defaultDeckDesc"))}</p>
      <div class="starter-deck-foot">
        <span class="starter-deck-meta">
          ${lastAttempt ? tHtml("home.lastScore", { pct: lastAttempt.percentage }) : escapeHtml(t("home.neverAttempted"))}
        </span>
        <span class="starter-deck-cta">${escapeHtml(t("home.enterStudy"))} ${iconSvg("ArrowRight", 14)}</span>
      </div>
    `;

    const launch = () => {
      if (startQuizHandler) startQuizHandler(quiz);
      else showTab("libraryScreen");
    };
    card.addEventListener("click", launch);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        launch();
      }
    });
    container.appendChild(card);
  });

  // Hiển thị thêm bộ đề mẫu chưa nạp để lấp đủ 3 thẻ (hoặc tối đa 1 gợi ý nếu đã đủ 3 đề)
  const remainingSlots = Math.max(0, 3 - recentQuizzes.length);
  const samplesToShow = missingSamples.slice(
    0,
    remainingSlots || (quizzes.length === 0 ? 3 : 1)
  );

  samplesToShow.forEach((sample) => {
    const card = document.createElement("div");
    card.className = "starter-deck-card is-sample-deck";
    card.setAttribute("role", "button");
    card.tabIndex = 0;

    const sampleTitle = t(`samples.${sample.key}.title`) || sample.title;
    const sampleBadge = t(`samples.${sample.key}.badge`) || sample.badge;
    const sampleSubtitle = t(`samples.${sample.key}.subtitle`) || sample.subtitle;

    card.innerHTML = `
      <div class="starter-deck-top">
        <span class="starter-deck-badge sample">${escapeHtml(sampleBadge)}</span>
        <span class="starter-deck-count">${escapeHtml(t("home.sampleCount", { count: countDeckQuestions(sample.payload) }))}</span>
      </div>
      <h4 class="starter-deck-title">${escapeHtml(sampleTitle)}</h4>
      <p class="starter-deck-desc">${escapeHtml(sampleSubtitle)}</p>
      <div class="starter-deck-foot">
        <span class="starter-deck-meta">${escapeHtml(t("home.sampleBuiltIn"))}</span>
        <span class="starter-deck-cta">${escapeHtml(t("home.loadAndStudy"))} ${iconSvg("ArrowRight", 14)}</span>
      </div>
    `;

    const importAndStart = () => {
      try {
        const parsed = parseQuizData(sample.payload, sample.title);
        if (!parsed) throw new Error(t("home.sampleInvalid"));
        const saved = addQuiz({
          ...parsed,
          sampleKey: sample.key,
          fileName: sample.title,
          id: genId(),
          createdAt: Date.now(),
          settings: { icon: sample.icon || "GraduationCap", timer: { enabled: false } }
        });
        toastSuccess(t("home.sampleLoadedOne", { title: sampleTitle }));
        if (startQuizHandler) startQuizHandler(saved);
      } catch (err) {
        toastError(t("home.sampleLoadError", { msg: err.message }));
      }
    };

    card.addEventListener("click", importAndStart);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        importAndStart();
      }
    });
    container.appendChild(card);
  });
}

// ---------- Phiên đang dở ----------
function setupResumeBanner(onResumeSession) {
  const banner = document.getElementById("resumeBanner");
  if (!banner) return;

  document.getElementById("resumeBtn")?.addEventListener("click", () => {
    banner.hidden = true;
    onResumeSession();
  });
  document.getElementById("discardSessionBtn")?.addEventListener("click", () => {
    clearSession();
    banner.hidden = true;
  });

  refreshResumeBanner();
}

function refreshResumeBanner() {
  const banner = document.getElementById("resumeBanner");
  if (!banner) return;
  const session = loadSession();
  if (!session || !session.questions || session.questions.length === 0) {
    banner.hidden = true;
    return;
  }

  banner.hidden = false;
  const meta = document.getElementById("resumeMeta");
  if (meta) {
    meta.textContent = t("home.resumeMeta", {
      label: session.label || t("common.quiz"),
      current: Math.min((session.index || 0) + 1, session.questions.length),
      total: session.questions.length
    });
  }
}

// ---------- Đồng bộ cloud ----------
function setupSyncBanner() {
  document.getElementById("syncAllBtn")?.addEventListener("click", async () => {
    const user = getState().user;
    if (!user) return;
    const pending = unsyncedQuizzes();
    let ok = 0;
    for (const quiz of pending) {
      try {
        const cloudId = await saveQuizToCloud(quiz, user.uid);
        updateQuiz(quiz.id, { cloudId, syncedAt: Date.now() });
        ok++;
      } catch (e) {
        console.warn(e);
      }
    }
    if (ok > 0) toastSuccess(t("home.syncSuccess", { ok, total: pending.length }));
    else toastError(t("home.syncFail"));
  });

  const refresh = () => renderSyncBanner(getState().user);
  subscribe("user", refresh);
  subscribe("quizzes", refresh);
  refresh();
}

function renderSyncBanner(user) {
  const banner = document.getElementById("syncBanner");
  if (!banner) return;
  const pending = unsyncedQuizzes();
  const shouldShow = !!user && pending.length > 0;
  banner.hidden = !shouldShow;
  if (shouldShow) {
    const txt = document.getElementById("syncBannerText");
    if (txt) {
      txt.textContent = t("home.syncBannerText", { count: pending.length });
    }
  }
}
