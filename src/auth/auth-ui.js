// UI đăng nhập/đăng ký — modal + nút trên topbar & desktop sidebar.
import {
  friendlyAuthError,
  isAuthAvailable,
  logOut,
  resolveRedirectResult,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail
} from "./auth.js";
import { getState, subscribe } from "../core/store.js";
import { loadUserQuizzes } from "../core/storage/cloud.js";
import { mergeCloudQuizzes } from "../core/store.js";
import { toast, toastError, toastSuccess } from "../ui/toast.js";
import { iconSvg } from "../ui/icons.js";
import { showTab } from "../ui/router.js";
import { t } from "../i18n/index.js";

let mode = "login"; // 'login' | 'signup'

export function initAuthUI() {
  const modal = document.getElementById("authModal");
  const authBtn = document.getElementById("authBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const profileAuthBtn = document.getElementById("profileAuthBtn");
  const sidebarUserBtn = document.getElementById("sidebarUserBtn");

  // Luôn gắn nút đóng / backdrop / phím Escape để modal KHÔNG BAO GIỜ bị kẹt mở
  document.getElementById("authClose")?.addEventListener("click", closeAuthModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeAuthModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal?.classList.contains("open")) {
      closeAuthModal();
    }
  });

  if (!isAuthAvailable()) {
    // Chưa cấu hình Firebase: ẩn các nút đăng nhập cloud, nhưng sidebar user card dẫn tới Hồ sơ
    if (authBtn) authBtn.hidden = true;
    if (logoutBtn) logoutBtn.hidden = true;
    if (profileAuthBtn) profileAuthBtn.hidden = true;
    sidebarUserBtn?.addEventListener("click", () => showTab("profileScreen"));
    subscribe("language", () => {
      renderUser(getState().user);
      syncAuthModalLabels();
    });
    renderUser(null);
    return;
  }

  if (authBtn) authBtn.hidden = false;

  const handleUserAction = () => {
    if (getState().user) {
      showTab("profileScreen");
      return;
    }
    openAuthModal();
  };

  authBtn?.addEventListener("click", handleUserAction);
  sidebarUserBtn?.addEventListener("click", handleUserAction);
  profileAuthBtn?.addEventListener("click", openAuthModal);

  logoutBtn?.addEventListener("click", async () => {
    await logOut();
    toast(t("auth.logoutToast"), { type: "info" });
  });

  document.getElementById("tabLogin")?.addEventListener("click", () => setMode("login"));
  document.getElementById("tabSignup")?.addEventListener("click", () => setMode("signup"));

  // Hiện / ẩn mật khẩu
  const pwToggle = document.getElementById("pwToggle");
  const pwInput = document.getElementById("authPassword");
  pwToggle?.addEventListener("click", () => {
    const show = pwInput.type === "password";
    pwInput.type = show ? "text" : "password";
    pwToggle.setAttribute("aria-pressed", String(show));
    pwToggle.setAttribute("aria-label", show ? t("auth.pwHideAria") : t("auth.pwShowAria"));
    pwToggle.innerHTML = iconSvg(show ? "EyeOff" : "Eye", 18);
    pwInput.focus();
  });

  document.getElementById("authForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;
    if (!email || !password) {
      showAuthError(t("auth.missingFields"));
      return;
    }
    setSubmitting(true);
    try {
      if (mode === "signup") {
        await signUpWithEmail(email, password);
        toastSuccess(t("auth.signupSuccess"));
      } else {
        await signInWithEmail(email, password);
        toastSuccess(t("auth.loginSuccess"));
      }
      closeAuthModal();
    } catch (err) {
      showAuthError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  });

  document.getElementById("googleBtn")?.addEventListener("click", async () => {
    setSubmitting(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        toastSuccess(t("auth.googleSuccess"));
        closeAuthModal();
      } else {
        // Đang điều hướng sang Google (redirect); giữ nút ở trạng thái chờ
        toast(t("auth.googleRedirect"), { type: "info", duration: 2500 });
      }
    } catch (err) {
      showAuthError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  });

  // Hoàn tất đăng nhập Google bằng redirect nếu trang vừa quay về từ Firebase
  resolveRedirectResult()
    .then((user) => {
      if (user) toastSuccess(t("auth.googleSuccess"));
    })
    .catch((err) => {
      openAuthModal();
      showAuthError(friendlyAuthError(err));
    });

  // Cập nhật header + sidebar + thẻ profile theo trạng thái user & ngôn ngữ
  subscribe("user", (user) => renderUser(user));
  subscribe("language", () => {
    renderUser(getState().user);
    syncAuthModalLabels();
  });
  renderUser(getState().user);
}

