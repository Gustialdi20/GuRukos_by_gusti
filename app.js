// ============================================================================
// GuRu Kos — BY GUSTI ALDI ROMADHONI
// app.js — 1 Database Cloud Terpadu (Firebase Firestore / Fallback Sinkron Lokal)
// ============================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ----------------------------------------------------------------------------
// 1. KONFIGURASI CLOUD DATABASE (FIREBASE FIRESTORE)
// Ganti objek di bawah ini dengan konfigurasi Firebase Project Anda agar
// 100% sinkron real-time lintas Laptop & HP dari mana saja.
// Selama belum diisi, aplikasi otomatis berjalan menggunakan Sinkronisasi Lokal
// & siap langsung aktif ke Cloud begitu kredensial diisi.
// ----------------------------------------------------------------------------
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC6og_uRhOA3I8CCTuLb-IbcOrkg4yN1bk",
  authDomain: "guru-kost-cloud.firebaseapp.com",
  projectId: "guru-kost-cloud",
  storageBucket: "guru-kost-cloud.firebasestorage.app",
  messagingSenderId: "585322684575",
  appId: "1:585322684575:web:f7b900d505e8a068fa42aa",
  measurementId: "G-YQGSF3GLE4"
};

const IS_CLOUD_CONFIGURED = Boolean(
  FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId
);

let db = null;
let unsubscribeSnapshot = null;

if (IS_CLOUD_CONFIGURED) {
  try {
    const firebaseApp = initializeApp(FIREBASE_CONFIG);
    db = getFirestore(firebaseApp);
  } catch (err) {
    console.error("Gagal inisialisasi Firebase:", err);
  }
}

// ----------------------------------------------------------------------------
// 2. DATA DEFAULT & STATE APLIKASI
// ----------------------------------------------------------------------------
const CATEGORY_META = {
  makan: { label: "Makan & Minum", icon: "🍛", color: "#009E60" },
  tagihan: { label: "Tagihan Kost & WiFi", icon: "🏠", color: "#0D9488" },
  harian: { label: "Kebutuhan Harian & Laundry", icon: "🧺", color: "#0284C7" },
  tabungan: { label: "Dana Darurat", icon: "💰", color: "#F59E0B" },
  hiburan: { label: "Jajan & Hiburan", icon: "🧋", color: "#EC4899" },
  lainlain: { label: "Lain-lain", icon: "📦", color: "#64748B" }
};

const HEMAT_TIPS = [
  "💡 Masak nasi di rice cooker kamar lalu beli sayur + lauk di warteg bisa menghemat hingga Rp 300.000 sebulan!",
  "💧 Isi ulang galon air minum di depot sekitar kost jauh lebih hemat dibanding beli air mineral botol setiap hari.",
  "🧺 Kumpulkan cucian hingga 3–4 kg sebelum ke laundry kiloan agar tidak kena tarif minimum.",
  "📶 Patungan WiFi kamar sebelah bisa memangkas biaya internet bulanan hingga 50%.",
  "🛡️ Aktifkan Mode Tanggal Tua saat sisa hari kiriman tinggal 7 hari lagi agar 20% saldo tetap aman."
];

function createDefaultUserData(profile = {}) {
  return {
    profile: {
      name: profile.name || "Gusti Aldi",
      email: profile.email || "gusti.aldi@gurukos.id",
      passwordHash: profile.passwordHash || "",
      kost: profile.kost || "Kost Melati • Kamar B-04",
      campus: profile.campus || "Universitas Negeri"
    },
    settings: {
      daysRemaining: 30,
      tanggalTuaMode: false,
      hideBalance: false
    },
    wallets: [
      { id: "w-cash", name: "Dompet Tunai", type: "cash", balance: 0 },
      { id: "w-bank", name: "Rekening Kost", type: "bank", balance: 0 },
      { id: "w-ewallet", name: "E-Wallet / QRIS", type: "ewallet", balance: 0 }
    ],
    budgets: {
      makan: 900000,
      tagihan: 850000,
      harian: 250000,
      tabungan: 200000,
      hiburan: 150000,
      lainlain: 150000
    },
    quickPresets: [
      { id: "qp-1", icon: "🍛", label: "Makan Warteg", amount: 15000, category: "makan" },
      { id: "qp-2", icon: "🧋", label: "Kopi / Es Teh", amount: 8000, category: "hiburan" },
      { id: "qp-3", icon: "💧", label: "Isi Galon", amount: 6000, category: "harian" },
      { id: "qp-4", icon: "🧺", label: "Laundry", amount: 20000, category: "harian" },
      { id: "qp-5", icon: "🛵", label: "Bensin / Ojek", amount: 15000, category: "lainlain" }
    ],
    bills: [
      { id: "b-1", icon: "🏠", title: "Sewa Kamar Kost", amount: 850000, due: "Tgl 25 Tiap Bulan", category: "tagihan", paid: false },
      { id: "b-2", icon: "📶", title: "Patungan WiFi Kost", amount: 75000, due: "Tgl 10 Tiap Bulan", category: "tagihan", paid: false },
      { id: "b-3", icon: "⚡", title: "Token Listrik Kamar", amount: 50000, due: "Sesuai Pemakaian", category: "tagihan", paid: false }
    ],
    transactions: [],
    updatedAt: Date.now()
  };
}

let isRegisterMode = false;
let currentUserKey = null;
let appState = createDefaultUserData();
let currentTab = "beranda";
let currentTxFilter = "all";
let currentTxType = "expense";
let currentMutationFilter = "all";
let selectedChartCategory = null;
let quickPresetEditMode = false;
let billEditMode = false;
let currentTipIdx = 0;
let lastGeneratedPdfBlobUrl = null;

// ----------------------------------------------------------------------------
// 3. UTILITAS FORMAT, HASHING & TOAST
// ----------------------------------------------------------------------------
function formatRupiah(num) {
  const n = Math.round(Number(num) || 0);
  return "Rp " + n.toLocaleString("id-ID");
}

function normalizeUserKey(emailOrUsername) {
  return String(emailOrUsername || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]/g, "_");
}

