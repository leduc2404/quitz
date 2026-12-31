// Tab Create — Studio tạo đề: Live Parser Preview, dán/file JSON hoặc văn bản thuần (Word/PDF), AI Prompt Library.
import { parseQuizData, parseRawTextQuiz } from "../../core/quiz-parser.js";
import { addQuiz } from "../../core/store.js";
import { genId } from "../../core/storage/local.js";
import { SAMPLE_DECKS } from "../../core/sample-decks.js";
import { iconSvg } from "../icons.js";
import { showTab } from "../router.js";
import { toast, toastError, toastSuccess } from "../toast.js";
import { t } from "../../i18n/index.js";

export const ICON_OPTIONS = [
  "BookOpen", "Brain", "FlaskConical", "Languages", "Calculator", "History",
  "Music", "Code", "HeartPulse", "Globe", "GraduationCap", "PenLine", "Layers"
];

// Trạng thái modal tạo bộ đề
let pendingParsed = null; // parsed quiz đang chờ lưu
let pickedIcon = "BookOpen";
let timerMode = "question";
let mins = 0;
let secs = 30;
let previewDebounce = null;

export function initCreateView() {
  const textarea = document.getElementById("jsonTextarea");

  document.getElementById("importPasteBtn")?.addEventListener("click", () => {
    const text = textarea ? textarea.value.trim() : "";
    if (!text) {
      toastError(t("create.emptyPasteError"));
      return;
    }
    tryParseTextAndOpen(text, nextName());
  });

  // Live Parser Preview khi gõ hoặc dán vào textarea
  if (textarea) {
    textarea.addEventListener("input", () => {
      clearTimeout(previewDebounce);
      previewDebounce = setTimeout(() => updateLiveParsePreview(textarea.value), 180);
    });
  }

  // Nút chèn JSON mẫu nhanh
  document.getElementById("loadSampleJsonBtn")?.addEventListener("click", () => {
    if (!textarea) return;
    const sample = SAMPLE_DECKS[0]?.payload || {
      type: "mixed",
      topic: "Bộ đề mẫu Quitz Studio",
      questions: [
        {
          type: "multiple_choice",
          topic: "Kiến thức nền tảng",
          question: "Thủ đô của Việt Nam là thành phố nào?",
          options: ["A. Hà Nội", "B. Đà Nẵng", "C. TP. Hồ Chí Minh", "D. Huế"],
          answer: "A. Hà Nội",
          explanation: "Hà Nội là thủ đô của nước Cộng hòa Xã hội chủ nghĩa Việt Nam."
        }
      ]
    };
    textarea.value = JSON.stringify(sample, null, 2);
    updateLiveParsePreview(textarea.value);
    toast(t("create.sampleInsertedToast"), { duration: 2200 });
  });

  // Nút xóa nhanh ô nhập
  document.getElementById("clearJsonBtn")?.addEventListener("click", () => {
    if (!textarea) return;
    textarea.value = "";
    updateLiveParsePreview("");
    textarea.focus();
  });

  setupFileInput();
  setupAiModal();
  setupCreateModal();
  setupGlobalPaste();
  updateLiveParsePreview("");
  window.addEventListener("quitz:language", () => {
    updateLiveParsePreview(textarea ? textarea.value : "");
    if (pendingParsed) syncExamBadge(pendingParsed);
  });
}

function getDefaultParseHint() {
  const isTouch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  return isTouch ? t("create.defaultHintTouch") : t("create.defaultHintDesktopHtml");
}

