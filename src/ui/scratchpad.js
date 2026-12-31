// Digital Scratchpad Studio — giấy nháp điện tử đa màu sắc, lưới tọa độ, Undo & ghi chú tính toán.
import { iconSvg } from "./icons.js";
import { t } from "../i18n/index.js";

let modal = null;
let canvas = null;
let ctx = null;
let resizeObserver = null;
let isDrawing = false;
let mode = "draw"; // 'draw' | 'erase'
let currentStrokeColor = "#4F7CFF";
let currentLineWidth = 2.6;
let historyStack = [];

function getInkContrastColor() {
  return document.documentElement.dataset.theme === "light" ? "#0F172A" : "#F8FAFC";
}

const COLORS = [
  { color: "#4F7CFF", labelKey: "scratchpad.colorCobalt" },
  { color: "#06B6D4", labelKey: "scratchpad.colorCyan" },
  { color: "#10B981", labelKey: "scratchpad.colorEmerald" },
  { color: "#F59E0B", labelKey: "scratchpad.colorAmber" },
  { color: "#F43F5E", labelKey: "scratchpad.colorRose" },
  { color: "contrast", labelKey: "scratchpad.colorContrast" }
];

export function initScratchpad() {
  if (!modal) {
    createScratchpadModal();
    window.addEventListener("quitz:language", syncScratchpadLanguage);
  }
}

function syncScratchpadLanguage() {
  if (!modal) return;
  modal.querySelector(".scratchpad-sheet")?.setAttribute("aria-label", t("scratchpad.dialogAria"));
  const setBtn = (id, titleKey, labelKey) => {
    const btn = modal.querySelector(`#${id}`);
    if (!btn) return;
    btn.title = t(titleKey);
    const span = btn.querySelector("span");
    if (span) span.textContent = t(labelKey);
  };
  setBtn("spPenBtn", "scratchpad.penTitle", "scratchpad.penLabel");
  setBtn("spEraserBtn", "scratchpad.eraserTitle", "scratchpad.eraserLabel");
  setBtn("spUndoBtn", "scratchpad.undoTitle", "scratchpad.undoLabel");
  setBtn("spGridBtn", "scratchpad.gridTitle", "scratchpad.gridLabel");
  setBtn("spClearBtn", "scratchpad.clearTitle", "scratchpad.clearLabel");
  modal.querySelector("#spColorBar")?.setAttribute("aria-label", t("scratchpad.colorsAria"));
  modal.querySelector("#spCloseBtn")?.setAttribute("aria-label", t("common.close"));
  const notes = modal.querySelector("#spNotes");
  if (notes) {
    notes.setAttribute("aria-label", t("scratchpad.notesAria"));
    notes.placeholder = t("scratchpad.notesPlaceholder");
  }
  modal.querySelectorAll(".sp-color-dot").forEach((dot, idx) => {
    const c = COLORS[idx];
    if (!c) return;
    const lbl = t(c.labelKey);
    dot.setAttribute("aria-label", lbl);
    dot.title = lbl;
  });
}

export function openScratchpad() {
  if (!modal) initScratchpad();
  syncContrastSwatch();
  modal.classList.add("open");
  requestAnimationFrame(() => resizeCanvas());
}

export function closeScratchpad() {
  if (modal) modal.classList.remove("open");
}

function syncContrastSwatch() {
  if (!modal) return;
  const contrastBtn = modal.querySelector('.sp-color-dot[data-contrast="true"]');
  if (!contrastBtn) return;
  const col = getInkContrastColor();
  const prev = contrastBtn.dataset.color;
  contrastBtn.dataset.color = col;
  contrastBtn.style.setProperty("--dot-color", col);
  if (contrastBtn.classList.contains("active") || currentStrokeColor === prev) {
    currentStrokeColor = col;
  }
}