async function hashPasswordSHA256(plainText) {
  const encoder = new TextEncoder();
  const data = encoder.encode("gurukos_salt_2026::" + plainText);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const styles = {
    success: "bg-navy-900 text-white border-emerald-400/50",
    error: "bg-rose-600 text-white border-rose-300/50",
    warning: "bg-amber-500 text-navy-900 border-amber-200"
  };

  const toast = document.createElement("div");
  toast.className = `px-4 py-2.5 rounded-2xl border shadow-lg text-xs font-extrabold flex items-center justify-between gap-2 transition-all duration-300 ${styles[type] || styles.success}`;
  toast.innerHTML = `<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-8px)";
    setTimeout(() => toast.remove(), 300);
  }, 2800);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

// ----------------------------------------------------------------------------
// 4. SINKRONISASI 1 DATABASE CLOUD (FIRESTORE + LOCAL MIRROR)
// ----------------------------------------------------------------------------
function updateDbStatusUI(status, labelText) {
  const badge = document.getElementById("db-status-badge");
  const dot = document.getElementById("db-status-dot");
  const text = document.getElementById("db-status-text");

  const headerDot = document.getElementById("header-sync-dot");
  const headerLabel = document.getElementById("header-sync-label");
  const accountBadge = document.getElementById("cloud-sync-badge");
  const accountSub = document.getElementById("cloud-sync-subtitle");

  if (text) text.textContent = labelText;

  if (status === "connected") {
    if (badge) badge.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200";
    if (dot) dot.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
    if (headerDot) headerDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-400";
    if (headerLabel) headerLabel.textContent = "Cloud Live";
    if (accountBadge) accountBadge.textContent = "Cloud Live";
    if (accountSub) accountSub.textContent = "Terhubung 1 Database Cloud (Laptop & HP)";
  } else if (status === "syncing") {
    if (dot) dot.className = "w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping";
    if (headerDot) headerDot.className = "w-1.5 h-1.5 rounded-full bg-gold-400 animate-ping";
    if (headerLabel) headerLabel.textContent = "Sync...";
  } else {
    if (badge) badge.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-50 text-teal-700 border border-teal-200";
    if (dot) dot.className = "w-1.5 h-1.5 rounded-full bg-teal-500";
    if (headerDot) headerDot.className = "w-1.5 h-1.5 rounded-full bg-gold-400";
    if (headerLabel) headerLabel.textContent = "Lokal Sync";
    if (accountBadge) accountBadge.textContent = "Mode Lokal";
    if (accountSub) accountSub.textContent = "Siap dihubungkan ke Firebase Cloud (Laptop & HP)";
  }
}

function getLocalStorageKey(userKey) {
  return `gurukos_db_v1_${userKey}`;
}

async function fetchUserRecord(userKey) {
  if (db) {
    try {
      const snap = await getDoc(doc(db, "gurukos_users", userKey));
      if (snap.exists()) {
        const remoteData = snap.data();
        localStorage.setItem(getLocalStorageKey(userKey), JSON.stringify(remoteData));
        return remoteData;
      }
    } catch (err) {
      console.warn("Gagal membaca dari Firestore, fallback ke lokal:", err);
    }
  }
  const raw = localStorage.getItem(getLocalStorageKey(userKey));
  return raw ? JSON.parse(raw) : null;
}

async function persistState(silent = true) {
  if (!currentUserKey) return;
  appState.updatedAt = Date.now();
  localStorage.setItem(getLocalStorageKey(currentUserKey), JSON.stringify(appState));

  if (db) {
    updateDbStatusUI("syncing", "Menyimpan...");
    try {
      await setDoc(doc(db, "gurukos_users", currentUserKey), appState, { merge: true });
      updateDbStatusUI("connected", "Cloud Aktif");
      if (!silent) showToast("Tersinkron ke 1 Database Cloud!");
    } catch (err) {
      console.error("Gagal sinkronisasi ke Firestore:", err);
      updateDbStatusUI("local", "Lokal Sync");
      if (!silent) showToast("Tersimpan di perangkat (offline)", "warning");
    }
  } else {
    updateDbStatusUI("local", "Siap Login");
    if (!silent) showToast("Data tersimpan & terbarui!");
  }
}

function startRealtimeCloudListener(userKey) {
  if (unsubscribeSnapshot) {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }
  if (!db || !userKey) return;

  unsubscribeSnapshot = onSnapshot(
    doc(db, "gurukos_users", userKey),
    (docSnap) => {
      if (!docSnap.exists()) return;
      const incoming = docSnap.data();
      if ((incoming.updatedAt || 0) > (appState.updatedAt || 0)) {
        appState = { ...createDefaultUserData(), ...incoming };
        localStorage.setItem(getLocalStorageKey(userKey), JSON.stringify(appState));
        renderAll();
      }
      updateDbStatusUI("connected", "Cloud Aktif");
    },
    (error) => {
      console.warn("Listener real-time terputus:", error);
      updateDbStatusUI("local", "Lokal Sync");
    }
  );
}

window.forceCloudSyncNow = async function () {
  await persistState(false);
};

// ----------------------------------------------------------------------------
// 5. OTENTIKASI (LOGIN, DAFTAR AKUN, KELUAR)
// ----------------------------------------------------------------------------
window.toggleAuthMode = function () {
  isRegisterMode = !isRegisterMode;

  const title = document.getElementById("auth-form-title");
  const subtitle = document.getElementById("auth-form-subtitle");
  const nameGroup = document.getElementById("auth-name-group");
  const nameInput = document.getElementById("auth-name");
  const submitBtn = document.getElementById("auth-submit-btn");
  const dividerText = document.getElementById("auth-divider-text");
  const switchLabel = document.getElementById("auth-switch-label");
  const switchIcon = document.getElementById("auth-switch-icon");

  if (isRegisterMode) {
    title.textContent = "Daftar Akun Baru";
    subtitle.textContent = "Buat akun anak kost untuk mulai mengatur uang kiriman";
    nameGroup.classList.remove("hidden");
    nameInput.required = true;
    submitBtn.innerHTML = `<span>Buat Akun & Masuk</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
    dividerText.textContent = "Sudah punya akun?";
    switchLabel.textContent = "Masuk ke Akun";
    if (switchIcon) switchIcon.setAttribute("data-lucide", "log-in");
  } else {
    title.textContent = "Masuk ke Akun";
    subtitle.textContent = "1 Database Cloud terpadu — sinkron otomatis di Laptop & HP";
    nameGroup.classList.add("hidden");
    nameInput.required = false;
    submitBtn.innerHTML = `<span>Masuk ke Aplikasi</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
    dividerText.textContent = "Belum punya akun?";
    switchLabel.textContent = "Daftar Akun";
    if (switchIcon) switchIcon.setAttribute("data-lucide", "user-plus");
  }
  refreshIcons();
};

window.toggleAuthPassword = function () {
  const input = document.getElementById("auth-password");
  const eye = document.getElementById("auth-pass-eye");
  if (!input) return;

  if (input.type === "password") {
    input.type = "text";
    if (eye) eye.setAttribute("data-lucide", "eye-off");
  } else {
    input.type = "password";
    if (eye) eye.setAttribute("data-lucide", "eye");
  }
  refreshIcons();
};

window.handleAuthSubmit = async function (event) {
  event.preventDefault();
  const emailRaw = document.getElementById("auth-email").value.trim();
  const passwordRaw = document.getElementById("auth-password").value;
  const nameRaw = document.getElementById("auth-name").value.trim();

  if (!emailRaw || passwordRaw.length < 6) {
    showToast("Email & kata sandi minimal 6 karakter!", "error");
    return;
  }

  const userKey = normalizeUserKey(emailRaw);
  const passHash = await hashPasswordSHA256(passwordRaw);
  const existing = await fetchUserRecord(userKey);

  if (isRegisterMode) {
    if (existing) {
      showToast("Akun sudah terdaftar! Silakan masuk.", "warning");
      toggleAuthMode();
      return;
    }
    const displayName = nameRaw || emailRaw.split("@")[0];
    appState = createDefaultUserData({
      name: displayName,
      email: emailRaw,
      passwordHash: passHash
    });
    currentUserKey = userKey;
    await persistState(true);
    showToast(`Selamat datang di GuRu Kos, ${displayName}!`);
  } else {
    if (existing) {
      if (existing.profile?.passwordHash && existing.profile.passwordHash !== passHash) {
        showToast("Kata sandi tidak sesuai!", "error");
        return;
      }
      appState = { ...createDefaultUserData(), ...existing };
      currentUserKey = userKey;
      showToast(`Berhasil masuk, ${appState.profile.name}!`);
    } else {
      // Buat akun otomatis saat pertama kali login agar langsung bisa dipakai
      const displayName = emailRaw.split("@")[0].replace(/[._]/g, " ");
      appState = createDefaultUserData({
        name: displayName.charAt(0).toUpperCase() + displayName.slice(1),
        email: emailRaw,
        passwordHash: passHash
      });
      currentUserKey = userKey;
      await persistState(true);
      showToast(`Akun baru dibuat untuk ${appState.profile.name}!`);
    }
  }

  localStorage.setItem("gurukos_active_session", currentUserKey);
  enterMainApp();
};

function enterMainApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("main-app").classList.remove("hidden");
  startRealtimeCloudListener(currentUserKey);
  renderAll();
}

window.logoutApp = function () {
  if (unsubscribeSnapshot) {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }
  currentUserKey = null;
  localStorage.removeItem("gurukos_active_session");
  document.getElementById("main-app").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("auth-password").value = "";
  showToast("Berhasil keluar dari akun.");
};

// ----------------------------------------------------------------------------
// 6. NAVIGASI TAB & MODAL
// ----------------------------------------------------------------------------
window.switchTab = function (tabName) {
  currentTab = tabName;
  const tabs = ["beranda", "anggaran", "akun", "tagihan", "laporan"];

  tabs.forEach((t) => {
    const sec = document.getElementById(`tab-${t}`);
    const nav = document.getElementById(`nav-${t}`);
    if (sec) sec.classList.toggle("hidden", t !== tabName);
    if (nav) {
      if (t === tabName) {
        nav.classList.remove("text-slate-400", "font-semibold");
        nav.classList.add("text-emerald-600", "font-extrabold");
      } else {
        nav.classList.add("text-slate-400", "font-semibold");
        nav.classList.remove("text-emerald-600", "font-extrabold");
      }
    }
  });

  const scroller = document.getElementById("main-scroll");
  if (scroller) scroller.scrollTop = 0;
  renderAll();
};

window.closeModal = function (modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add("hidden");
};

function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove("hidden");
  refreshIcons();
}

// ----------------------------------------------------------------------------
// 7. PERHITUNGAN SALDO, JATAH HARIAN AMAN & RENDER BERANDA
// ----------------------------------------------------------------------------
function getTotalWalletBalance() {
  return (appState.wallets || []).reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
}

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function renderHeaderAndHome() {
  const name = appState.profile?.name || "Gusti Aldi";
  const days = Math.max(1, Number(appState.settings?.daysRemaining) || 30);
  const totalBalance = getTotalWalletBalance();
  const isHidden = Boolean(appState.settings?.hideBalance);
  const isTanggalTua = Boolean(appState.settings?.tanggalTuaMode);

  // Header & Banner Tanggal Tua
  document.getElementById("user-greeting").textContent = `Halo, ${name} 👋`;
  document.getElementById("header-days-badge").textContent = `H-${days}`;
  document.getElementById("card-days-pill").textContent = `H-${days} Kiriman`;

  const ttBanner = document.getElementById("tanggal-tua-banner");
  const modeText = document.getElementById("mode-indicator-text");
  if (isTanggalTua) {
    ttBanner.classList.remove("hidden");
    modeText.textContent = "Mode Tanggal Tua • 20% Saldo Dikunci";
  } else {
    ttBanner.classList.add("hidden");
    modeText.textContent = IS_CLOUD_CONFIGURED
      ? "GuRu Kos • Cloud Sync Aktif"
      : "GuRu Kos • 1 Database Terpadu";
  }

  // Saldo Utama
  const balDisplay = document.getElementById("total-balance-display");
  const eyeIcon = document.getElementById("eye-icon");
  balDisplay.textContent = isHidden ? "Rp ••••••••" : formatRupiah(totalBalance);
  if (eyeIcon) eyeIcon.setAttribute("data-lucide", isHidden ? "eye-off" : "eye");

  // Pills Dompet di Kartu Beranda
  const walletPills = document.getElementById("home-wallet-pills");
  if (walletPills) {
    walletPills.innerHTML = (appState.wallets || [])
      .map(
        (w) => `
        <span class="inline-flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-md shrink-0">
          <span>${w.name}:</span>
          <strong class="text-gold-300">${isHidden ? "•••" : formatRupiah(w.balance)}</strong>
        </span>`
      )
      .join("");
  }

  // Jatah Harian Aman
  const effectiveBalance = isTanggalTua ? Math.floor(totalBalance * 0.8) : totalBalance;
  const dailySafe = Math.floor(effectiveBalance / days);

  const todayStr = getTodayDateString();
  const todaySpent = (appState.transactions || [])
    .filter((tx) => tx.type === "expense" && (tx.date || "").startsWith(todayStr))
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const todayRem = Math.max(0, dailySafe - todaySpent);
  const progressPct = dailySafe > 0 ? Math.min(100, Math.round((todaySpent / dailySafe) * 100)) : 0;

  document.getElementById("daily-safe-amount").innerHTML = `${
    isHidden ? "Rp •••••" : formatRupiah(dailySafe)
  } <span class="text-xs font-medium text-emerald-100">/ hari</span>`;
  document.getElementById("daily-days-hint").textContent = isTanggalTua
    ? `80% saldo ÷ ${days} hari`
    : `÷ ${days} hari`;
  document.getElementById("today-spent-text").textContent = isHidden ? "Rp •••" : formatRupiah(todaySpent);
  document.getElementById("today-rem-text").textContent = `Sisa ${isHidden ? "Rp •••" : formatRupiah(todayRem)}`;

  const progressBar = document.getElementById("today-progress-bar");
  progressBar.style.width = `${progressPct}%`;
  progressBar.className = `h-full rounded-full transition-all duration-500 ${
    progressPct >= 90 ? "bg-rose-400" : progressPct >= 65 ? "bg-amber-400" : "bg-gold-400"
  }`;

  const statusPill = document.getElementById("daily-status-pill");
  if (totalBalance <= 0) {
    statusPill.textContent = "Belum Ada Saldo";
  } else if (todaySpent > dailySafe) {
    statusPill.textContent = "Melebihi Jatah!";
  } else if (isTanggalTua) {
    statusPill.textContent = "Mode Hemat 80%";
  } else {
    statusPill.textContent = "Kondisi Aman";
  }

  renderQuickPresets();
  renderTransactions();
}

window.toggleHideBalance = function () {
  appState.settings.hideBalance = !appState.settings.hideBalance;
  persistState(true);
  renderHeaderAndHome();
  refreshIcons();
};

// ----------------------------------------------------------------------------
// 8. CATAT CEPAT 1-TAP
// ----------------------------------------------------------------------------
function renderQuickPresets() {
  const list = document.getElementById("quick-presets-list");
  if (!list) return;

  list.innerHTML = (appState.quickPresets || [])
    .map(
      (qp) => `
      <div class="relative shrink-0">
        <button type="button" onclick="${
          quickPresetEditMode ? `openQuickPresetModal('${qp.id}')` : `triggerQuickPreset('${qp.id}')`
        }" class="bg-white hover:bg-emerald-50/70 border ${
        quickPresetEditMode ? "border-amber-400 ring-2 ring-amber-200" : "border-slate-200/90"
      } rounded-2xl px-3 py-2.5 flex items-center gap-2 shadow-2xs transition active:scale-95">
          <span class="text-lg">${qp.icon}</span>
          <div class="text-left">
            <span class="text-xs font-extrabold text-navy-900 block leading-tight">${qp.label}</span>
            <span class="text-[10px] font-bold text-emerald-700">${formatRupiah(qp.amount)}</span>
          </div>
        </button>
      </div>`
    )
    .join("");
}

window.toggleQuickPresetEditMode = function () {
  quickPresetEditMode = !quickPresetEditMode;
  const label = document.getElementById("qp-edit-toggle-label");
  if (label) label.textContent = quickPresetEditMode ? "Selesai" : "Edit";
  renderQuickPresets();
};

window.triggerQuickPreset = async function (presetId) {
  const preset = (appState.quickPresets || []).find((p) => p.id === presetId);
  if (!preset) return;

  const targetWallet = appState.wallets[0];
  if (!targetWallet) {
    showToast("Tambahkan dompet terlebih dahulu!", "error");
    return;
  }

  targetWallet.balance = Math.max(0, (Number(targetWallet.balance) || 0) - Number(preset.amount));
  appState.transactions.unshift({
    id: "tx-" + Date.now(),
    type: "expense",
    amount: Number(preset.amount),
    category: preset.category || "makan",
    title: preset.label,
    walletId: targetWallet.id,
    walletName: targetWallet.name,
    date: new Date().toISOString()
  });

  await persistState(true);
  renderAll();
  showToast(`-${formatRupiah(preset.amount)} (${preset.label})`);
};

window.selectQuickPresetIcon = function (emoji) {
  document.getElementById("qp-icon-input").value = emoji;
  document.querySelectorAll(".qp-emoji-btn").forEach((btn) => {
    const active = btn.getAttribute("data-emoji") === emoji;
    btn.className = `qp-emoji-btn py-2 rounded-xl text-lg flex items-center justify-center transition ${
      active ? "border-2 border-emerald-500 bg-emerald-50" : "border border-slate-200 bg-slate-50"
    }`;
  });
};

window.openQuickPresetModal = function (editId = "") {
  const modalTitle = document.getElementById("qp-modal-title");
  const idInput = document.getElementById("qp-edit-id");
  const labelInput = document.getElementById("qp-label-input");
  const amountInput = document.getElementById("qp-amount-input");
  const catInput = document.getElementById("qp-category-input");
  const deleteBtn = document.getElementById("qp-delete-modal-btn");
  const submitBtn = document.getElementById("qp-submit-btn");

  if (editId) {
    const item = appState.quickPresets.find((q) => q.id === editId);
    if (item) {
      modalTitle.textContent = "Edit Catat Cepat";
      idInput.value = item.id;
      labelInput.value = item.label;
      amountInput.value = item.amount;
      catInput.value = item.category;
      selectQuickPresetIcon(item.icon);
      deleteBtn.classList.remove("hidden");
      submitBtn.textContent = "Simpan Perubahan";
    }
  } else {
    modalTitle.textContent = "Tambah Catat Cepat 1-Tap";
    idInput.value = "";
    labelInput.value = "";
    amountInput.value = "";
    catInput.value = "makan";
    selectQuickPresetIcon("🍛");
    deleteBtn.classList.add("hidden");
    submitBtn.textContent = "Tambah ke Catat Cepat";
  }

  renderQuickPresetManageList();
  openModal("modal-quick-preset");
};

function renderQuickPresetManageList() {
  const container = document.getElementById("qp-manage-list");
  const count = document.getElementById("qp-manage-count");
  if (!container) return;

  count.textContent = `${appState.quickPresets.length} item`;
  container.innerHTML = appState.quickPresets
    .map(
      (q) => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70 text-xs">
        <span>${q.icon} <strong>${q.label}</strong> • ${formatRupiah(q.amount)}</span>
        <button type="button" onclick="openQuickPresetModal('${q.id}')" class="text-teal-700 font-extrabold hover:underline">Edit</button>
      </div>`
    )
    .join("");
}