function updateLiveParsePreview(rawText) {
  const badge = document.getElementById("liveParseStatus");
  if (!badge) return;

  const text = (rawText || "").trim();
  if (!text) {
    badge.className = "live-parse-bar";
    badge.innerHTML = `<span class="lp-dot"></span><span class="lp-text">${getDefaultParseHint()}</span>`;
    return;
  }

  let parsed = null;
  let backupCount = 0;
  try {
    const data = JSON.parse(text);
    if (data && Array.isArray(data.quizzes)) {
      backupCount = data.quizzes.length;
    } else {
      parsed = parseQuizData(data, "Preview");
    }
  } catch {
    parsed = parseRawTextQuiz(text, "Preview");
  }

  if (!parsed && !backupCount && !text.startsWith("{") && !text.startsWith("[")) {
    parsed = parseRawTextQuiz(text, "Preview");
  }

  if (backupCount > 0) {
    badge.className = "live-parse-bar is-valid";
    badge.innerHTML = `<span class="lp-dot"></span><span class="lp-text">${t("create.liveBackupHtml", { count: backupCount })}</span>`;
    return;
  }

  if (parsed && parsed.questions && parsed.questions.length > 0) {
    const topicCount = Array.isArray(parsed.topics) && parsed.topics.length > 0 ? parsed.topics.length : 1;
    badge.className = "live-parse-bar is-valid";
    badge.innerHTML = `<span class="lp-dot"></span><span class="lp-text">${t("create.liveValidHtml", { count: parsed.questions.length, topics: topicCount })}</span>`;
  } else {
    badge.className = "live-parse-bar is-warn";
    badge.innerHTML = `<span class="lp-dot"></span><span class="lp-text">${t("create.liveWarn")}</span>`;
  }
}

/** Khôi phục danh sách bộ đề từ file sao lưu Quitz Backup hoặc JSON đơn */
export function importBackupData(rawData) {
  let imported = 0;
  const list = Array.isArray(rawData?.quizzes) ? rawData.quizzes : [rawData];
  const baseTs = Date.now();

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const name = item.fileName || item.topic || item.mainTopic || t("create.restoredDeckName", { index: i + 1 });
    const parsed = parseQuizData(item, name);
    if (!parsed || !parsed.questions?.length) continue;
    addQuiz({
      ...parsed,
      fileName: name,
      id: item.id || genId(),
      createdAt: item.createdAt || baseTs + i,
      settings: item.settings || { icon: defaultIconFor(parsed), timer: { enabled: false } }
    });
    imported++;
  }
  return imported;
}

/** Import trực tiếp (không qua modal) — dùng cho link chia sẻ */
export function importJSON(data, fileName, extra = {}) {
  const parsed = parseQuizData(data, fileName);
  if (!parsed) {
    toastError(t("create.noQuestionsInFile", { name: fileName }));
    return null;
  }
  return addQuiz({
    ...parsed,
    id: genId(),
    createdAt: Date.now(),
    settings: extra.settings || { icon: extra.icon || defaultIconFor(parsed), timer: { enabled: false } }
  });
}

// ---------- Paste / file → mở modal ----------
function nextName() {
  return t("create.defaultNewName");
}

function tryParseTextAndOpen(rawText, suggestedName) {
  if (!rawText || !rawText.trim()) {
    toastError(t("create.emptyPasteError"));
    return;
  }

  const text = rawText.trim();
  let parsed = null;

  // Thử parse JSON trước
  try {
    const data = JSON.parse(text);
    if (data && Array.isArray(data.quizzes)) {
      const restored = importBackupData(data);
      if (restored > 0) {
        const ta = document.getElementById("jsonTextarea");
        if (ta) {
          ta.value = "";
          updateLiveParsePreview("");
        }
        toastSuccess(t("create.backupRestoredToast", { count: restored }));
        showTab("libraryScreen");
        return;
      }
    }
    parsed = parseQuizData(data, suggestedName);
  } catch {
    // Nếu không phải JSON hợp lệ -> kích hoạt Universal Smart Raw Text Parser
    parsed = parseRawTextQuiz(text, suggestedName);
  }

  if (!parsed && !text.startsWith("{") && !text.startsWith("[")) {
    parsed = parseRawTextQuiz(text, suggestedName);
  }

  if (!parsed) {
    toastError(t("create.noQuestionsError"));
    return;
  }

  toastSuccess(t("create.detectedToast", { count: parsed.questions.length }));
  openCreateModal(parsed);
}

