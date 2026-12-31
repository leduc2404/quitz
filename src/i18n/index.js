// Lightweight, zero-dependency i18n engine for Quitz Studio.
//
// How to customize or add a new language:
// 1. Copy src/i18n/locales/en.js to src/i18n/locales/<code>.js and translate values.
// 2. Import it below and add it to LOCALES (or call registerLanguagePack(code, pack)).
// 3. Optionally add translated AI prompts in src/i18n/prompts/<code>.js.
//
// To override just a few strings without cloning a full pack:
//   registerLanguagePack("en", { home: { greetMorning: "Good morning, champ!" } });

import vi from "./locales/vi.js";
import en from "./locales/en.js";
import { EN_PROMPTS } from "./prompts/en.js";
import { getLanguagePref, saveLanguagePref } from "../core/storage/local.js";
import { setLanguageState } from "../core/store.js";

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export const DEFAULT_LANGUAGE = "vi";

const LOCALES = { vi, en };
const PROMPT_PACKS = { en: EN_PROMPTS };

// Cache initial Vietnamese AI prompt texts directly from index.html so we never duplicate them.
let viPromptsCache = null;

const PROMPT_BOX_IDS = {
  master: "promptBoxMaster",
  thpt2026: "promptBoxThpt",
  tn_ngan: "promptBoxTnNgan",
  tn_ngan_tuluan: "promptBoxTnNganTuLuan",
  tienganh: "promptBoxTiengAnh",
  tracnghiem: "promptBox",
  flashcard: "promptBoxFlashcard"
};

let currentPref = DEFAULT_LANGUAGE; // 'vi' | 'en' | 'auto' | custom code
let currentLang = DEFAULT_LANGUAGE; // resolved pack key in LOCALES
let initialized = false;

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function deepMerge(target, source) {
  const out = { ...target };
  for (const [k, v] of Object.entries(source || {})) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function lookup(obj, path) {
  if (!obj || !path) return undefined;
  const parts = String(path).split(".");
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object" || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function interpolate(str, params, escapeParams = false) {
  if (typeof str !== "string" || !params) return str;
  return str.replace(/\{(\w+)\}/g, (match, name) => {
    if (!(name in params)) return match;
    const raw = params[name] ?? "";
    return escapeParams ? escapeHtml(String(raw)) : String(raw);
  });
}

/**
 * List registered language packs for dropdowns / selectors.
 */
export function getAvailableLanguages() {
  return Object.entries(LOCALES).map(([code, pack]) => ({
    code,
    label: pack?.meta?.label || code.toUpperCase(),
    shortLabel: pack?.meta?.shortLabel || code.toUpperCase(),
    nativeName: pack?.meta?.nativeName || pack?.meta?.label || code,
    locale: pack?.meta?.locale || code
  }));
}

/**
 * Register a new language pack or merge custom string overrides into an existing pack.
 */
export function registerLanguagePack(code, pack, prompts = null) {
  const normalized = String(code || "").trim().toLowerCase();
  if (!normalized || !isPlainObject(pack)) return;
  LOCALES[normalized] = LOCALES[normalized] ? deepMerge(LOCALES[normalized], pack) : pack;
  if (prompts && isPlainObject(prompts)) {
    PROMPT_PACKS[normalized] = { ...(PROMPT_PACKS[normalized] || {}), ...prompts };
  }
}

/**
 * Resolve stored preference ('auto' | 'vi' | 'en' | custom) to an available pack key.
 */
export function resolveLanguage(pref = DEFAULT_LANGUAGE) {
  const normalized = String(pref || "").trim().toLowerCase();
  if (normalized && normalized !== "auto" && LOCALES[normalized]) {
    return normalized;
  }
  if (normalized === "auto" && typeof navigator !== "undefined") {
    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language || ""];
    for (const raw of candidates) {
      const code = String(raw || "").trim().toLowerCase();
      if (LOCALES[code]) return code;
      const base = code.split("-")[0];
      if (LOCALES[base]) return base;
    }
    return LOCALES.en ? "en" : DEFAULT_LANGUAGE;
  }
  return LOCALES[DEFAULT_LANGUAGE] ? DEFAULT_LANGUAGE : Object.keys(LOCALES)[0];
}

export function getLanguagePreference() {
  return currentPref;
}

export function getLanguage() {
  return currentLang;
}