function syncAuthModalLabels() {
  const titleEl = document.getElementById("authTitle");
  const subEl = document.getElementById("authSubmit");
  const pwToggle = document.getElementById("pwToggle");
  const pwInput = document.getElementById("authPassword");
  if (titleEl) titleEl.textContent = mode === "login" ? t("auth.loginTitle") : t("auth.signupTitle");
  if (subEl && !subEl.disabled) {
    subEl.textContent = mode === "login" ? t("auth.submitLogin") : t("auth.submitSignup");
  }
  if (pwToggle && pwInput) {
    pwToggle.setAttribute("aria-label", pwInput.type === "text" ? t("auth.pwHideAria") : t("auth.pwShowAria"));
  }
}

export function openAuthModal() {
  clearAuthError();
  document.getElementById("authModal")?.classList.add("open");
  setTimeout(() => document.getElementById("authEmail")?.focus(), 60);
}

function closeAuthModal() {
  document.getElementById("authModal")?.classList.remove("open");
}

function setMode(newMode) {
  mode = newMode;
  document.getElementById("tabLogin")?.classList.toggle("active", mode === "login");
  document.getElementById("tabSignup")?.classList.toggle("active", mode === "signup");
  document.getElementById("authTitle").textContent = mode === "login" ? t("auth.loginTitle") : t("auth.signupTitle");
  document.getElementById("authSubmit").textContent = mode === "login" ? t("auth.submitLogin") : t("auth.submitSignup");
  document.getElementById("authPassword").autocomplete =
    mode === "login" ? "current-password" : "new-password";
  clearAuthError();
}

function showAuthError(msg) {
  const el = document.getElementById("authError");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
}

function clearAuthError() {
  const el = document.getElementById("authError");
  if (el) el.hidden = true;
}

function setSubmitting(busy) {
  const sub = document.getElementById("authSubmit");
  const gBtn = document.getElementById("googleBtn");
  if (sub) {
    sub.disabled = busy;
    sub.classList.toggle("is-loading", busy);
    sub.textContent = busy ? t("auth.submitting") : mode === "login" ? t("auth.submitLogin") : t("auth.submitSignup");
  }
  if (gBtn) gBtn.disabled = busy;
}

function renderUser(user) {
  const authBtn = document.getElementById("authBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const avatar = document.getElementById("profileAvatar");
  const nameEl = document.getElementById("profileName");
  const emailEl = document.getElementById("profileEmail");
  const profileAuthBtn = document.getElementById("profileAuthBtn");

  const sidebarAvatar = document.getElementById("sidebarAvatar");
  const sidebarUserName = document.getElementById("sidebarUserName");
  const sidebarUserSub = document.getElementById("sidebarUserSub");

  if (user) {
    const name = user.displayName || (user.email ? user.email.split("@")[0] : t("auth.defaultUser"));
    const initial = name.charAt(0).toUpperCase();
    if (authBtn) {
      authBtn.hidden = false;
      authBtn.innerHTML = `<span class="avatar-letter">${initial}</span>`;
      authBtn.setAttribute("aria-label", t("auth.accountAria", { name }));
    }
    if (avatar) avatar.textContent = initial;
    if (nameEl) nameEl.textContent = name;
    if (emailEl) emailEl.textContent = user.email || t("profile.cloudLoggedIn");
    if (profileAuthBtn) profileAuthBtn.hidden = true;
    if (logoutBtn) logoutBtn.hidden = false;

    if (sidebarAvatar) sidebarAvatar.textContent = initial;
    if (sidebarUserName) sidebarUserName.textContent = name;
    if (sidebarUserSub) sidebarUserSub.textContent = t("sidebar.syncedSub");
  } else {
    if (authBtn) {
      authBtn.hidden = !isAuthAvailable();
      authBtn.innerHTML = iconSvg("User", 18);
      authBtn.setAttribute("aria-label", t("header.authAria"));
    }
    if (avatar) avatar.innerHTML = iconSvg("User", 22);
    if (nameEl) nameEl.textContent = t("profile.guestName");
    if (emailEl) emailEl.textContent = t("profile.guestEmailLocal");
    if (profileAuthBtn) profileAuthBtn.hidden = !isAuthAvailable();
    if (logoutBtn) logoutBtn.hidden = true;

    if (sidebarAvatar) sidebarAvatar.innerHTML = iconSvg("User", 16);
    if (sidebarUserName) sidebarUserName.textContent = t("common.guest");
    if (sidebarUserSub) sidebarUserSub.textContent = t("sidebar.guestSub");
  }
}

/** Đồng bộ quiz cloud sau khi đăng nhập */
export async function syncAfterLogin(user) {
  if (!user) return;
  try {
    const cloudQuizzes = await loadUserQuizzes(user.uid);
    if (cloudQuizzes.length > 0) {
      mergeCloudQuizzes(cloudQuizzes);
      toast(t("auth.cloudSyncLoaded", { count: cloudQuizzes.length }), { type: "success" });
    }
  } catch (e) {
    toastError(t("auth.cloudSyncError", { msg: e.message }));
  }
}
