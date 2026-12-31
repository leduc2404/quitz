// Tab Library — Quản lý kho bộ đề (Grid/List View, Tìm kiếm, Bộ lọc, Sắp xếp, Nạp đề mẫu).
import { getState, removeQuiz, restoreQuiz, getQuizIndex, subscribe, updateQuiz } from "../../core/store.js";
import { isCloudAvailable, saveQuizToCloud, deleteCloudQuiz } from "../../core/storage/cloud.js";
import { getAttemptsForQuiz } from "../../core/storage/local.js";
import { serializeQuizForExport, serializeQuizToCsv } from "../../core/quiz-parser.js";
import { SAMPLE_DECKS } from "../../core/sample-decks.js";
import { shareQuiz } from "../../core/share.js";
import { loadAllSampleDecks } from "./home.js";
import { iconSvg } from "../icons.js";
import { showSheet } from "../sheet.js";
import { showTab } from "../router.js";
import { confirmDialog, promptDialog } from "../confirm.js";
import { toast, toastError, toastSuccess } from "../toast.js";
import { escapeHtml } from "../util.js";
import { t, getLocale } from "../../i18n/index.js";

let currentSearch = "";
let currentFilter = "all";
let currentSort = "newest";
let currentView = "grid"; // 'grid' | 'list'
let startCallback = null;

export function initLibraryView({ onStart }) {
  startCallback = onStart;

  document.getElementById("emptyCreateBtn")?.addEventListener("click", () => {
    showTab("createScreen");
  });

  document.getElementById("libCreateNewBtn")?.addEventListener("click", () => {
    showTab("createScreen");
  });

  document.getElementById("loadSampleDecksBtn")?.addEventListener("click", () => {
    loadAllSampleDecks();
  });

  document.getElementById("emptySampleBtn")?.addEventListener("click", () => {
    loadAllSampleDecks();
  });

  document.getElementById("resetLibraryFiltersBtn")?.addEventListener("click", () => {
    currentSearch = "";
    currentFilter = "all";
    const si = document.getElementById("librarySearch");
    if (si) si.value = "";
    document.querySelectorAll("#libraryFilters .filter-chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.filter === "all");
    });
    renderLibrary(startCallback);
  });

  // Tìm kiếm tức thì
  const searchInput = document.getElementById("librarySearch");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      currentSearch = e.target.value.toLowerCase().trim();
      renderLibrary(startCallback);
    });
  }

  // Sắp xếp
  const sortSelect = document.getElementById("librarySort");
  if (sortSelect) {
    sortSelect.addEventListener("change", (e) => {
      currentSort = e.target.value || "newest";
      renderLibrary(startCallback);
    });
  }

  // Chuyển đổi Grid / List view
  const viewToggle = document.getElementById("libraryViewToggle");
  if (viewToggle) {
    viewToggle.addEventListener("click", (e) => {
      const btn = e.target.closest(".view-btn, .view-mode-btn");
      if (!btn) return;
      viewToggle.querySelectorAll(".view-btn, .view-mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentView = btn.dataset.view || "grid";
      const list = document.getElementById("filesList");
      if (list) {
        list.classList.toggle("grid-view", currentView === "grid");
        list.classList.toggle("list-view", currentView === "list");
      }
    });
  }

  // Bộ lọc thẻ
  const filterChips = document.getElementById("libraryFilters");
  if (filterChips) {
    filterChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".filter-chip");
      if (!chip) return;
      filterChips.querySelectorAll(".filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      currentFilter = chip.dataset.filter || "all";
      renderLibrary(startCallback);
    });
  }

  subscribe("quizzes", () => renderLibrary(onStart));
  window.addEventListener("quitz:language", () => renderLibrary(onStart));
  renderLibrary(onStart);
}

function defaultIcon(quiz) {
  if (quiz.settings && quiz.settings.icon) return quiz.settings.icon;
  if (quiz.quizType === "thpt2026") return "GraduationCap";
  if (quiz.quizType === "mixed") return "Layers";
  if (quiz.quizType === "short_answer") return "Brain";
  if (quiz.quizType === "flashcard") return "Brain";
  return quiz.quizType === "essay" ? "PenLine" : "ListChecks";
}

function getTypeLabel(quizType) {
  if (quizType === "essay") return t("types.essay");
  if (quizType === "thpt2026") return t("types.thpt2026_full");
  if (quizType === "mixed") return t("types.mixed_short");
  if (quizType === "short_answer") return t("types.short_answer");
  if (quizType === "flashcard") return t("types.flashcard");
  return t("types.multiple_choice");
}