window.saveQuickPreset = async function (e) {
  e.preventDefault();
  const id = document.getElementById("qp-edit-id").value;
  const icon = document.getElementById("qp-icon-input").value || "🍛";
  const label = document.getElementById("qp-label-input").value.trim();
  const amount = Number(document.getElementById("qp-amount-input").value) || 0;
  const category = document.getElementById("qp-category-input").value;

  if (!label || amount <= 0) return;

  if (id) {
    const idx = appState.quickPresets.findIndex((q) => q.id === id);
    if (idx !== -1) appState.quickPresets[idx] = { id, icon, label, amount, category };
  } else {
    appState.quickPresets.push({ id: "qp-" + Date.now(), icon, label, amount, category });
  }

  await persistState(true);
  closeModal("modal-quick-preset");
  renderQuickPresets();
  showToast("Pintasan Catat Cepat diperbarui!");
};

window.deleteQuickPresetFromModal = async function () {
  const id = document.getElementById("qp-edit-id").value;
  if (!id) return;
  appState.quickPresets = appState.quickPresets.filter((q) => q.id !== id);
  await persistState(true);
  closeModal("modal-quick-preset");
  renderQuickPresets();
  showToast("Pintasan dihapus.");
};

// ----------------------------------------------------------------------------
// 9. RIWAYAT TRANSAKSI & TAMBAH TRANSAKSI
// ----------------------------------------------------------------------------
window.setTxFilter = function (filter) {
  currentTxFilter = filter;
  ["all", "expense", "income"].forEach((f) => {
    const btn = document.getElementById(`filter-${f}`);
    if (!btn) return;
    if (f === filter) {
      btn.className = "px-2.5 py-1 rounded-lg bg-white text-navy-900 shadow-xs transition";
    } else {
      btn.className = "px-2.5 py-1 rounded-lg text-slate-500 hover:text-navy-900 transition";
    }
  });
  renderTransactions();
};

