// Bottom sheet "..." — menu tùy chọn dạng trượt từ dưới lên (mobile) & dialog gọn trên desktop.
import { iconSvg } from "./icons.js";
import { t } from "../i18n/index.js";

let sheetEl = null;

function ensureSheet() {
  if (sheetEl) return sheetEl;
  sheetEl = document.createElement("div");
  sheetEl.className = "sheet-overlay";
  sheetEl.innerHTML = `
    <div class="sheet" role="menu" aria-label="${t("sheet.menuAria")}">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <div class="sheet-title"></div>
        <button type="button" class="icon-btn sheet-close" aria-label="${t("sheet.closeAria")}">${iconSvg("X", 18)}</button>
      </div>
      <div class="sheet-actions"></div>
    </div>`;
  document.body.appendChild(sheetEl);
  window.addEventListener("quitz:language", () => {
    sheetEl?.querySelector(".sheet")?.setAttribute("aria-label", t("sheet.menuAria"));
    sheetEl?.querySelector(".sheet-close")?.setAttribute("aria-label", t("sheet.closeAria"));
  });
  sheetEl.addEventListener("click", (e) => {
    if (e.target === sheetEl) hideSheet();
  });
  sheetEl.querySelector(".sheet-close")?.addEventListener("click", hideSheet);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && sheetEl?.classList.contains("open")) {
      e.preventDefault();
      hideSheet();
    }
  });
  return sheetEl;
}

export function hideSheet() {
  if (sheetEl) sheetEl.classList.remove("open");
}

/**
 * Mở bottom sheet.
 * @param {string} title
 * @param {Array<{icon:string,label:string,danger?:boolean,onClick:Function}>} actions
 */
export function showSheet(title, actions) {
  const sheet = ensureSheet();
  sheet.querySelector(".sheet-title").textContent = title;
  const wrap = sheet.querySelector(".sheet-actions");
  wrap.innerHTML = "";
  for (const action of actions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sheet-item" + (action.danger ? " danger" : "");
    btn.innerHTML = `${iconSvg(action.icon, 20)}<span></span>`;
    btn.querySelector("span").textContent = action.label;
    btn.addEventListener("click", () => {
      hideSheet();
      action.onClick();
    });
    wrap.appendChild(btn);
  }
  requestAnimationFrame(() => sheet.classList.add("open"));
}
