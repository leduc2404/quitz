// Tab Profile — Thẻ tài khoản, Bảng phân tích năng lực EdTech, Lịch sử khảo thí, Sao lưu & Cài đặt.
import { isSoundEnabled, setSoundEnabled } from "../sound.js";
import {
  getAttempts,
  clearAttempts,
  getStudyStats,
  getDailyGoal,
  saveDailyGoal,
  getActivityMap,
  localDateKey
} from "../../core/storage/local.js";
import { getState } from "../../core/store.js";
import { perf } from "../../core/perf.js";
import { fmtScore } from "../../core/exam-config.js";
import { importBackupData } from "./create.js";
import { iconSvg, hydrateIcons } from "../icons.js";
import { confirmDialog } from "../confirm.js";
import { showTab } from "../router.js";
import { toast, toastError, toastSuccess } from "../toast.js";
import { t, getLocale } from "../../i18n/index.js";

function getModeLabel(studyMode) {
  if (studyMode === "exam") return t("modes.exam");
  if (studyMode === "flashcard") return t("modes.flashcard");
  return t("modes.practice");
}

export function initProfileView() {
  const soundToggle = document.getElementById("soundToggle");
  if (soundToggle) {
    soundToggle.checked = isSoundEnabled();
    soundToggle.addEventListener("change", (e) => {
      setSoundEnabled(e.target.checked);
      toast(
        e.target.checked ? t("profile.soundOn") : t("profile.soundOff"),
        { duration: 1400 }
      );
    });
  }

  // Eco Mode (Adaptive Performance 60fps)
  const ecoToggle = document.getElementById("ecoModeToggle");
  if (ecoToggle) {
    ecoToggle.checked = perf.isLowPerf();
    ecoToggle.addEventListener("change", (e) => {
      perf.setLowPerfMode(e.target.checked);
      toast(
        e.target.checked ? t("profile.ecoOn") : t("profile.ecoOff"),
        { duration: 1600 }
      );
    });
  }

  // Mục tiêu mỗi ngày (Daily Goal stepper)
  const goalValue = document.getElementById("goalValue");
  const syncGoal = () => { if (goalValue) goalValue.textContent = getDailyGoal(); };
  const bumpGoal = (delta) => {
    const next = saveDailyGoal(getDailyGoal() + delta);
    syncGoal();
    window.dispatchEvent(new CustomEvent("quitz:goal", { detail: next }));
    toast(t("profile.goalUpdatedToast", { count: next }), { duration: 1400 });
  };
  document.getElementById("goalMinus")?.addEventListener("click", () => bumpGoal(-5));
  document.getElementById("goalPlus")?.addEventListener("click", () => bumpGoal(5));
  syncGoal();

  // Sao lưu toàn bộ kho đề JSON
  const exportAllBtn = document.getElementById("exportAllBtn");
  if (exportAllBtn) {
    exportAllBtn.addEventListener("click", () => {
      const quizzes = getState().quizzes || [];
      if (quizzes.length === 0) {
        toastError(t("profile.backupEmptyLibrary"));
        return;
      }
      const backupPayload = {
        exportedAt: new Date().toISOString(),
        app: "Quitz Studio",
        count: quizzes.length,
        quizzes
      };
      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quitz-backup-${localDateKey()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toastSuccess(t("profile.backupExportedToast", { count: quizzes.length }));
    });
  }

  // Khôi phục kho đề từ file sao lưu JSON
  const importBackupBtn = document.getElementById("importBackupBtn");
  const backupFileInput = document.getElementById("backupFileInput");
  if (importBackupBtn && backupFileInput) {
    importBackupBtn.addEventListener("click", () => backupFileInput.click());
    backupFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const restored = importBackupData(data);
        if (restored > 0) {
          toastSuccess(t("profile.backupRestoredToast", { count: restored }));
          showTab("libraryScreen");
        } else {
          toastError(t("profile.backupInvalidError"));
        }
      } catch (err) {
        toastError(t("profile.backupReadError", { msg: err.message }));
      }
    });
  }

  const clearBtn = document.getElementById("clearAttemptsBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: t("profile.clearTitle"),
        message: t("profile.clearMsg"),
        okText: t("profile.clearOk"),
        danger: true
      });
      if (!ok) return;
      clearAttempts();
      renderProfileDashboard();
      toast(t("profile.clearedToast"), { duration: 1500 });
    });
  }

  window.addEventListener("quitz:tab", (e) => {
    if (e.detail === "profileScreen") {
      if (soundToggle) soundToggle.checked = isSoundEnabled();
      if (ecoToggle) ecoToggle.checked = perf.isLowPerf();
      const themeToggle = document.getElementById("themeToggle");
      if (themeToggle) themeToggle.checked = (document.documentElement.dataset.theme || "dark") === "dark";
      syncGoal();
      renderProfileDashboard();
    }
  });

  window.addEventListener("quitz:language", renderProfileDashboard);
  renderProfileDashboard();
}