function renderTransactions() {
  const container = document.getElementById("transaction-list");
  if (!container) return;

  let list = appState.transactions || [];
  if (currentTxFilter !== "all") {
    list = list.filter((tx) => tx.type === currentTxFilter);
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div class="text-center py-8 px-4">
        <p class="text-xs font-bold text-slate-400">Belum ada transaksi tercatat</p>
        <p class="text-[11px] text-slate-400 mt-1">Tekan tombol <strong>+ Catat</strong> di kanan bawah untuk mulai mencatat.</p>
      </div>`;
    return;
  }

  container.innerHTML = list
    .slice(0, 25)
    .map((tx) => {
      const isExpense = tx.type === "expense";
      const meta = CATEGORY_META[tx.category] || CATEGORY_META.lainlain;
      const dateLabel = new Date(tx.date).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short"
      });

      return `
        <div class="flex items-center justify-between p-2.5 rounded-2xl bg-slate-50/90 hover:bg-slate-100/80 border border-slate-100 transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl ${
              isExpense ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
            } flex items-center justify-center text-base shrink-0">
              ${isExpense ? meta.icon : "💵"}
            </div>
            <div class="min-w-0">
              <p class="text-xs font-extrabold text-navy-900 truncate">${tx.title}</p>
              <p class="text-[10px] font-semibold text-slate-400 truncate">
                ${dateLabel} • ${tx.walletName || "Dompet"} ${isExpense ? `• ${meta.label}` : "• Pemasukan"}
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-xs font-black ${isExpense ? "text-rose-600" : "text-emerald-600"}">
              ${isExpense ? "-" : "+"}${formatRupiah(tx.amount)}
            </span>
            <button type="button" onclick="deleteTransaction('${tx.id}')" title="Hapus Transaksi" class="p-1 text-slate-300 hover:text-rose-500 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>`;
    })
    .join("");
  refreshIcons();
}

window.openAddTxModal = function () {
  const walletSelect = document.getElementById("tx-wallet");
  if (walletSelect) {
    walletSelect.innerHTML = (appState.wallets || [])
      .map((w) => `<option value="${w.id}">${w.name} (${formatRupiah(w.balance)})</option>`)
      .join("");
  }
  document.getElementById("tx-amount").value = "";
  document.getElementById("tx-title").value = "";
  setTxType("expense");
  openModal("modal-add-tx");
};

window.setTxType = function (type) {
  currentTxType = type;
  const btnExp = document.getElementById("tx-type-expense");
  const btnInc = document.getElementById("tx-type-income");
  const catWrap = document.getElementById("tx-category-wrapper");

  if (type === "expense") {
    btnExp.className = "py-2 rounded-xl text-xs font-extrabold bg-white text-rose-600 shadow-xs transition";
    btnInc.className = "py-2 rounded-xl text-xs font-bold text-slate-500 transition";
    catWrap.classList.remove("hidden");
  } else {
    btnInc.className = "py-2 rounded-xl text-xs font-extrabold bg-white text-emerald-600 shadow-xs transition";
    btnExp.className = "py-2 rounded-xl text-xs font-bold text-slate-500 transition";
    catWrap.classList.add("hidden");
  }
};

window.submitTransaction = async function (e) {
  e.preventDefault();
  const amount = Number(document.getElementById("tx-amount").value) || 0;
  const walletId = document.getElementById("tx-wallet").value;
  const category = document.getElementById("tx-category").value;
  const title = document.getElementById("tx-title").value.trim();

  if (amount <= 0 || !title) return;

  const wallet = appState.wallets.find((w) => w.id === walletId) || appState.wallets[0];
  if (wallet) {
    if (currentTxType === "expense") {
      wallet.balance = Math.max(0, (Number(wallet.balance) || 0) - amount);
    } else {
      wallet.balance = (Number(wallet.balance) || 0) + amount;
    }
  }

  appState.transactions.unshift({
    id: "tx-" + Date.now(),
    type: currentTxType,
    amount,
    category: currentTxType === "expense" ? category : "income",
    title,
    walletId: wallet?.id || "",
    walletName: wallet?.name || "Dompet",
    date: new Date().toISOString()
  });

  await persistState(true);
  closeModal("modal-add-tx");
  renderAll();
  showToast(
    currentTxType === "expense"
      ? `Pengeluaran ${formatRupiah(amount)} dicatat!`
      : `Pemasukan ${formatRupiah(amount)} ditambahkan!`
  );
};