export function getLocale() {
  return LOCALES[currentLang]?.meta?.locale || (currentLang === "en" ? "en-US" : "vi-VN");
}

/**
 * Translate a dot-path key with optional {param} interpolation.
 * Falls back to default pack (vi), then en, then the key itself.
 */
export function t(key, params = null) {
  let val = lookup(LOCALES[currentLang], key);
  if (val === undefined) val = lookup(LOCALES[DEFAULT_LANGUAGE], key);
  if (val === undefined) val = lookup(LOCALES.en, key);
  if (typeof val !== "string") return val !== undefined ? String(val) : key;
  return interpolate(val, params, false);
}

/**
 * Same as t(), but HTML-escapes interpolated parameter values for safe innerHTML usage.
 */
export function tHtml(key, params = null) {
  let val = lookup(LOCALES[currentLang], key);
  if (val === undefined) val = lookup(LOCALES[DEFAULT_LANGUAGE], key);
  if (val === undefined) val = lookup(LOCALES.en, key);
  if (typeof val !== "string") return val !== undefined ? escapeHtml(String(val)) : escapeHtml(key);
  return interpolate(val, params, true);
}

/**
 * Format exam part labels like "Phần I" -> "Part I" when English is active.
 */
export function localizePartLabel(part) {
  const raw = String(part || "");
  if (!raw) return "";
  if (currentLang === "en") {
    return raw.replace(/^Phần\s+/i, "Part ");
  }
  return raw;
}

/**
 * Translate known system status strings stored inside QuizEngine sessions/attempts.
 */
export function localizeSystemAnswer(value) {
  const raw = value == null ? "" : String(value).trim();
  if (!raw) return t("quiz.unanswered");
  const map = {
    "Chưa trả lời": "quiz.unanswered",
    "Unanswered": "quiz.unanswered",
    "Đã thuộc": "quiz.mastered",
    "Mastered": "quiz.mastered",
    "Chưa thuộc": "quiz.notMastered",
    "Needs review": "quiz.notMastered",
    "Chưa thuộc (Flashcard 3D)": "quiz.notMasteredFlashcard",
    "Needs review (3D Flashcard)": "quiz.notMasteredFlashcard",
    "Tự đánh giá: Chưa nhớ / Cần ôn lại": "quiz.selfRatedNeedsReview",
    "Self-rated: Needs review": "quiz.selfRatedNeedsReview",
    "Đã làm": "quiz.dockAnswered",
    "Answered": "quiz.dockAnswered",
    "Chưa làm": "quiz.legendUnanswered"
  };
  return map[raw] ? t(map[raw]) : value;
}

/**
 * Apply declarative data-i18n* attributes within a DOM subtree.
 */
export function applyI18nToDom(root = document) {
  if (!root || typeof root.querySelectorAll !== "function") return;

  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });

  root.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key);
  });

  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  });

  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.setAttribute("title", t(key));
  });

  root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key));
  });
}

function cacheViPrompts() {
  if (viPromptsCache || typeof document === "undefined") return;
  const cache = {};
  let foundAny = false;
  for (const [key, id] of Object.entries(PROMPT_BOX_IDS)) {
    const el = document.getElementById(id);
    if (el) {
      cache[key] = el.textContent;
      foundAny = true;
    }
  }
  if (foundAny) viPromptsCache = cache;
}

function syncAiPrompts() {
  if (typeof document === "undefined") return;
  cacheViPrompts();
  const pack = PROMPT_PACKS[currentLang] || viPromptsCache;
  if (!pack) return;
  for (const [key, id] of Object.entries(PROMPT_BOX_IDS)) {
    const el = document.getElementById(id);
    const text = pack[key] ?? viPromptsCache?.[key];
    if (el && typeof text === "string") {
      el.textContent = text;
    }
  }
}

function syncDocumentMeta() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = currentLang;
  document.documentElement.dataset.lang = currentLang;
  document.documentElement.dataset.langPref = currentPref;

  const title = t("meta.title");
  if (title && title !== "meta.title") {
    document.title = title;
  }
  const desc = document.querySelector('meta[name="description"]');
  const descText = t("meta.description");
  if (desc && descText && descText !== "meta.description") {
    desc.setAttribute("content", descText);
  }
}