function renderLibrary(onStart) {
  const allQuizzes = getState().quizzes;
  const list = document.getElementById("filesList");
  const emptyState = document.getElementById("emptyState");
  const noSearchResults = document.getElementById("noSearchResults");
  if (!list || !emptyState) return;

  // Cập nhật badge trên sidebar & nút nạp đề mẫu
  const sidebarBadge = document.getElementById("sidebarLibBadge");
  const sidebarKbd = document.getElementById("sidebarLibKbd");
  if (sidebarBadge) {
    sidebarBadge.textContent = allQuizzes.length;
    sidebarBadge.hidden = allQuizzes.length === 0;
  }
  if (sidebarKbd) {
    sidebarKbd.hidden = allQuizzes.length > 0;
  }

  const existingNames = new Set(allQuizzes.map((q) => q.fileName));
  const loadSamplesBtn = document.getElementById("loadSampleDecksBtn");
  if (loadSamplesBtn) {
    loadSamplesBtn.hidden = SAMPLE_DECKS.every((s) =>
      allQuizzes.some(
        (q) =>
          q.sampleKey === s.key ||
          q.fileName === s.title ||
          q.fileName === t(`samples.${s.key}.title`)
      )
    );
  }

  // Lọc theo từ khóa tìm kiếm và loại đề
  const filtered = allQuizzes.filter((quiz) => {
    if (currentSearch) {
      const name = (quiz.fileName || "").toLowerCase();
      const topic = (quiz.mainTopic || "").toLowerCase();
      if (!name.includes(currentSearch) && !topic.includes(currentSearch)) {
        return false;
      }
    }
    if (currentFilter !== "all") {
      if (quiz.quizType !== currentFilter) return false;
    }
    return true;
  });

  // Sắp xếp
  filtered.sort((a, b) => {
    if (currentSort === "name") {
      return (a.fileName || "").localeCompare(b.fileName || "", getLocale());
    }
    if (currentSort === "count") {
      return (b.totalQuestions || 0) - (a.totalQuestions || 0);
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  const countEl = document.getElementById("libraryCount");
  if (countEl) {
    countEl.textContent =
      allQuizzes.length > 0
        ? t("library.count", { filtered: filtered.length, total: allQuizzes.length })
        : t("library.countEmpty");
  }

  emptyState.hidden = allQuizzes.length > 0;
  if (noSearchResults) {
    noSearchResults.hidden = !(allQuizzes.length > 0 && filtered.length === 0);
  }

  list.innerHTML = "";
  list.classList.toggle("grid-view", currentView === "grid");
  list.classList.toggle("list-view", currentView === "list");

  filtered.forEach((quiz) => {
    const row = document.createElement("article");
    row.className = "quiz-row";
    row.tabIndex = 0;

    const topicCount = Array.isArray(quiz.topics) && quiz.topics.length > 0 ? quiz.topics.length : 1;
    const attempts = getAttemptsForQuiz(quiz.id);
    const lastAttempt = attempts.length > 0 ? attempts[0] : null;
    const typeLabel = getTypeLabel(quiz.quizType);

    row.innerHTML = `
      <div class="quiz-row-header">
        <div class="quiz-row-icon" data-type="${escapeHtml(quiz.quizType || "multiple_choice")}">
          ${iconSvg(defaultIcon(quiz), 20)}
        </div>
        <div class="quiz-row-badges">
          <span class="quiz-type-pill">${escapeHtml(typeLabel)}</span>
          ${quiz.cloudId ? `<span class="quiz-cloud-pill" title="${escapeHtml(t("library.cloudSyncedTitle"))}">${iconSvg("Cloud", 12)}</span>` : ""}
        </div>
        <button class="icon-btn quiz-row-more" type="button" aria-label="${escapeHtml(t("library.moreOptionsAria", { name: quiz.fileName }))}">
          ${iconSvg("MoreHorizontal", 18)}
        </button>
      </div>
      <div class="quiz-row-info">
        <h3 class="quiz-row-name">${escapeHtml(quiz.fileName)}</h3>
        <div class="quiz-row-sub">${escapeHtml(quiz.mainTopic || t("library.topicCountFallback", { count: topicCount }))}</div>
      </div>
      <div class="quiz-row-footer">
        <div class="quiz-row-metrics">
          <span class="quiz-metric-chip">${escapeHtml(t("common.questionShort", { count: quiz.totalQuestions }))}</span>
          <span class="quiz-metric-chip">${escapeHtml(t("common.parts", { count: topicCount }))}</span>
          ${
            lastAttempt
              ? `<span class="quiz-metric-chip score">${escapeHtml(t("library.lastScoreChip", { pct: lastAttempt.percentage }))}</span>`
              : ""
          }
        </div>
        <span class="quiz-row-cta">${escapeHtml(t("library.studyCta"))} ${iconSvg("ArrowRight", 14)}</span>
      </div>
    `;

    const moreBtn = row.querySelector(".quiz-row-more");
    moreBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      openQuizSheet(quiz, onStart);
    });

    const start = () => onStart(quiz);
    row.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      start();
    });
    row.addEventListener("keydown", (e) => {
      if (e.target.closest("button")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        start();
      }
    });
    list.appendChild(row);
  });
}

