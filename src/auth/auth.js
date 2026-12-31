// Auth service — bọc Firebase Auth, map lỗi sang tiếng Việt.
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  setPersistence,
  browserLocalPersistence,
  signOut
} from "firebase/auth";
import { auth } from "../config/firebase.js";
import { isCloudAvailable } from "../core/storage/cloud.js";
import { setUser } from "../core/store.js";
import { t } from "../i18n/index.js";

// Giữ phiên đăng nhập bền vững (không mất khi tải lại / đóng mở tab)
if (auth) {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn("[Quitz] Không đặt được persistence:", err?.code);
  });
}

export function isAuthAvailable() {
  return isCloudAvailable();
}

export function watchAuth(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (fbUser) => {
    const user = fbUser
      ? {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          photoURL: fbUser.photoURL
        }
      : null;
    setUser(user);
    callback(user);
  });
}

export async function signUpWithEmail(email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function signInWithEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

// Các lỗi popup mà ở đó nên chuyển sang luồng redirect (mobile, in-app browser, popup bị chặn)
const POPUP_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/internal-error",
  "auth/web-storage-unsupported",
  "auth/operation-not-supported-in-this-environment"
]);

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    if (POPUP_FALLBACK_CODES.has(err?.code)) {
      // Redirect sẽ điều hướng cả trang; kết quả được xử lý khi tải lại (resolveRedirectResult)
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

// Gọi khi khởi động để hoàn tất đăng nhập Google bằng redirect (nếu có)
export async function resolveRedirectResult() {
  if (!auth) return null;
  const cred = await getRedirectResult(auth);
  return cred?.user || null;
}

export async function logOut() {
  await signOut(auth);
}

export function friendlyAuthError(err) {
  const map = {
    "auth/invalid-email": "auth.errInvalidEmail",
    "auth/user-not-found": "auth.errUserNotFound",
    "auth/wrong-password": "auth.errWrongPassword",
    "auth/invalid-credential": "auth.errInvalidCredential",
    "auth/email-already-in-use": "auth.errEmailInUse",
    "auth/weak-password": "auth.errWeakPassword",
    "auth/too-many-requests": "auth.errTooManyRequests",
    "auth/network-request-failed": "auth.errNetwork",
    "auth/popup-closed-by-user": "auth.errPopupClosed",
    "auth/operation-not-allowed": "auth.errOpNotAllowed",
    "auth/unauthorized-domain": "auth.errUnauthorizedDomain",
    "auth/popup-blocked": "auth.errPopupBlocked",
    "auth/web-storage-unsupported": "auth.errWebStorage",
    "auth/operation-not-supported-in-this-environment": "auth.errOpNotSupported"
  };
  if (map[err?.code]) return t(map[err.code]);
  return t("auth.errGeneric", { detail: err?.code || err?.message || t("auth.errUnknown") });
}