export function syncLanguageControls() {
  if (typeof document === "undefined") return;

  // Profile settings segmented control (Auto | Tiếng Việt | English)
  document.querySelectorAll("#langSeg .seg-btn").forEach((btn) => {
    const active = btn.dataset.lang === currentPref;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  // Compact header toggle button (mobile)
  const headerBtn = document.getElementById("headerLangBtn");
  if (headerBtn) {
    const shortCode = LOCALES[currentLang]?.meta?.shortLabel || currentLang.toUpperCase();
    const labelEl = headerBtn.querySelector(".lang-chip-code");
    if (labelEl) labelEl.textContent = shortCode;
    else headerBtn.textContent = shortCode;
    headerBtn.setAttribute("aria-label", t("header.langAria"));
    headerBtn.setAttribute("title", t("header.langTitle"));
  }

  // Sidebar quick language toggle (desktop)
  document.querySelectorAll("#sidebarLangSeg .sqt-lang-opt").forEach((btn) => {
    const active = btn.dataset.lang === currentLang;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  // Auto hint inside Profile setting row
  const hintEl = document.getElementById("langSettingHint");
  if (hintEl) {
    if (currentPref === "auto") {
      hintEl.hidden = false;
      hintEl.textContent = t("lang.autoHint", {
        lang: LOCALES[currentLang]?.meta?.nativeName || currentLang.toUpperCase()
      });
    } else {
      hintEl.hidden = true;
    }
  }
}

function applyAll() {
  syncDocumentMeta();
  applyI18nToDom(document);
  syncAiPrompts();
  syncLanguageControls();
}

/**
 * Change language preference ('vi' | 'en' | 'auto' | custom) and hot-update the entire UI.
 */
export function setLanguage(pref, { persist = true, silent = false } = {}) {
  const normalized = String(pref || "").trim().toLowerCase();
  const validPref =
    normalized === "auto" || LOCALES[normalized] ? normalized : DEFAULT_LANGUAGE;

  currentPref = validPref;
  currentLang = resolveLanguage(validPref);

  if (persist) {
    saveLanguagePref(currentPref);
  }

  applyAll();
  setLanguageState({ pref: currentPref, lang: currentLang });

  if (!silent && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("quitz:language", {
        detail: { pref: currentPref, lang: currentLang }
      })
    );
  }
  return currentLang;
}

/**
 * Toggle quickly between Vietnamese and English (used by header/sidebar shortcuts).
 */
export function toggleLanguage() {
  const next = currentLang === "vi" ? "en" : "vi";
  return setLanguage(next);
}

/**
 * Initialize i18n once at app startup before rendering views.
 */
export function initI18n({ onToast } = {}) {
  const saved = getLanguagePref();
  currentPref = saved === "auto" || LOCALES[saved] ? saved : DEFAULT_LANGUAGE;
  currentLang = resolveLanguage(currentPref);
  cacheViPrompts();
  applyAll();
  setLanguageState({ pref: currentPref, lang: currentLang });

  if (initialized || typeof document === "undefined") return currentLang;
  initialized = true;

  const notify = (pref) => {
    if (!onToast) return;
    const nativeName = LOCALES[currentLang]?.meta?.nativeName || currentLang.toUpperCase();
    onToast(
      pref === "auto"
        ? t("lang.switchedAuto", { lang: nativeName })
        : t("lang.switched", { lang: nativeName }),
      { duration: 1500 }
    );
  };

  // Bind Profile language segmented buttons (Auto | Tiếng Việt | English)
  document.querySelectorAll("#langSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextPref = btn.dataset.lang;
      if (nextPref && nextPref !== currentPref) {
        setLanguage(nextPref);
        notify(nextPref);
      }
    });
  });

  // Bind mobile header quick VI/EN pill
  document.getElementById("headerLangBtn")?.addEventListener("click", () => {
    const next = toggleLanguage();
    notify(next);
  });

  // Bind desktop sidebar quick VI | EN toggle
  document.querySelectorAll("#sidebarLangSeg .sqt-lang-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextLang = btn.dataset.lang;
      if (nextLang && (nextLang !== currentLang || currentPref === "auto")) {
        setLanguage(nextLang);
        notify(nextLang);
      }
    });
  });

  // Live-follow OS/browser language change when user chooses "Auto"
  if (typeof window !== "undefined") {
    window.addEventListener("languagechange", () => {
      if (currentPref === "auto") {
        setLanguage("auto", { persist: false });
      }
    });
  }

  return currentLang;
}