function createScratchpadModal() {
  modal = document.createElement("div");
  modal.id = "scratchpadModal";
  modal.className = "modal-overlay";

  const swatchesHtml = COLORS.map((c, idx) => {
    const isContrast = c.color === "contrast";
    const resolved = isContrast ? getInkContrastColor() : c.color;
    const lbl = t(c.labelKey);
    return `<button type="button" class="sp-color-dot ${idx === 0 ? "active" : ""}" data-color="${resolved}" ${isContrast ? 'data-contrast="true"' : ""} aria-label="${lbl}" title="${lbl}" style="--dot-color:${resolved}"></button>`;
  }).join("");

  modal.innerHTML = `
    <div class="modal sheet-modal wide scratchpad-sheet" role="dialog" aria-modal="true" aria-label="${t("scratchpad.dialogAria")}">
      <div class="modal-head sp-header">
        <div class="sp-controls-wrap">
          <div class="scratch-tools">
            <button type="button" class="tool-btn active" id="spPenBtn" title="${t("scratchpad.penTitle")}">${iconSvg("PenTool", 15)} <span>${t("scratchpad.penLabel")}</span></button>
            <button type="button" class="tool-btn" id="spEraserBtn" title="${t("scratchpad.eraserTitle")}">${iconSvg("Trash2", 15)} <span>${t("scratchpad.eraserLabel")}</span></button>
            <button type="button" class="tool-btn" id="spUndoBtn" title="${t("scratchpad.undoTitle")}">${iconSvg("Undo2", 15)} <span>${t("scratchpad.undoLabel")}</span></button>
            <button type="button" class="tool-btn active" id="spGridBtn" title="${t("scratchpad.gridTitle")}">${iconSvg("LayoutGrid", 15)} <span>${t("scratchpad.gridLabel")}</span></button>
            <button type="button" class="tool-btn danger" id="spClearBtn" title="${t("scratchpad.clearTitle")}">${iconSvg("RotateCw", 15)} <span>${t("scratchpad.clearLabel")}</span></button>
          </div>
          <div class="sp-color-bar" id="spColorBar" role="group" aria-label="${t("scratchpad.colorsAria")}">
            ${swatchesHtml}
          </div>
        </div>
        <button type="button" class="icon-btn" id="spCloseBtn" aria-label="${t("common.close")}">${iconSvg("X", 20)}</button>
      </div>
      <div class="scratch-canvas-wrap grid-bg" id="spCanvasWrap">
        <canvas id="spCanvas"></canvas>
      </div>
      <textarea id="spNotes" class="input scratch-notes" aria-label="${t("scratchpad.notesAria")}" placeholder="${t("scratchpad.notesPlaceholder")}"></textarea>
    </div>
  `;

  document.body.appendChild(modal);

  canvas = document.getElementById("spCanvas");
  ctx = canvas.getContext("2d", { desynchronized: true });

  document.getElementById("spCloseBtn").addEventListener("click", closeScratchpad);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeScratchpad();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal?.classList.contains("open")) {
      e.preventDefault();
      closeScratchpad();
    }
  });

  const penBtn = document.getElementById("spPenBtn");
  const eraserBtn = document.getElementById("spEraserBtn");
  const undoBtn = document.getElementById("spUndoBtn");
  const gridBtn = document.getElementById("spGridBtn");
  const clearBtn = document.getElementById("spClearBtn");
  const wrap = document.getElementById("spCanvasWrap");

  penBtn.addEventListener("click", () => {
    mode = "draw";
    penBtn.classList.add("active");
    eraserBtn.classList.remove("active");
  });

  eraserBtn.addEventListener("click", () => {
    mode = "erase";
    eraserBtn.classList.add("active");
    penBtn.classList.remove("active");
  });

  undoBtn.addEventListener("click", () => {
    if (historyStack.length > 0) {
      const prev = historyStack.pop();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.putImageData(prev, 0, 0);
      ctx.restore();
    } else {
      clearCanvasPixels();
    }
  });

  gridBtn.addEventListener("click", () => {
    const hasGrid = wrap.classList.toggle("grid-bg");
    gridBtn.classList.toggle("active", hasGrid);
  });

  clearBtn.addEventListener("click", () => {
    saveSnapshot();
    clearCanvasPixels();
  });

  document.getElementById("spColorBar").addEventListener("click", (e) => {
    const dot = e.target.closest(".sp-color-dot");
    if (!dot) return;
    currentStrokeColor = dot.dataset.color || "#4F7CFF";
    mode = "draw";
    penBtn.classList.add("active");
    eraserBtn.classList.remove("active");
    modal.querySelectorAll(".sp-color-dot").forEach((d) => d.classList.toggle("active", d === dot));
  });

  if (typeof ResizeObserver !== "undefined" && wrap) {
    resizeObserver = new ResizeObserver(() => {
      if (modal?.classList.contains("open")) resizeCanvas();
    });
    resizeObserver.observe(wrap);
  }

  setupDrawingEvents();
}

function clearCanvasPixels() {
  if (!canvas || !ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function saveSnapshot() {
  if (!canvas || !canvas.width || !canvas.height) return;
  try {
    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    historyStack.push(snap);
    if (historyStack.length > 20) historyStack.shift();
  } catch {}
}

function resizeCanvas() {
  if (!canvas) return;
  const wrap = canvas.parentElement;
  if (!wrap) return;

  const rect = wrap.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width === targetW && canvas.height === targetH) return;

  let backup = null;
  if (canvas.width > 0 && canvas.height > 0) {
    backup = document.createElement("canvas");
    backup.width = canvas.width;
    backup.height = canvas.height;
    backup.getContext("2d").drawImage(canvas, 0, 0);
  }

  canvas.width = targetW;
  canvas.height = targetH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (backup) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(backup, 0, 0);
    ctx.restore();
  }
}

function setupDrawingEvents() {
  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : null;
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const applyStrokeStyle = () => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (mode === "erase") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 22;
      ctx.fillStyle = "#000";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = currentStrokeColor;
      ctx.fillStyle = currentStrokeColor;
      ctx.lineWidth = currentLineWidth;
    }
  };

  const start = (e) => {
    if (e.type === "touchstart") e.preventDefault();
    saveSnapshot();
    isDrawing = true;
    const pos = getPos(e);
    applyStrokeStyle();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, (mode === "erase" ? 11 : currentLineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const pos = getPos(e);
    applyStrokeStyle();
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const stop = () => {
    isDrawing = false;
  };

  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", draw);
  window.addEventListener("mouseup", stop);

  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", draw, { passive: false });
  window.addEventListener("touchend", stop);
}