window.deleteTransaction = async function (txId) {
  const idx = appState.transactions.findIndex((t) => t.id === txId);
  if (idx === -1) return;

  const tx = appState.transactions[idx];
  const wallet = appState.wallets.find((w) => w.id === tx.walletId) || appState.wallets[0];
  if (wallet) {
    if (tx.type === "expense") {
      wallet.balance = (Number(wallet.balance) || 0) + Number(tx.amount);
    } else {
      wallet.balance = Math.max(0, (Number(wallet.balance) || 0) - Number(tx.amount));
    }
  }

  appState.transactions.splice(idx, 1);
  await persistState(true);
  renderAll();
  showToast("Transaksi dihapus & saldo dikembalikan.");
};

// ----------------------------------------------------------------------------
// 10. KONFIGURASI SALDO BERANDA & DOMPET / REKENING KOST
// ----------------------------------------------------------------------------
window.openBalanceConfigModal = function () {
  const totalBalance = getTotalWalletBalance();
  const totalIncome = appState.transactions
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const totalExpense = appState.transactions
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  document.getElementById("cfg-total-balance-preview").textContent = formatRupiah(totalBalance);
  document.getElementById("cfg-total-income-preview").textContent = `+ ${formatRupiah(totalIncome)}`;
  document.getElementById("cfg-total-expense-preview").textContent = `- ${formatRupiah(totalExpense)}`;

  const list = document.getElementById("cfg-wallets-editor-list");
  list.innerHTML = appState.wallets
    .map(
      (w) => `
      <div class="flex items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        <div class="min-w-0">
          <span class="text-xs font-extrabold text-navy-900 block truncate">${w.name}</span>
          <span class="text-[10px] text-slate-400 uppercase font-bold">${w.type}</span>
        </div>
        <input type="number" min="0" step="1000" data-wallet-id="${w.id}" value="${w.balance}" oninput="updateCfgBalancePreview()" class="cfg-wallet-input w-36 px-3 py-2 rounded-xl border border-slate-200 bg-white text-right text-xs font-black text-navy-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
      </div>`
    )
    .join("");

  openModal("modal-balance-config");
};

window.updateCfgBalancePreview = function () {
  let sum = 0;
  document.querySelectorAll(".cfg-wallet-input").forEach((inp) => {
    sum += Number(inp.value) || 0;
  });
  document.getElementById("cfg-total-balance-preview").textContent = formatRupiah(sum);
};

window.saveBalanceAndWalletsConfig = async function (e) {
  e.preventDefault();
  const oldTotal = getTotalWalletBalance();
  const recordDiff = document.getElementById("cfg-record-adjustment-tx").checked;

  document.querySelectorAll(".cfg-wallet-input").forEach((inp) => {
    const wId = inp.getAttribute("data-wallet-id");
    const wallet = appState.wallets.find((w) => w.id === wId);
    if (wallet) wallet.balance = Math.max(0, Number(inp.value) || 0);
  });

  const newTotal = getTotalWalletBalance();
  const diff = newTotal - oldTotal;

  if (recordDiff && diff !== 0) {
    appState.transactions.unshift({
      id: "tx-" + Date.now(),
      type: diff > 0 ? "income" : "expense",
      amount: Math.abs(diff),
      category: diff > 0 ? "income" : "lainlain",
      title: "Penyesuaian Saldo Dompet",
      walletId: appState.wallets[0]?.id || "",
      walletName: "Semua Dompet",
      date: new Date().toISOString()
    });
  }

  await persistState(true);
  closeModal("modal-balance-config");
  renderAll();
  showToast("Konfigurasi saldo & dompet tersimpan!");
};

// ----------------------------------------------------------------------------
// 11. TAB 2: POS ANGGARAN ANAK KOST
// ----------------------------------------------------------------------------
window.changeDaysRemaining = async function (delta) {
  const current = Number(appState.settings.daysRemaining) || 30;
  appState.settings.daysRemaining = Math.min(60, Math.max(1, current + delta));
  await persistState(true);
  renderAll();
};

function renderBudgetTab() {
  const days = appState.settings.daysRemaining || 30;
  document.getElementById("budget-days-value").textContent = days;

  const budgets = appState.budgets || {};
  const totalBudget = Object.values(budgets).reduce((s, v) => s + (Number(v) || 0), 0);
  document.getElementById("total-budget-summary").textContent = `Total ${formatRupiah(totalBudget)}`;

  const list = document.getElementById("budget-categories-list");
  if (!list) return;

  list.innerHTML = Object.keys(CATEGORY_META)
    .map((catKey) => {
      const meta = CATEGORY_META[catKey];
      const limit = Number(budgets[catKey]) || 0;
      const spent = appState.transactions
        .filter((t) => t.type === "expense" && t.category === catKey)
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
      const isOver = limit > 0 && spent > limit;

      return `
        <div class="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs space-y-2.5">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <span class="text-xl">${meta.icon}</span>
              <div>
                <h4 class="text-xs font-extrabold text-navy-900">${meta.label}</h4>
                <p class="text-[11px] text-slate-500">
                  Terpakai <strong class="${isOver ? "text-rose-600" : "text-navy-900"}">${formatRupiah(spent)}</strong> dari ${formatRupiah(limit)}
                </p>
              </div>
            </div>
            <button type="button" onclick="openEditSingleBudget('${catKey}')" class="p-2 rounded-xl bg-slate-50 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 border border-slate-200/70 transition">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
          </div>
          <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full rounded-full transition-all duration-500 ${
              isOver ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"
            }" style="width: ${pct}%"></div>
          </div>
        </div>`;
    })
    .join("");
  refreshIcons();
}

window.openEditSingleBudget = function (catKey) {
  const meta = CATEGORY_META[catKey];
  document.getElementById("edit-budget-title").textContent = `Edit Pos: ${meta.label}`;
  document.getElementById("edit-budget-cat-id").value = catKey;
  document.getElementById("edit-budget-limit-input").value = appState.budgets[catKey] || 0;
  openModal("modal-edit-budget");
};

window.saveSingleBudget = async function (e) {
  e.preventDefault();
  const catKey = document.getElementById("edit-budget-cat-id").value;
  const val = Math.max(0, Number(document.getElementById("edit-budget-limit-input").value) || 0);
  appState.budgets[catKey] = val;
  await persistState(true);
  closeModal("modal-edit-budget");
  renderBudgetTab();
  showToast("Batas pos anggaran diperbarui!");
};