function setupFileInput() {
  const uploadCard = document.getElementById("uploadCard");
  const fileInput = document.getElementById("fileInput");
  if (!uploadCard || !fileInput) return;

  uploadCard.addEventListener("click", () => fileInput.click());
  uploadCard.addEventListener("dragover", (e) => {
    e.preventDefault();
    uploadCard.classList.add("dragover");
  });
  uploadCard.addEventListener("dragleave", () => uploadCard.classList.remove("dragover"));
  uploadCard.addEventListener("drop", (e) => {
    e.preventDefault();
    uploadCard.classList.remove("dragover");
    handleFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener("change", (e) => {
    handleFiles(e.target.files);
    e.target.value = "";
  });
}

async function handleFiles(files) {
  const fileList = Array.from(files || []);
  if (fileList.length === 0) return;

  // Nếu chỉ chọn 1 file và không phải file backup nhiều đề → mở modal tùy chỉnh tên/icon/timer
  if (fileList.length === 1) {
    const file = fileList[0];
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\.(json|txt|md)$/i, "");
      let parsed = null;

      try {
        const data = JSON.parse(text);
        if (data && Array.isArray(data.quizzes)) {
          const restored = importBackupData(data);
          if (restored > 0) {
            toastSuccess(t("create.backupRestoredFileToast", { count: restored, name: file.name }));
            showTab("libraryScreen");
          } else {
            toastError(t("create.backupEmptyFileError", { name: file.name }));
          }
          return;
        }
        parsed = parseQuizData(data, baseName);
      } catch {
        parsed = parseRawTextQuiz(text, baseName);
      }

      if (!parsed) {
        toastError(t("create.noQuestionsInFile", { name: file.name }));
        return;
      }
      toastSuccess(t("create.detectedFileToast", { count: parsed.questions.length, name: file.name }));
      openCreateModal(parsed);
    } catch (error) {
      toastError(t("create.fileReadError", { name: file.name, msg: error.message }));
    }
    return;
  }

  // Chọn nhiều file cùng lúc → nhập hàng loạt không ghi đè modal
  let importedCount = 0;
  let failedFiles = 0;
  const baseTs = Date.now();

  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\.(json|txt|md)$/i, "");
      let parsed = null;

      try {
        const data = JSON.parse(text);
        if (data && Array.isArray(data.quizzes)) {
          importedCount += importBackupData(data);
          continue;
        }
        parsed = parseQuizData(data, baseName);
      } catch {
        parsed = parseRawTextQuiz(text, baseName);
      }

      if (!parsed) {
        failedFiles++;
        continue;
      }

      const finalName =
        parsed.mainTopic && parsed.mainTopic !== parsed.fileName
          ? parsed.mainTopic
          : baseName;

      addQuiz({
        ...parsed,
        fileName: finalName.replace(/\.json$/i, ""),
        id: genId(),
        createdAt: baseTs + i,
        settings: { icon: defaultIconFor(parsed), timer: { enabled: false } }
      });
      importedCount++;
    } catch {
      failedFiles++;
    }
  }

  if (importedCount > 0) {
    toastSuccess(
      failedFiles > 0
        ? t("create.bulkImportedPartial", { ok: importedCount, failed: failedFiles })
        : t("create.bulkImportedAll", { ok: importedCount })
    );
    showTab("libraryScreen");
  } else {
    toastError(t("create.bulkNoneError"));
  }
}

// Ctrl+V ở bất kỳ đâu → mở modal tạo bộ đề
function setupGlobalPaste() {
  document.addEventListener("paste", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "textarea" || tag === "input") return;
    if (document.getElementById("createScreen")?.hidden) return;

    const pastedText = e.clipboardData.getData("text");
    if (!pastedText || !pastedText.trim()) return;
    tryParseTextAndOpen(pastedText, nextName());
  });
}

// ---------- Modal "Bộ đề mới" ----------
function defaultIconFor(parsed) {
  if (parsed.quizType === "thpt2026") return "GraduationCap";
  if (parsed.quizType === "mixed") return "Layers";
  if (parsed.quizType === "short_answer") return "Brain";
  if (parsed.quizType === "flashcard") return "Brain";
  return parsed.quizType === "essay" ? "PenLine" : "ListChecks";
}

function openCreateModal(parsed) {
  pendingParsed = parsed;

  const nameInput = document.getElementById("quizNameInput");
  const suggested = parsed.mainTopic && parsed.mainTopic !== parsed.fileName
    ? parsed.mainTopic
    : parsed.fileName;
  if (nameInput) nameInput.value = suggested.replace(/\.json$/i, "");

  syncExamBadge(parsed);

  pickedIcon = defaultIconFor(parsed);
  renderIconGrid();

  // Reset timer về mặc định: tắt, 0:30 mỗi câu
  const timerToggle = document.getElementById("timerToggle");
  const timerBody = document.getElementById("timerBody");
  if (timerToggle) timerToggle.checked = false;
  if (timerBody) timerBody.hidden = true;
  timerMode = "question";
  mins = 0;
  secs = 30;
  syncTimerUi();

  document.getElementById("createModal")?.classList.add("open");
  setTimeout(() => {
    if (nameInput) {
      nameInput.focus();
      nameInput.select();
    }
  }, 80);
}

