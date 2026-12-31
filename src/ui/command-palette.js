// Command Palette (Ctrl+K / Cmd+K) — trung tâm điều khiển & tìm kiếm tức thì phong cách Raycast / Linear.
import { getState, setTheme } from "../core/store.js";
import { importantCount } from "../core/flags.js";
import { dueEntries } from "../core/srs.js";
import { isSoundEnabled, setSoundEnabled } from "./sound.js";
import { showTab } from "./router.js";
import { iconSvg } from "./icons.js";
import { toast } from "./toast.js";
import { escapeHtml } from "./util.js";
import { t, setLanguage, getLanguage, getLanguagePreference } from "../i18n/index.js";

let modalEl = null;
let inputEl = null;
let listEl = null;
let activeIndex = 0;
let currentItems = [];
let hooksRef = {};

export function initCommandPalette(hooks = {}) {
  hooksRef = hooks;
  ensureModal();

  // Nút mở trên Header & Sidebar
  document.querySelectorAll("[data-open-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => openCommandPalette());
  });

  // Phím tắt toàn cục Ctrl+K hoặc Cmd+K
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (modalEl?.classList.contains("open")) {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
      return;
    }

    // Alt+1..4 chuyển nhanh giữa 4 tab chính khi không ở trong phòng thi hoặc modal/sheet
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !document.body.classList.contains("in-overlay") &&
      !document.querySelector(".modal-overlay.open, .sheet-overlay.open")
    ) {
      const tabMap = {
        "1": "homeScreen",
        "2": "libraryScreen",
        "3": "createScreen",
        "4": "profileScreen"
      };
      if (tabMap[e.key]) {
        e.preventDefault();
        showTab(tabMap[e.key]);
      }
    }
  });

  window.addEventListener("quitz:language", () => {
    syncModalText();
    if (modalEl?.classList.contains("open")) {
      renderList(inputEl?.value.trim() || "");
    }
  });
}

function syncModalText() {
  if (!modalEl) return;
  const dialog = modalEl.querySelector(".cmd-dialog");
  if (dialog) dialog.setAttribute("aria-label", t("palette.dialogAria"));
  if (inputEl) inputEl.placeholder = t("palette.placeholder");
  const moveEl = modalEl.querySelector("[data-cmd-move]");
  if (moveEl) moveEl.textContent = t("palette.footerMove");
  const selEl = modalEl.querySelector("[data-cmd-select]");
  if (selEl) selEl.textContent = t("palette.footerSelect");
  const closeEl = modalEl.querySelector("[data-cmd-close]");
  if (closeEl) closeEl.textContent = t("palette.footerClose");
}