window.openEditTotalBudgetModal = function () {
  const budgets = appState.budgets || {};
  const total = Object.values(budgets).reduce((s, v) => s + (Number(v) || 0), 0);
  document.getElementById("total-budget-master-input").value = total;

  const container = document.getElementById("total-budget-breakdown-inputs");
  container.innerHTML = Object.keys(CATEGORY_META)
    .map(
      (k) => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70">
        <span class="text-xs font-bold text-navy-900">${CATEGORY_META[k].icon} ${CATEGORY_META[k].label}</span>
        <input type="number" min="0" step="5000" data-cat="${k}" value="${budgets[k] || 0}" class="tb-cat-input w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-right text-xs font-black text-navy-900" />
      </div>`
    )
    .join("");

  openModal("modal-edit-total-budget");
};

window.applyQuickTotalPreset = function (amount) {
  document.getElementById("total-budget-master-input").value = amount;
  onMasterTotalBudgetInput(amount);
};

window.onMasterTotalBudgetInput = function (val) {
  const newTotal = Math.max(0, Number(val) || 0);
  const weights = {
    makan: 0.36,
    tagihan: 0.34,
    harian: 0.1,
    tabungan: 0.08,
    hiburan: 0.06,
    lainlain: 0.06
  };
  document.querySelectorAll(".tb-cat-input").forEach((inp) => {
    const cat = inp.getAttribute("data-cat");
    inp.value = Math.round((newTotal * (weights[cat] || 0.1)) / 5000) * 5000;
  });
};

window.saveTotalBudget = async function (e) {
  e.preventDefault();
  document.querySelectorAll(".tb-cat-input").forEach((inp) => {
    const cat = inp.getAttribute("data-cat");
    appState.budgets[cat] = Math.max(0, Number(inp.value) || 0);
  });
  await persistState(true);
  closeModal("modal-edit-total-budget");
  renderBudgetTab();
  showToast("Total anggaran kost berhasil diperbarui!");
};

// ----------------------------------------------------------------------------
// 12. TAB 3: PENGELOLA AKUN, DOMPET & CADANGAN JSON
// ----------------------------------------------------------------------------
function renderAccountTab() {
  const p = appState.profile || {};
  const initials = (p.name || "GA")
    .split(" ")
    .map((s) => s[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  document.getElementById("account-avatar-initials").textContent = initials || "GK";
  document.getElementById("account-display-name").textContent = p.name || "Gusti Aldi";
  document.getElementById("account-display-email").textContent = p.email || "";
  document.getElementById("account-display-kost").textContent = p.kost || "Kost Melati • Kamar B-04";
  document.getElementById("account-display-campus").textContent = p.campus || "Universitas Negeri";
  document.getElementById("account-cycle-hint").textContent = `Target bertahan hidup: H-${
    appState.settings.daysRemaining || 30
  } menuju kiriman`;

  const walletsList = document.getElementById("account-wallets-list");
  if (walletsList) {
    walletsList.innerHTML = appState.wallets
      .map((w) => {
        const badgeIcon = w.type === "bank" ? "🏦" : w.type === "ewallet" ? "📱" : "💵";
        return `
          <div class="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="text-lg">${badgeIcon}</span>
              <div class="min-w-0">
                <p class="text-xs font-extrabold text-navy-900 truncate">${w.name}</p>
                <p class="text-[11px] font-bold text-emerald-700">${formatRupiah(w.balance)}</p>
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="openWalletModal('${w.id}')" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-extrabold text-navy-900 hover:bg-emerald-50">Edit</button>
              ${
                appState.wallets.length > 1
                  ? `<button type="button" onclick="deleteWallet('${w.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>`
                  : ""
              }
            </div>
          </div>`;
      })
      .join("");
  }

  document.getElementById("account-wallets-total").textContent = formatRupiah(getTotalWalletBalance());
  refreshIcons();
}

window.openEditProfileModal = function () {
  const p = appState.profile || {};
  document.getElementById("profile-input-name").value = p.name || "";
  document.getElementById("profile-input-email").value = p.email || "";
  document.getElementById("profile-input-kost").value = p.kost || "";
  document.getElementById("profile-input-campus").value = p.campus || "";
  openModal("modal-edit-profile");
};

window.saveProfile = async function (e) {
  e.preventDefault();
  appState.profile.name = document.getElementById("profile-input-name").value.trim();
  appState.profile.email = document.getElementById("profile-input-email").value.trim();
  appState.profile.kost = document.getElementById("profile-input-kost").value.trim();
  appState.profile.campus = document.getElementById("profile-input-campus").value.trim();
  await persistState(true);
  closeModal("modal-edit-profile");
  renderAll();
  showToast("Profil berhasil diperbarui!");
};

window.openWalletModal = function (editId = "") {
  const title = document.getElementById("wallet-modal-title");
  const idInput = document.getElementById("wallet-edit-id");
  const nameInput = document.getElementById("wallet-input-name");
  const typeInput = document.getElementById("wallet-input-type");
  const balInput = document.getElementById("wallet-input-balance");

  if (editId) {
    const w = appState.wallets.find((item) => item.id === editId);
    if (w) {
      title.textContent = "Edit Akun Dompet";
      idInput.value = w.id;
      nameInput.value = w.name;
      typeInput.value = w.type;
      balInput.value = w.balance;
    }
  } else {
    title.textContent = "Tambah Akun Penyimpanan";
    idInput.value = "";
    nameInput.value = "";
    typeInput.value = "bank";
    balInput.value = 0;
  }
  openModal("modal-wallet");
};

window.saveWallet = async function (e) {
  e.preventDefault();
  const id = document.getElementById("wallet-edit-id").value;
  const name = document.getElementById("wallet-input-name").value.trim();
  const type = document.getElementById("wallet-input-type").value;
  const balance = Math.max(0, Number(document.getElementById("wallet-input-balance").value) || 0);

  if (!name) return;

  if (id) {
    const idx = appState.wallets.findIndex((w) => w.id === id);
    if (idx !== -1) appState.wallets[idx] = { id, name, type, balance };
  } else {
    appState.wallets.push({ id: "w-" + Date.now(), name, type, balance });
  }

  await persistState(true);
  closeModal("modal-wallet");
  renderAll();
  showToast("Akun dompet disimpan!");
};

window.deleteWallet = async function (walletId) {
  if (appState.wallets.length <= 1) return;
  appState.wallets = appState.wallets.filter((w) => w.id !== walletId);
  await persistState(true);
  renderAll();
  showToast("Dompet dihapus.");
};

window.openChangePasswordModal = function () {
  document.getElementById("new-password-input").value = "";
  document.getElementById("confirm-password-input").value = "";
  openModal("modal-change-password");
};

window.saveNewPassword = async function (e) {
  e.preventDefault();
  const p1 = document.getElementById("new-password-input").value;
  const p2 = document.getElementById("confirm-password-input").value;
  if (p1 !== p2) {
    showToast("Konfirmasi kata sandi tidak cocok!", "error");
    return;
  }
  appState.profile.passwordHash = await hashPasswordSHA256(p1);
  await persistState(true);
  closeModal("modal-change-password");
  showToast("Kata sandi berhasil diperbarui!");
};

window.exportBackupJSON = function () {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GuRuKos-Backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("File cadangan JSON berhasil diunduh!");
};

window.importBackupJSON = function (event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      appState = { ...createDefaultUserData(), ...parsed };
      await persistState(true);
      renderAll();
      showToast("Data berhasil dipulihkan dari cadangan!");
    } catch {
      showToast("Format file cadangan tidak valid!", "error");
    }
  };
  reader.readAsText(file);
};

window.openResetConfirmModal = function () {
  openModal("modal-reset-confirm");
};

window.confirmResetAllData = async function () {
  const keptProfile = { ...appState.profile };
  appState = createDefaultUserData(keptProfile);
  await persistState(true);
  closeModal("modal-reset-confirm");
  renderAll();
  showToast("Semua data telah direset ke Rp 0.");
};

// ----------------------------------------------------------------------------
// 13. TAB 4: TAGIHAN RUTIN KOST & KALKULATOR PATUNGAN
// ----------------------------------------------------------------------------
function renderBillsTab() {
  const bills = appState.bills || [];
  const unpaidCount = bills.filter((b) => !b.paid).length;

  const badge = document.getElementById("unpaid-count-badge");
  const dot = document.getElementById("unpaid-bill-dot");
  if (badge) badge.textContent = `${unpaidCount} Belum Lunas`;
  if (dot) dot.classList.toggle("hidden", unpaidCount === 0);

  const list = document.getElementById("bills-list");
  if (!list) return;

  if (bills.length === 0) {
    list.innerHTML = `<div class="bg-white rounded-3xl p-6 text-center text-xs text-slate-400 border border-slate-200/80">Belum ada tagihan kost tercatat.</div>`;
    return;
  }

  list.innerHTML = bills
    .map(
      (b) => `
      <div class="bg-white rounded-3xl p-3.5 border ${
        b.paid ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200/80"
      } shadow-xs flex items-center justify-between gap-2.5">
        <div class="flex items-center gap-3 min-w-0">
          <span class="text-xl">${b.icon}</span>
          <div class="min-w-0">
            <h4 class="text-xs font-extrabold text-navy-900 truncate ${b.paid ? "line-through text-slate-400" : ""}">${b.title}</h4>
            <p class="text-[11px] font-bold text-emerald-700">${formatRupiah(b.amount)} <span class="text-slate-400 font-medium">• ${b.due}</span></p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${
            billEditMode
              ? `<button type="button" onclick="openBillModal('${b.id}')" class="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-navy-900 text-[11px] font-extrabold">Edit</button>`
              : `<button type="button" onclick="toggleBillPaid('${b.id}')" class="px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition ${
                  b.paid
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-navy-900 hover:bg-emerald-600 text-white"
                }">${b.paid ? "Lunas ✓" : "Bayar"}</button>`
          }
        </div>
      </div>`
    )
    .join("");
}

window.toggleBillEditMode = function () {
  billEditMode = !billEditMode;
  const label = document.getElementById("bill-edit-toggle-label");
  if (label) label.textContent = billEditMode ? "Selesai" : "Edit";
  renderBillsTab();
};

window.toggleBillPaid = async function (billId) {
  const bill = appState.bills.find((b) => b.id === billId);
  if (!bill) return;

  bill.paid = !bill.paid;
  if (bill.paid) {
    const wallet = appState.wallets[0];
    if (wallet) wallet.balance = Math.max(0, (Number(wallet.balance) || 0) - Number(bill.amount));
    appState.transactions.unshift({
      id: "tx-" + Date.now(),
      type: "expense",
      amount: Number(bill.amount),
      category: bill.category || "tagihan",
      title: `Bayar: ${bill.title}`,
      walletId: wallet?.id || "",
      walletName: wallet?.name || "Dompet",
      date: new Date().toISOString()
    });
    showToast(`Tagihan "${bill.title}" lunas & dicatat!`);
  } else {
    showToast(`Status "${bill.title}" dikembalikan ke belum lunas.`);
  }

  await persistState(true);
  renderAll();
};

window.selectBillIcon = function (emoji) {
  document.getElementById("bill-icon-input").value = emoji;
  document.querySelectorAll(".bill-emoji-btn").forEach((btn) => {
    const active = btn.getAttribute("data-emoji") === emoji;
    btn.className = `bill-emoji-btn py-2 rounded-xl text-base flex items-center justify-center transition ${
      active ? "border-2 border-emerald-500 bg-emerald-50" : "border border-slate-200 bg-slate-50"
    }`;
  });
};

window.openBillModal = function (editId = "") {
  const modalTitle = document.getElementById("bill-modal-title");
  const idInput = document.getElementById("bill-edit-id");
  const titleInput = document.getElementById("bill-title-input");
  const amountInput = document.getElementById("bill-amount-input");
  const dueInput = document.getElementById("bill-due-input");
  const catInput = document.getElementById("bill-category-input");
  const delBtn = document.getElementById("bill-delete-modal-btn");
  const subBtn = document.getElementById("bill-submit-btn");

  if (editId) {
    const b = appState.bills.find((item) => item.id === editId);
    if (b) {
      modalTitle.textContent = "Edit Tagihan Kost";
      idInput.value = b.id;
      titleInput.value = b.title;
      amountInput.value = b.amount;
      dueInput.value = b.due;
      catInput.value = b.category;
      selectBillIcon(b.icon);
      delBtn.classList.remove("hidden");
      subBtn.textContent = "Simpan Tagihan";
    }
  } else {
    modalTitle.textContent = "Tambah Pengingat Tagihan";
    idInput.value = "";
    titleInput.value = "";
    amountInput.value = "";
    dueInput.value = "Tgl 25 Tiap Bulan";
    catInput.value = "tagihan";
    selectBillIcon("🏠");
    delBtn.classList.add("hidden");
    subBtn.textContent = "Tambah Pengingat";
  }

  const manageList = document.getElementById("bill-manage-list");
  document.getElementById("bill-manage-count").textContent = `${appState.bills.length} tagihan`;
  manageList.innerHTML = appState.bills
    .map(
      (b) => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70 text-xs">
        <span>${b.icon} <strong>${b.title}</strong> • ${formatRupiah(b.amount)}</span>
        <button type="button" onclick="openBillModal('${b.id}')" class="text-teal-700 font-extrabold hover:underline">Edit</button>
      </div>`
    )
    .join("");

  openModal("modal-bill");
};