function openQuizSheet(quiz, onStart) {
  const actions = [
    { icon: "Play", label: t("library.sheetStart"), onClick: () => onStart(quiz) },
    { icon: "Share2", label: t("library.sheetShare"), onClick: () => shareQuiz(quiz) },
    { icon: "PenLine", label: t("library.sheetRename"), onClick: () => renameQuiz(quiz) },
    {
      icon: "CloudUpload",
      label: quiz.cloudId ? t("library.sheetCloudUpdate") : t("library.sheetCloudSave"),
      onClick: () => syncOne(quiz)
    },
    { icon: "Download", label: t("library.sheetExport"), onClick: () => exportQuiz(quiz) },
    { icon: "FileText", label: t("library.sheetExportCsv"), onClick: () => exportQuizCsv(quiz) },
    { icon: "Trash2", label: t("library.sheetDelete"), danger: true, onClick: () => deleteQuiz(quiz) }
  ];
  showSheet(quiz.fileName, actions);
}

async function renameQuiz(quiz) {
  const newName = await promptDialog({
    title: t("library.renameTitle"),
    placeholder: t("library.renamePlaceholder"),
    value: quiz.fileName,
    okText: t("library.renameOk")
  });
  if (!newName || newName === quiz.fileName) return;
  updateQuiz(quiz.id, { fileName: newName });
  toastSuccess(t("library.renamedToast"));
}

async function syncOne(quiz) {
  const user = getState().user;
  if (!isCloudAvailable()) {
    toastError(t("library.cloudMissing"));
    return;
  }
  if (!user) {
    toast(t("library.loginToSaveCloud"), { type: "info" });
    document.getElementById("authModal")?.classList.add("open");
    return;
  }
  try {
    toast(t("library.savingCloud", { name: quiz.fileName }), { duration: 1500 });
    const cloudId = await saveQuizToCloud(quiz, user.uid);
    updateQuiz(quiz.id, { cloudId, syncedAt: Date.now() });
    toastSuccess(t("library.savedCloud", { name: quiz.fileName }));
  } catch (e) {
    toastError(t("library.saveCloudFail", { msg: e.message }));
  }
}

async function deleteQuiz(quiz) {
  const ok = await confirmDialog({
    title: t("library.deleteTitle"),
    message: t("library.deleteMessage", {
      name: quiz.fileName,
      count: quiz.totalQuestions,
      cloud: quiz.cloudId ? t("library.deleteCloudSuffix") : ""
    }),
    okText: t("library.deleteOk"),
    danger: true
  });
  if (!ok) return;

  const index = getQuizIndex(quiz.id);
  removeQuiz(quiz.id);

  // Trì hoãn xóa cloud để còn kịp hoàn tác; chỉ xóa thật sau khi hết cửa sổ undo
  let undone = false;
  let cloudTimer = null;
  if (quiz.cloudId) {
    cloudTimer = setTimeout(() => {
      if (!undone) deleteCloudQuiz(quiz.cloudId).catch(() => {});
    }, 6500);
  }

  toast(t("library.deletedToast", { name: quiz.fileName }), {
    type: "info",
    duration: 6000,
    actionText: t("common.undo"),
    onAction: () => {
      undone = true;
      if (cloudTimer) clearTimeout(cloudTimer);
      restoreQuiz(quiz, index);
      toastSuccess(t("library.restoredToast", { name: quiz.fileName }));
    }
  });
}

function exportQuiz(quiz) {
  const payload = serializeQuizForExport(quiz);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${quiz.fileName.replace(/\.json$/i, "")}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toastSuccess(t("library.exportedToast"));
}

function exportQuizCsv(quiz) {
  const csv = serializeQuizToCsv(quiz, { bom: true });
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(quiz.fileName || quiz.mainTopic || "quiz").replace(/\.(json|csv)$/i, "")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toastSuccess(t("library.exportedCsvToast"));
}