function syncExamBadge(parsed) {
  const badge = document.getElementById("examBadge");
  if (!badge || !parsed) return;
  if (parsed.exam) {
    const v = parsed.exam.validation;
    badge.hidden = false;
    badge.textContent =
      v.status === "complete"
        ? t("create.examBadgeComplete", { subject: parsed.exam.subject || t("create.examSubjectFallback") })
        : t("create.examBadgePartial", { subject: parsed.exam.subject || t("create.examSubjectFallback") });
  } else if (parsed.quizType === "mixed") {
    badge.hidden = false;
    const typesPresent = [...new Set(parsed.questions.map((q) => q.type))].map((tp) => {
      if (tp === "multiple_choice") return t("types.multiple_choice");
      if (tp === "true_false") return t("types.true_false_short");
      if (tp === "short_answer") return t("types.short_answer");
      if (tp === "essay") return t("types.essay");
      return tp;
    }).join(" + ");
    badge.textContent = t("create.mixedBadge", { count: parsed.questions.length, types: typesPresent });
  } else {
    badge.hidden = true;
  }
}

function closeCreateModal() {
  pendingParsed = null;
  document.getElementById("createModal")?.classList.remove("open");
}

function renderIconGrid() {
  const grid = document.getElementById("iconGrid");
  if (!grid) return;
  grid.innerHTML = "";
  for (const name of ICON_OPTIONS) {
    const btn = document.createElement("button");
    btn.className = "icon-opt" + (name === pickedIcon ? " active" : "");
    btn.innerHTML = iconSvg(name, 20);
    btn.setAttribute("aria-label", name);
    btn.addEventListener("click", () => {
      pickedIcon = name;
      grid.querySelectorAll(".icon-opt").forEach((b) =>
        b.classList.toggle("active", b === btn)
      );
    });
    grid.appendChild(btn);
  }
}

function setupCreateModal() {
  const modal = document.getElementById("createModal");
  document.getElementById("createClose")?.addEventListener("click", closeCreateModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeCreateModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal?.classList.contains("open")) {
      closeCreateModal();
    }
  });

  // Timer toggle
  document.getElementById("timerToggle")?.addEventListener("change", (e) => {
    const body = document.getElementById("timerBody");
    if (body) body.hidden = !e.target.checked;
  });

  // Segmented: mỗi câu / toàn bài
  document.querySelectorAll("#timerModeSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      timerMode = btn.dataset.mode;
      document.querySelectorAll("#timerModeSeg .seg-btn").forEach((b) =>
        b.classList.toggle("active", b === btn)
      );
    });
  });

  // Picker phút / giây
  document.getElementById("minPlus")?.addEventListener("click", () => {
    mins = Math.min(mins + 1, 99);
    syncTimerUi();
  });
  document.getElementById("minMinus")?.addEventListener("click", () => {
    mins = Math.max(mins - 1, 0);
    syncTimerUi();
  });
  document.getElementById("secPlus")?.addEventListener("click", () => {
    secs = secs + 5 >= 60 ? 0 : secs + 5;
    syncTimerUi();
  });
  document.getElementById("secMinus")?.addEventListener("click", () => {
    secs = secs - 5 < 0 ? 55 : secs - 5;
    syncTimerUi();
  });

  document.getElementById("createSaveBtn")?.addEventListener("click", saveQuiz);
}

function syncTimerUi() {
  const minEl = document.getElementById("minValue");
  const secEl = document.getElementById("secValue");
  if (minEl) minEl.textContent = mins;
  if (secEl) secEl.textContent = String(secs).padStart(2, "0");
}