window.saveBill = async function (e) {
  e.preventDefault();
  const id = document.getElementById("bill-edit-id").value;
  const icon = document.getElementById("bill-icon-input").value || "🏠";
  const title = document.getElementById("bill-title-input").value.trim();
  const amount = Number(document.getElementById("bill-amount-input").value) || 0;
  const due = document.getElementById("bill-due-input").value.trim();
  const category = document.getElementById("bill-category-input").value;

  if (!title || amount <= 0) return;

  if (id) {
    const idx = appState.bills.findIndex((b) => b.id === id);
    if (idx !== -1) appState.bills[idx] = { ...appState.bills[idx], icon, title, amount, due, category };
  } else {
    appState.bills.push({ id: "b-" + Date.now(), icon, title, amount, due, category, paid: false });
  }

  await persistState(true);
  closeModal("modal-bill");
  renderBillsTab();
  showToast("Pengingat tagihan disimpan!");
};

window.deleteBillFromModal = async function () {
  const id = document.getElementById("bill-edit-id").value;
  if (!id) return;
  appState.bills = appState.bills.filter((b) => b.id !== id);
  await persistState(true);
  closeModal("modal-bill");
  renderBillsTab();
  showToast("Tagihan dihapus.");
};

// Kalkulator Patungan Kost
window.adjustSplitPeople = function (delta) {
  const inp = document.getElementById("split-people");
  const next = Math.min(20, Math.max(2, (Number(inp.value) || 3) + delta));
  inp.value = next;
  calculateSplit();
};

window.calculateSplit = function () {
  const total = Number(document.getElementById("split-amount").value) || 0;
  const people = Math.max(2, Number(document.getElementById("split-people").value) || 2);
  const rawPerPerson = total / people;
  const rounded = Math.ceil(rawPerPerson / 500) * 500;
  document.getElementById("split-per-person").textContent = formatRupiah(rounded);
};

window.copySplitToWhatsApp = function () {
  const title = document.getElementById("split-title").value.trim() || "Patungan Kost";
  const total = Number(document.getElementById("split-amount").value) || 0;
  const people = Math.max(2, Number(document.getElementById("split-people").value) || 2);
  const perPerson = document.getElementById("split-per-person").textContent;

  const text = `*Info ${title} (GuRu Kos)*
Total Tagihan: ${formatRupiah(total)}
Dibagi: ${people} orang
*Iuran per orang: ${perPerson}*
Mohon konfirmasi kalau sudah transfer ya 🙏`;
  navigator.clipboard?.writeText(text);
  showToast("Rincian patungan disalin ke clipboard!");
};

// ----------------------------------------------------------------------------
// 14. TAB 5: STATISTIK DONUT SVG, MUTASI & EKSPOR PDF
// ----------------------------------------------------------------------------
window.toggleTanggalTua = async function () {
  appState.settings.tanggalTuaMode = document.getElementById("tanggal-tua-toggle").checked;
  await persistState(true);
  renderAll();
  showToast(
    appState.settings.tanggalTuaMode
      ? "Mode Tanggal Tua AKTIF: 20% saldo diamankan!"
      : "Mode Tanggal Tua dinonaktifkan."
  );
};

window.nextTip = function () {
  currentTipIdx = (currentTipIdx + 1) % HEMAT_TIPS.length;
  document.getElementById("hemat-tip-text").textContent = HEMAT_TIPS[currentTipIdx];
};