function ensureModal() {
  if (modalEl) return;
  modalEl = document.getElementById("cmdPaletteModal");
  if (!modalEl) {
    modalEl = document.createElement("div");
    modalEl.id = "cmdPaletteModal";
    modalEl.className = "modal-overlay cmd-overlay";
    modalEl.innerHTML = `
      <div class="cmd-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(t("palette.dialogAria"))}">
        <div class="cmd-search-bar">
          <span class="cmd-search-ic">${iconSvg("Search", 18)}</span>
          <input type="text" id="cmdSearchInput" class="cmd-input" placeholder="${escapeHtml(t("palette.placeholder"))}" autocomplete="off" />
          <kbd class="cmd-esc-badge">ESC</kbd>
        </div>
        <div class="cmd-results" id="cmdResultsList"></div>
        <div class="cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> <span data-cmd-move>${escapeHtml(t("palette.footerMove"))}</span></span>
          <span><kbd>↵</kbd> <span data-cmd-select>${escapeHtml(t("palette.footerSelect"))}</span></span>
          <span><kbd>ESC</kbd> <span data-cmd-close>${escapeHtml(t("palette.footerClose"))}</span></span>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);
  }

  inputEl = modalEl.querySelector("#cmdSearchInput");
  listEl = modalEl.querySelector("#cmdResultsList");

  modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) closeCommandPalette();
  });

  inputEl.addEventListener("input", () => {
    activeIndex = 0;
    renderList(inputEl.value.trim());
  });

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCommandPalette();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (currentItems.length > 0) {
        activeIndex = (activeIndex + 1) % currentItems.length;
        syncActiveItem();
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (currentItems.length > 0) {
        activeIndex = (activeIndex - 1 + currentItems.length) % currentItems.length;
        syncActiveItem();
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const picked = currentItems[activeIndex];
      if (picked && picked.action) {
        closeCommandPalette();
        picked.action();
      }
    }
  });

  window.addEventListener("quitz:language", () => {
    syncModalText();
    if (modalEl?.classList.contains("open")) {
      renderList(inputEl?.value.trim() || "");
    }
  });
}

function syncModalText() {
  if (!modalEl) return;
  const dialog = modalEl.querySelector(".cmd-dialog");
  if (dialog) dialog.setAttribute("aria-label", t("palette.dialogAria"));
  if (inputEl) inputEl.placeholder = t("palette.placeholder");
  const moveEl = modalEl.querySelector("[data-cmd-move]");
  if (moveEl) moveEl.textContent = t("palette.footerMove");
  const selEl = modalEl.querySelector("[data-cmd-select]");
  if (selEl) selEl.textContent = t("palette.footerSelect");
  const closeEl = modalEl.querySelector("[data-cmd-close]");
  if (closeEl) closeEl.textContent = t("palette.footerClose");
}

export function openCommandPalette() {
  ensureModal();
  activeIndex = 0;
  inputEl.value = "";
  renderList("");
  modalEl.classList.add("open");
  setTimeout(() => inputEl.focus(), 40);
}

export function closeCommandPalette() {
  if (modalEl) modalEl.classList.remove("open");
}

function buildItems(query) {
  const q = query.toLowerCase();
  const quizzes = getState().quizzes || [];
  const imp = importantCount();
  const due = dueEntries().length;
  const currentTheme = document.documentElement.dataset.theme || getState().theme || "dark";
  const items = [];

  // 1. Danh sách bộ đề khớp tìm kiếm
  quizzes.forEach((quiz) => {
    const title = quiz.fileName || t("common.deck");
    const sub = `${t("common.questionShort", { count: quiz.totalQuestions })} · ${quiz.mainTopic || t("types.mixed_short")}`;
    if (!q || title.toLowerCase().includes(q) || sub.toLowerCase().includes(q)) {
      items.push({
        group: t("palette.groupDecks"),
        icon: quiz.settings?.icon || "BookOpen",
        title,
        meta: t("common.questionShort", { count: quiz.totalQuestions }),
        action: () => hooksRef.onStartQuiz && hooksRef.onStartQuiz(quiz)
      });
    }
  });

  // 2. Các hành động nhanh & điều hướng
  const lang = getLanguage();
  const pref = getLanguagePreference();
  const actions = [
    {
      group: t("palette.groupSmart"),
      icon: "Zap",
      title: t("palette.quickTen"),
      meta: t("palette.metaStart"),
      keywords: "on nhanh 10 cau quick start random mix",
      action: () => hooksRef.onQuick && hooksRef.onQuick(10)
    },
    ...(due > 0
      ? [
          {
            group: t("palette.groupSmart"),
            icon: "RotateCw",
            title: t("palette.dueReview", { count: due }),
            meta: "SRS Due",
            keywords: "on cau yeu den han srs leitner lap lai ngat quang due review",
            action: () => hooksRef.onReviewDue && hooksRef.onReviewDue()
          }
        ]
      : []),
    ...(imp > 0
      ? [
          {
            group: t("palette.groupSmart"),
            icon: "Bookmark",
            title: t("palette.importantReview", { count: imp }),
            meta: "Bookmark",
            keywords: "on cau quan trong bookmark saved",
            action: () => hooksRef.onImportant && hooksRef.onImportant()
          }
        ]
      : []),
    {
      group: t("palette.groupWorkspace"),
      icon: "SquarePlus",
      title: t("palette.createDeck"),
      meta: "Alt+3",
      keywords: "tao bo de moi create import json deck",
      action: () => showTab("createScreen")
    },
    {
      group: t("palette.groupWorkspace"),
      icon: "WandSparkles",
      title: t("palette.openAi"),
      meta: "AI Studio",
      keywords: "ai prompt gemini chatgpt tao de studio",
      action: () => {
        showTab("createScreen");
        document.getElementById("openAiBtn")?.click();
      }
    },
    {
      group: t("palette.groupWorkspace"),
      icon: "Sparkles",
      title: t("palette.loadSamples"),
      meta: "Starter Decks",
      keywords: "bo de mau sample demo thpt toeic starter",
      action: () => hooksRef.onLoadSamples && hooksRef.onLoadSamples()
    },
    {
      group: t("palette.groupWorkspace"),
      icon: "Library",
      title: t("palette.openLibrary"),
      meta: "Alt+2",
      keywords: "thu vien library decks",
      action: () => showTab("libraryScreen")
    },
    {
      group: t("palette.groupWorkspace"),
      icon: "BarChart3",
      title: t("palette.openProfile"),
      meta: "Alt+4",
      keywords: "ho so ca nhan profile thong ke stats analytics",
      action: () => showTab("profileScreen")
    },
    {
      group: t("palette.groupSettings"),
      icon: currentTheme === "dark" ? "Sun" : "Moon",
      title: currentTheme === "dark" ? t("palette.switchThemeLight") : t("palette.switchThemeDark"),
      meta: "Theme",
      keywords: "giao dien sang toi dark light theme",
      action: () => {
        const cur = document.documentElement.dataset.theme || getState().theme || "dark";
        const next = cur === "dark" ? "light" : "dark";
        setTheme(next);
        toast(next === "dark" ? t("palette.themeSwitchedDark") : t("palette.themeSwitchedLight"), { duration: 1400 });
      }
    },
    {
      group: t("palette.groupSettings"),
      icon: "Globe",
      title: lang === "vi" ? t("palette.switchLangEn") : t("palette.switchLangVi"),
      meta: lang === "vi" ? "VI → EN" : "EN → VI",
      keywords: "ngon ngu language english tieng viet vietnamese i18n locale en vi",
      action: () => {
        const next = lang === "vi" ? "en" : "vi";
        setLanguage(next);
        toast(t("lang.switched", { lang: next === "en" ? "English" : "Tiếng Việt" }), { duration: 1500 });
      }
    },
    ...(pref !== "auto"
      ? [
          {
            group: t("palette.groupSettings"),
            icon: "Languages",
            title: t("palette.switchLangAuto"),
            meta: "Auto",
            keywords: "auto system language ngon ngu tu dong thiet bi",
            action: () => {
              const resolved = setLanguage("auto");
              toast(
                t("lang.switchedAuto", { lang: resolved === "en" ? "English" : "Tiếng Việt" }),
                { duration: 1500 }
              );
            }
          }
        ]
      : []),
    {
      group: t("palette.groupSettings"),
      icon: isSoundEnabled() ? "VolumeX" : "Volume2",
      title: isSoundEnabled() ? t("palette.toggleSoundOff") : t("palette.toggleSoundOn"),
      meta: "Audio",
      keywords: "am thanh sound mute audio",
      action: () => {
        const next = !isSoundEnabled();
        setSoundEnabled(next);
        const toggle = document.getElementById("soundToggle");
        if (toggle) toggle.checked = next;
        toast(next ? t("palette.soundEnabledToast") : t("palette.soundDisabledToast"), { duration: 1400 });
      }
    }
  ];

  actions.forEach((act) => {
    if (!q || act.title.toLowerCase().includes(q) || (act.keywords && act.keywords.includes(q))) {
      items.push(act);
    }
  });

  return items.slice(0, 16);
}

function renderList(query) {
  currentItems = buildItems(query);
  listEl.innerHTML = "";

  if (currentItems.length === 0) {
    listEl.innerHTML = `<div class="cmd-empty">${escapeHtml(t("palette.empty", { query }))}</div>`;
    return;
  }

  let lastGroup = "";
  currentItems.forEach((item, idx) => {
    if (item.group !== lastGroup) {
      lastGroup = item.group;
      const groupHeader = document.createElement("div");
      groupHeader.className = "cmd-group-label";
      groupHeader.textContent = item.group;
      listEl.appendChild(groupHeader);
    }

    const row = document.createElement("button");
    row.type = "button";
    row.className = `cmd-item ${idx === activeIndex ? "active" : ""}`;
    row.dataset.index = idx;

    const ic = document.createElement("span");
    ic.className = "cmd-item-ic";
    ic.innerHTML = iconSvg(item.icon, 18);

    const text = document.createElement("span");
    text.className = "cmd-item-title";
    text.textContent = item.title;

    const meta = document.createElement("span");
    meta.className = "cmd-item-meta";
    meta.textContent = item.meta || "";

    row.append(ic, text, meta);
    row.addEventListener("mouseenter", () => {
      activeIndex = idx;
      syncActiveItem();
    });
    row.addEventListener("click", () => {
      closeCommandPalette();
      item.action();
    });
    listEl.appendChild(row);
  });
}

function syncActiveItem() {
  listEl.querySelectorAll(".cmd-item").forEach((el) => {
    const idx = Number(el.dataset.index);
    const isAct = idx === activeIndex;
    el.classList.toggle("active", isAct);
    if (isAct) {
      el.scrollIntoView({ block: "nearest" });
    }
  });

  window.addEventListener("quitz:language", () => {
    syncModalText();
    if (modalEl?.classList.contains("open")) {
      renderList(inputEl?.value.trim() || "");
    }
  });
}

function syncModalText() {
  if (!modalEl) return;
  const dialog = modalEl.querySelector(".cmd-dialog");
  if (dialog) dialog.setAttribute("aria-label", t("palette.dialogAria"));
  if (inputEl) inputEl.placeholder = t("palette.placeholder");
  const moveEl = modalEl.querySelector("[data-cmd-move]");
  if (moveEl) moveEl.textContent = t("palette.footerMove");
  const selEl = modalEl.querySelector("[data-cmd-select]");
  if (selEl) selEl.textContent = t("palette.footerSelect");
  const closeEl = modalEl.querySelector("[data-cmd-close]");
  if (closeEl) closeEl.textContent = t("palette.footerClose");
}