export function renderProfileDashboard() {
  const attempts = getAttempts();
  const { streak } = getStudyStats();

  renderHeatmap();

  // 1. Cập nhật thẻ chỉ số tổng quan
  const totalAttempts = attempts.length;
  const avgScore = totalAttempts > 0
    ? Math.round(attempts.reduce((sum, a) => sum + (a.percentage || 0), 0) / totalAttempts)
    : 0;

  const validPaces = attempts.filter((a) => a.avgPace > 0);
  const avgPace = validPaces.length > 0
    ? Math.round(validPaces.reduce((sum, a) => sum + a.avgPace, 0) / validPaces.length)
    : 0;

  const pTotal = document.getElementById("pTotalAttempts");
  if (pTotal) pTotal.textContent = totalAttempts;

  const pAvg = document.getElementById("pAvgScore");
  if (pAvg) pAvg.textContent = `${avgScore}%`;

  const pPace = document.getElementById("pAvgPace");
  if (pPace) pPace.textContent = avgPace > 0 ? `${avgPace}s` : "--s";

  const pStr = document.getElementById("pStreak");
  if (pStr) pStr.textContent = t("common.days", { count: streak });

  // 2. Cập nhật danh sách lịch sử làm bài
  const list = document.getElementById("attemptsList");
  const clearBtn = document.getElementById("clearAttemptsBtn");
  if (!list) return;

  list.innerHTML = "";

  if (attempts.length === 0) {
    if (clearBtn) clearBtn.hidden = true;
    const empty = document.createElement("div");
    empty.className = "attempts-empty";
    empty.innerHTML = `${iconSvg("BookOpen", 28)}<span>${t("profile.attemptsEmpty")}</span>`;
    list.appendChild(empty);
    return;
  }

  if (clearBtn) clearBtn.hidden = false;

  attempts.forEach((a) => {
    const card = document.createElement("div");
    card.className = "attempt-card";

    const left = document.createElement("div");
    left.className = "attempt-left";

    const nameRow = document.createElement("div");
    nameRow.className = "attempt-name-row";

    const name = document.createElement("span");
    name.className = "attempt-name";
    name.textContent = a.quizName || t("profile.attemptDefaultName");

    const modeBadge = document.createElement("span");
    modeBadge.className = `attempt-mode-badge ${a.studyMode || "practice"}`;
    modeBadge.textContent = getModeLabel(a.studyMode);

    nameRow.append(name, modeBadge);

    const meta = document.createElement("div");
    meta.className = "attempt-meta";

    const dateStr = a.date
      ? new Date(a.date).toLocaleDateString(getLocale(), {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    const paceStr = a.avgPace ? t("profile.attemptPaceSuffix", { sec: a.avgPace }) : "";
    const wrongStr = a.wrongCount != null ? t("profile.attemptWrongSuffix", { count: a.wrongCount }) : "";
    meta.textContent = `${dateStr}${paceStr}${wrongStr}`;

    left.append(nameRow, meta);

    const right = document.createElement("div");
    right.className = "attempt-right";

    const score = document.createElement("div");
    const pct = a.percentage != null ? a.percentage : 0;
    score.className = `attempt-score ${pct >= 80 ? "high" : pct >= 50 ? "mid" : "low"}`;
    score.textContent = a.score != null ? `${fmtScore(a.score)}/${fmtScore(a.total)}` : `${pct}%`;

    const evalText = document.createElement("div");
    evalText.className = "attempt-eval";
    evalText.textContent = `${pct}%`;

    right.append(score, evalText);
    card.append(left, right);
    list.appendChild(card);
  });

  hydrateIcons(list);
}

// ---------- Bản đồ nhiệt hoạt động (15 tuần gần nhất) ----------
function renderHeatmap() {
  const grid = document.getElementById("heatmapGrid");
  if (!grid) return;
  const activity = getActivityMap();
  const goal = getDailyGoal();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Thứ Hai của tuần hiện tại (Mon=0 .. Sun=6)
  const dow = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(monday.getDate() - dow);
  const start = new Date(monday);
  start.setDate(start.getDate() - 14 * 7);

  const level = (n) => {
    if (!n) return 0;
    if (n >= goal * 1.5) return 4;
    if (n >= goal) return 3;
    if (n >= goal * 0.5) return 2;
    return 1;
  };

  grid.innerHTML = "";
  let total = 0;
  const WEEKS = 15;
  for (let w = 0; w < WEEKS; w++) {
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const key = localDateKey(date);
      const count = activity[key] || 0;
      const cell = document.createElement("span");
      if (date > today) {
        cell.className = "hm-cell future";
      } else {
        total += count;
        cell.className = `hm-cell lv${level(count)}`;
        cell.title = t("profile.heatmapTooltip", { date: date.toLocaleDateString(getLocale()), count });
      }
      grid.appendChild(cell);
    }
  }

  const badge = document.getElementById("heatmapTotalBadge");
  if (badge) badge.textContent = t("profile.heatmapBadge", { total });
}