window.setMutationFilter = function (cat) {
  currentMutationFilter = cat;
  ["all", "makan", "tagihan", "harian", "tabungan", "hiburan", "lainlain"].forEach((k) => {
    const btn = document.getElementById(`mut-filter-${k}`);
    if (!btn) return;
    btn.className =
      k === cat
        ? "px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-navy-900 text-white shrink-0 transition"
        : "px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 shrink-0 transition";
  });
  renderReportTab();
};

function renderReportTab() {
  const toggle = document.getElementById("tanggal-tua-toggle");
  if (toggle) toggle.checked = Boolean(appState.settings.tanggalTuaMode);

  const expenses = (appState.transactions || []).filter((t) => t.type === "expense");
  const totalExpense = expenses.reduce((s, t) => s + (Number(t.amount) || 0), 0);

  // Hitung proporsi per kategori
  const catTotals = Object.keys(CATEGORY_META).map((k) => {
    const sum = expenses
      .filter((t) => t.category === k)
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    return { key: k, ...CATEGORY_META[k], sum };
  });

  // Render SVG Donut
  const svg = document.getElementById("svg-donut-chart");
  if (svg) {
    const radius = 70;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    if (totalExpense <= 0) {
      svg.innerHTML = `<circle cx="100" cy="100" r="${radius}" fill="transparent" stroke="#E2E8F0" stroke-width="24"></circle>`;
    } else {
      svg.innerHTML = catTotals
        .filter((c) => c.sum > 0)
        .map((c) => {
          const sliceLen = (c.sum / totalExpense) * circumference;
          const el = `<circle cx="100" cy="100" r="${radius}" fill="transparent" stroke="${c.color}" stroke-width="24" stroke-dasharray="${sliceLen} ${circumference}" stroke-dashoffset="-${offset}"></circle>`;
          offset += sliceLen;
          return el;
        })
        .join("");
    }
  }

  document.getElementById("donut-center-value").textContent = formatRupiah(totalExpense);

  // Breakdown List
  const breakdown = document.getElementById("category-breakdown-list");
  if (breakdown) {
    breakdown.innerHTML = catTotals
      .map((c) => {
        const pct = totalExpense > 0 ? Math.round((c.sum / totalExpense) * 100) : 0;
        return `
          <div class="flex items-center justify-between text-xs py-1">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full" style="background:${c.color}"></span>
              <span class="font-bold text-navy-900">${c.icon} ${c.label}</span>
            </div>
            <div class="text-right">
              <strong class="text-navy-900">${formatRupiah(c.sum)}</strong>
              <span class="text-[10px] text-slate-400 ml-1">(${pct}%)</span>
            </div>
          </div>`;
      })
      .join("");
  }

  // Mutasi Pengeluaran
  const filteredMutations =
    currentMutationFilter === "all"
      ? expenses
      : expenses.filter((t) => t.category === currentMutationFilter);

  const mutTotal = filteredMutations.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  document.getElementById("mutation-count-badge").textContent = `${filteredMutations.length} Transaksi`;
  document.getElementById("mutation-total-text").textContent = formatRupiah(mutTotal);

  const mutList = document.getElementById("expense-mutation-list");
  if (mutList) {
    if (filteredMutations.length === 0) {
      mutList.innerHTML = `<p class="text-center text-xs text-slate-400 py-5">Tidak ada mutasi pengeluaran pada filter ini.</p>`;
    } else {
      mutList.innerHTML = filteredMutations
        .map((t) => {
          const meta = CATEGORY_META[t.category] || CATEGORY_META.lainlain;
          const dt = new Date(t.date).toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
          return `
            <div class="py-2.5 flex items-center justify-between text-xs">
              <div>
                <p class="font-extrabold text-navy-900">${meta.icon} ${t.title}</p>
                <p class="text-[10px] text-slate-400">${dt} • ${meta.label}</p>
              </div>
              <span class="font-black text-rose-600">-${formatRupiah(t.amount)}</span>
            </div>`;
        })
        .join("");
    }
  }
}

window.exportMutationPDF = function () {
  const expenses = (appState.transactions || []).filter(
    (t) => t.type === "expense" && (currentMutationFilter === "all" || t.category === currentMutationFilter)
  );
  const total = expenses.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const todayStr = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });

  document.getElementById("pdf-preview-date").textContent = todayStr;
  document.getElementById("pdf-preview-user").textContent = appState.profile?.name || "Gusti Aldi";
  document.getElementById("pdf-preview-total").textContent = formatRupiah(total);

  const tbody = document.getElementById("pdf-preview-tbody");
  tbody.innerHTML =
    expenses.length === 0
      ? `<tr><td colspan="5" class="py-3 text-center text-slate-400">Belum ada pengeluaran</td></tr>`
      : expenses
          .map((t, i) => {
            const meta = CATEGORY_META[t.category] || CATEGORY_META.lainlain;
            const dt = new Date(t.date).toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
            return `
              <tr>
                <td class="py-1.5 px-2">${i + 1}</td>
                <td class="py-1.5 px-2">${dt}</td>
                <td class="py-1.5 px-2 font-semibold">${t.title}</td>
                <td class="py-1.5 px-2">${meta.label}</td>
                <td class="py-1.5 px-2 text-right font-bold text-rose-600">${formatRupiah(t.amount)}</td>
              </tr>`;
          })
          .join("");

  // Generate PDF via jsPDF jika tersedia
  if (window.jspdf && window.jspdf.jsPDF) {
    const { jsPDF } = window.jspdf;
    const docPdf = new jsPDF();
    docPdf.setFontSize(14);
    docPdf.text("GuRu Kos — Laporan Mutasi Pengeluaran", 14, 18);
    docPdf.setFontSize(10);
    docPdf.text(`Penghuni: ${appState.profile?.name || "Gusti Aldi"} | Tanggal: ${todayStr}`, 14, 25);

    if (typeof docPdf.autoTable === "function") {
      docPdf.autoTable({
        startY: 32,
        head: [["No", "Tanggal", "Keterangan", "Pos Anggaran", "Nominal"]],
        body: expenses.map((t, idx) => [
          idx + 1,
          new Date(t.date).toLocaleDateString("id-ID"),
          t.title,
          (CATEGORY_META[t.category] || CATEGORY_META.lainlain).label,
          formatRupiah(t.amount)
        ])
      });
    }

    const blob = docPdf.output("blob");
    if (lastGeneratedPdfBlobUrl) URL.revokeObjectURL(lastGeneratedPdfBlobUrl);
    lastGeneratedPdfBlobUrl = URL.createObjectURL(blob);

    const dlLink = document.getElementById("pdf-direct-download-link");
    if (dlLink) dlLink.href = lastGeneratedPdfBlobUrl;
  }

  openModal("modal-pdf-preview");
};

window.openPdfInNewTab = function () {
  if (lastGeneratedPdfBlobUrl) {
    window.open(lastGeneratedPdfBlobUrl, "_blank");
  } else {
    window.print();
  }
};

// ----------------------------------------------------------------------------
// 15. RENDER KESELURUHAN & INISIALISASI AWAL
// ----------------------------------------------------------------------------
function renderAll() {
  renderHeaderAndHome();
  renderBudgetTab();
  renderAccountTab();
  renderBillsTab();
  renderReportTab();
  refreshIcons();
}

document.addEventListener("DOMContentLoaded", async () => {
  refreshIcons();
  updateDbStatusUI(IS_CLOUD_CONFIGURED ? "connected" : "local", IS_CLOUD_CONFIGURED ? "Cloud Aktif" : "Siap Login");

  const savedSession = localStorage.getItem("gurukos_active_session");
  if (savedSession) {
    const record = await fetchUserRecord(savedSession);
    if (record) {
      currentUserKey = savedSession;
      appState = { ...createDefaultUserData(), ...record };
      enterMainApp();
    }
  }
});