function saveQuiz() {
  if (!pendingParsed) return;

  const nameInput = document.getElementById("quizNameInput");
  const name = nameInput ? nameInput.value.trim() : "";
  if (!name) {
    toastError(t("create.missingNameError"));
    nameInput?.focus();
    return;
  }

  const timerOn = document.getElementById("timerToggle")?.checked || false;
  const seconds = mins * 60 + secs;
  if (timerOn && seconds === 0) {
    toastError(t("create.zeroTimerError"));
    return;
  }

  const quiz = addQuiz({
    ...pendingParsed,
    fileName: name,
    id: genId(),
    createdAt: Date.now(),
    settings: {
      icon: pickedIcon,
      timer: { enabled: timerOn, mode: timerMode, seconds }
    }
  });

  const textarea = document.getElementById("jsonTextarea");
  if (textarea) {
    textarea.value = "";
    updateLiveParsePreview("");
  }
  closeCreateModal();
  toastSuccess(t("create.createdToast", { name: quiz.fileName, count: quiz.totalQuestions }));
  showTab("libraryScreen");
}

// ---------- Modal AI prompt ----------
function setupAiModal() {
  const modal = document.getElementById("aiModal");
  document.getElementById("openAiBtn")?.addEventListener("click", () => {
    modal?.classList.add("open");
  });
  document.getElementById("aiClose")?.addEventListener("click", () => {
    modal?.classList.remove("open");
  });
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.remove("open");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal?.classList.contains("open")) {
      modal.classList.remove("open");
    }
  });

  const PROMPT_MAP = {
    master: { contentId: "promptMaster", boxId: "promptBoxMaster", btnTextId: "copyBtnTextMaster" },
    thpt2026: { contentId: "promptThpt2026", boxId: "promptBoxThpt", btnTextId: "copyBtnTextTHPT" },
    tn_ngan: { contentId: "promptTnNgan", boxId: "promptBoxTnNgan", btnTextId: "copyBtnTextTnNgan" },
    tn_ngan_tuluan: { contentId: "promptTnNganTuLuan", boxId: "promptBoxTnNganTuLuan", btnTextId: "copyBtnTextTnNganTuLuan" },
    tienganh: { contentId: "promptTiengAnh", boxId: "promptBoxTiengAnh", btnTextId: "copyBtnTextTiengAnh" },
    tracnghiem: { contentId: "promptTracNghiem", boxId: "promptBox", btnTextId: "copyBtnTextTN" },
    flashcard: { contentId: "promptFlashcard", boxId: "promptBoxFlashcard", btnTextId: "copyBtnTextFC" }
  };

  document.querySelectorAll("#promptSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.prompt;
      document.querySelectorAll("#promptSeg .seg-btn").forEach((b) =>
        b.classList.toggle("active", b === btn)
      );
      Object.entries(PROMPT_MAP).forEach(([key, cfg]) => {
        const el = document.getElementById(cfg.contentId);
        if (el) el.classList.toggle("active", key === type);
      });
    });
  });

  document.getElementById("copyBtnMaster")?.addEventListener("click", () => copyPrompt("master", PROMPT_MAP));
  document.getElementById("copyBtnTHPT")?.addEventListener("click", () => copyPrompt("thpt2026", PROMPT_MAP));
  document.getElementById("copyBtnTnNgan")?.addEventListener("click", () => copyPrompt("tn_ngan", PROMPT_MAP));
  document.getElementById("copyBtnTnNganTuLuan")?.addEventListener("click", () => copyPrompt("tn_ngan_tuluan", PROMPT_MAP));
  document.getElementById("copyBtnTiengAnh")?.addEventListener("click", () => copyPrompt("tienganh", PROMPT_MAP));
  document.getElementById("copyBtnTN")?.addEventListener("click", () => copyPrompt("tracnghiem", PROMPT_MAP));
  document.getElementById("copyBtnFC")?.addEventListener("click", () => copyPrompt("flashcard", PROMPT_MAP));
}

function copyPrompt(type, map) {
  const cfg = map[type];
  if (!cfg) return;
  const box = document.getElementById(cfg.boxId);
  const btnText = document.getElementById(cfg.btnTextId);
  if (!box) return;

  const promptText = box.textContent;
  navigator.clipboard
    .writeText(promptText)
    .then(() => {
      if (btnText) {
        const key = btnText.getAttribute("data-i18n");
        btnText.textContent = t("ai.copiedBtn");
        setTimeout(() => {
          btnText.textContent = key ? t(key) : "";
        }, 2000);
      }
      toastSuccess(t("ai.copiedToast"));
    })
    .catch(() => toastError(t("ai.copyError")));
}

