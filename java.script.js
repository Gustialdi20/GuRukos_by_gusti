import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const state = {
  isLoggedIn: false,
  authMode: 'login',
  accountId: '',
  userName: 'Gusti Aldi',
  userEmail: 'gusti.aldi@gurukos.id',
  kostName: 'Kost Melati • Kamar B-04',
  campusName: 'Universitas Negeri',
  daysUntilPayday: 30,
  hideBalance: false,
  tanggalTuaMode: false,
  isEditingQuickPresets: false,
  isEditingBills: false,
  txFilter: 'all',
  mutationFilter: 'all',
  newTxType: 'expense',
  tipIndex: 0,
  quickPresets: [
    { id: 'qp-1', icon: '🍛', label: 'Warteg', amount: 15000, category: 'makan', bgLight: 'bg-orange-100' },
    { id: 'qp-2', icon: '🧋', label: 'Kopi/Jajan', amount: 12000, category: 'hiburan', bgLight: 'bg-amber-100' },
    { id: 'qp-3', icon: '💧', label: 'Galon', amount: 6000, category: 'harian', bgLight: 'bg-sky-100' },
    { id: 'qp-4', icon: '🧺', label: 'Laundry', amount: 18000, category: 'harian', bgLight: 'bg-indigo-100' },
    { id: 'qp-5', icon: '🛵', label: 'Transport', amount: 15000, category: 'harian', bgLight: 'bg-teal-100' }
  ],
  categories: {
    makan: { name: 'Makan & Minum', icon: '🍛', limit: 0, color: '#f97316', bgLight: 'bg-orange-100' },
    tagihan: { name: 'Tagihan Kost & WiFi', icon: '🏠', limit: 0, color: '#0ea5e9', bgLight: 'bg-sky-100' },
    harian: { name: 'Kebutuhan Harian & Laundry', icon: '🧺', limit: 0, color: '#6366f1', bgLight: 'bg-indigo-100' },
    tabungan: { name: 'Dana Darurat', icon: '💰', limit: 0, color: '#10b981', bgLight: 'bg-emerald-100' },
    hiburan: { name: 'Jajan & Hiburan', icon: '🧋', limit: 0, color: '#f59e0b', bgLight: 'bg-amber-100' },
    lainlain: { name: 'Lain-lain', icon: '📦', limit: 0, color: '#64748b', bgLight: 'bg-slate-200' }
  },
  wallets: [
    { id: 'w-1', name: 'Rekening Utama (Kiriman)', type: 'bank', icon: '🏦', balance: 0 },
    { id: 'w-2', name: 'E-Wallet / QRIS Jajan', type: 'ewallet', icon: '📱', balance: 0 },
    { id: 'w-3', name: 'Dompet Tunai Kost', type: 'cash', icon: '💵', balance: 0 }
  ],
  transactions: [],
  bills: [],
  tips: [
    '💡 Masak nasi di rice cooker kamar lalu beli sayur + lauk di warteg bisa menghemat hingga Rp 300.000 sebulan!',
    '💡 Bawa botol minum sendiri dari galon kost saat ke kampus daripada beli minuman kemasan tiap hari.',
    '💡 Cuci baju harian sendiri dan gunakan jasa laundry hanya untuk sprei, jaket, atau saat musim hujan.',
    '💡 Pisahkan langsung uang bayar kost & WiFi di awal bulan agar tidak terpakai untuk jajan impulsif.',
    '💡 Manfaatkan promo makan siang atau masak bareng teman satu kost untuk patungan bahan makanan.'
  ]
};

let selectedChartCategory = null;
let currentPdfBlobUrl = null;

// Variabel koneksi Firebase Cloud Database
let db = null;
let auth = null;
let isCloudReady = false;
let isApplyingRemoteSnapshot = false;
let unsubscribeUserState = null;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'gurukos-default-app';

function updateDbStatusBadge(status, label) {
  const badge = document.getElementById('db-status-badge');
  const dot = document.getElementById('db-status-dot');
  const text = document.getElementById('db-status-text');
  if (!badge || !dot || !text) return;

  text.textContent = label;
  if (status === 'connected') {
    badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200';
    dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-500';
  } else if (status === 'error') {
    badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200';
    dot.className = 'w-1.5 h-1.5 rounded-full bg-rose-500';
  } else {
    badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200';
    dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse';
  }
}

// Hashing Kata Sandi dengan SHA-256 (Web Crypto API)
async function hashPassword(plainText) {
  const encoder = new TextEncoder();
  const data = encoder.encode('gurukos_salt_2026_' + plainText);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function createAccountDocId(emailStr) {
  return 'acc_' + emailStr.toLowerCase().trim().replace(/[^a-z0-9]/g, '_');
}

function buildSerializableUserState() {
  return {
    accountId: state.accountId,
    userName: state.userName,
    userEmail: state.userEmail,
    kostName: state.kostName,
    campusName: state.campusName,
    daysUntilPayday: state.daysUntilPayday,
    tanggalTuaMode: state.tanggalTuaMode,
    quickPresets: state.quickPresets,
    categories: state.categories,
    wallets: state.wallets,
    transactions: state.transactions,
    bills: state.bills,
    updatedAt: new Date().toISOString()
  };
}

function applyUserStateData(data) {
  if (!data || typeof data !== 'object') return;
  if (data.userName) state.userName = data.userName;
  if (data.userEmail) state.userEmail = data.userEmail;
  if (data.kostName) state.kostName = data.kostName;
  if (data.campusName) state.campusName = data.campusName;
  if (typeof data.daysUntilPayday === 'number') state.daysUntilPayday = data.daysUntilPayday;
  if (typeof data.tanggalTuaMode === 'boolean') state.tanggalTuaMode = data.tanggalTuaMode;
  if (Array.isArray(data.quickPresets)) state.quickPresets = data.quickPresets;
  if (data.categories && typeof data.categories === 'object') {
    Object.keys(state.categories).forEach(k => {
      if (data.categories[k]) {
        state.categories[k] = { ...state.categories[k], ...data.categories[k] };
      }
    });
  }
  if (Array.isArray(data.wallets)) state.wallets = data.wallets;
  if (Array.isArray(data.transactions)) state.transactions = data.transactions;
  if (Array.isArray(data.bills)) state.bills = data.bills;
}

function resetUserStateToBlank() {
  state.kostName = 'Kost Melati • Kamar B-04';
  state.campusName = 'Universitas Negeri';
  state.daysUntilPayday = 30;
  state.tanggalTuaMode = false;
  state.transactions = [];
  state.bills = [];
  Object.keys(state.categories).forEach(k => { state.categories[k].limit = 0; });
  state.wallets = [
    { id: 'w-1', name: 'Rekening Utama (Kiriman)', type: 'bank', icon: '🏦', balance: 0 },
    { id: 'w-2', name: 'E-Wallet / QRIS Jajan', type: 'ewallet', icon: '📱', balance: 0 },
    { id: 'w-3', name: 'Dompet Tunai Kost', type: 'cash', icon: '💵', balance: 0 }
  ];
}

async function saveStateToCloud() {
  if (!state.isLoggedIn || !state.accountId) return;
  if (isApplyingRemoteSnapshot) return;

  try {
    localStorage.setItem('gurukos_state_' + state.accountId, JSON.stringify(buildSerializableUserState()));
  } catch (e) {
    // Abaikan jika penyimpanan lokal dibatasi
  }

  if (!isCloudReady || !db || !auth?.currentUser) return;

  try {
    const userStateRef = doc(db, 'artifacts', appId, 'public', 'data', 'user_states', state.accountId);
    await setDoc(userStateRef, buildSerializableUserState(), { merge: true });
  } catch (err) {
    console.error('Gagal menyinkronkan ke database:', err);
  }
}

function subscribeToUserCloudState(accountId) {
  if (unsubscribeUserState) {
    unsubscribeUserState();
    unsubscribeUserState = null;
  }
  if (!isCloudReady || !db || !auth?.currentUser || !accountId) return;

  const userStateRef = doc(db, 'artifacts', appId, 'public', 'data', 'user_states', accountId);
  unsubscribeUserState = onSnapshot(
    userStateRef,
    (docSnap) => {
      if (docSnap.exists()) {
        isApplyingRemoteSnapshot = true;
        applyUserStateData(docSnap.data());
        renderAll();
        isApplyingRemoteSnapshot = false;
      }
    },
    (error) => {
      console.error('Error listener database:', error);
    }
  );
}

async function initCloudDatabase() {
  const restoreFromLocalSession = () => {
    try {
      const localActiveId = localStorage.getItem('gurukos_active_session');
      if (localActiveId) {
        const rawState = localStorage.getItem('gurukos_state_' + localActiveId);
        if (rawState) {
          state.accountId = localActiveId;
          state.isLoggedIn = true;
          applyUserStateData(JSON.parse(rawState));
          enterMainApp(true);
          return true;
        }
      }
    } catch (localErr) {
      // Abaikan jika localStorage dibatasi
    }
    return false;
  };

  try {
    if (typeof __firebase_config === 'undefined' || !__firebase_config) {
      updateDbStatusBadge('connected', 'Penyimpanan Lokal Aktif');
      restoreFromLocalSession();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updateDbStatusBadge('error', 'Mode Offline • Lokal');
      restoreFromLocalSession();
      return;
    }

    const firebaseConfig = JSON.parse(__firebase_config);
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);

    if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
      await signInWithCustomToken(auth, __initial_auth_token);
    } else {
      await signInAnonymously(auth);
    }

    isCloudReady = true;
    updateDbStatusBadge('connected', 'Cloud DB Terhubung');

    if (auth.currentUser) {
      try {
        const sessionRef = doc(db, 'artifacts', appId, 'users', auth.currentUser.uid, 'session', 'active');
        const sessionSnap = await getDoc(sessionRef);
        if (sessionSnap.exists() && sessionSnap.data().accountId) {
          const savedAccId = sessionSnap.data().accountId;
          const userStateRef = doc(db, 'artifacts', appId, 'public', 'data', 'user_states', savedAccId);
          const stateSnap = await getDoc(userStateRef);
          if (stateSnap.exists()) {
            state.accountId = savedAccId;
            state.isLoggedIn = true;
            applyUserStateData(stateSnap.data());
            subscribeToUserCloudState(savedAccId);
            enterMainApp(true);
            return;
          }
        }
      } catch (readErr) {
        const isOfflineErr = readErr && (readErr.code === 'unavailable' || /offline/i.test(String(readErr.message || '')));
        if (isOfflineErr) {
          updateDbStatusBadge('error', 'Mode Offline • Lokal');
          if (restoreFromLocalSession()) return;
        }
      }
    }
  } catch (err) {
    const isOfflineErr = err && (err.code === 'unavailable' || /offline/i.test(String(err.message || '')));
    if (isOfflineErr) {
      updateDbStatusBadge('error', 'Mode Offline • Lokal');
    } else {
      updateDbStatusBadge('error', 'Mode Lokal Cadangan');
    }
    restoreFromLocalSession();
  }
}

function setupPWAInstall() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#0A2240');
      grad.addColorStop(0.55, '#0D9488');
      grad.addColorStop(1, '#009E60');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(365, 130, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 130px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GR', 256, 265);

      ctx.fillStyle = '#FDE68A';
      ctx.font = '800 44px sans-serif';
      ctx.fillText('GuRu Kos', 256, 385);

      const iconDataUrl = canvas.toDataURL('image/png');
      const appleIcon = document.createElement('link');
      appleIcon.rel = 'apple-touch-icon';
      appleIcon.href = iconDataUrl;
      document.head.appendChild(appleIcon);

      const manifest = {
        name: 'GuRu Kos — BY GUSTI ALDI ROMADHONI',
        short_name: 'GuRu Kos',
        start_url: '.',
        display: 'standalone',
        background_color: '#eaf5f1',
        theme_color: '#009E60',
        icons: [
          { src: iconDataUrl, sizes: '512x512', type: 'image/png' }
        ]
      };
      const manifestBlob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
      const manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      manifestLink.href = URL.createObjectURL(manifestBlob);
      document.head.appendChild(manifestLink);
    }
  } catch (e) {
    // Lewati jika environment membatasi blob manifest
  }
}

function exportBackupJSON() {
  try {
    const dataStr = JSON.stringify(state, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup-GuRuKos-${state.userName.replace(/\s+/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('File cadangan data (.json) disiapkan!');
  } catch (e) {
    showToast('Gagal membuat file cadangan', 'error');
  }
}

function importBackupJSON(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.transactions)) {
        Object.assign(state, parsed);
        renderAll();
        showToast('Data cadangan berhasil dipulihkan!');
      } else {
        showToast('Format file cadangan tidak sesuai', 'error');
      }
    } catch (err) {
      showToast('File cadangan rusak atau tidak valid', 'error');
    }
  };
  reader.readAsText(file);
}

// -----------------------------------------------------------------------
// HELPER UMUM & FORMATTER
// -----------------------------------------------------------------------
function formatRupiah(amount) {
  const num = Math.round(Number(amount) || 0);
  const prefix = num < 0 ? '-Rp ' : 'Rp ';
  return prefix + Math.abs(num).toLocaleString('id-ID');
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, ''');
}

function getTodayFormatted() {
  const now = new Date();
  return now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getCurrentTimeFormatted() {
  const now = new Date();
  return now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const colors = {
    success: 'bg-navy-900 text-white border-emerald-400/50',
    warning: 'bg-amber-500 text-navy-900 border-amber-300',
    error: 'bg-rose-600 text-white border-rose-400'
  };

  const toast = document.createElement('div');
  toast.className = `${colors[type] || colors.success} px-4 py-2.5 rounded-2xl shadow-xl border text-xs font-extrabold flex items-center justify-between gap-2 animate-tab pointer-events-auto`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 2800);
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('hidden');
}

// -----------------------------------------------------------------------
// AUTENTIKASI: LOGIN, DAFTAR AKUN & LOGOUT
// -----------------------------------------------------------------------
function wipeAuthFieldsOnce() {
  const authForm = document.getElementById('auth-form');
  if (authForm) authForm.reset();

  const uniqueStamp = Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const nameInput = document.getElementById('auth-name');
  const emailInput = document.getElementById('auth-email');
  const passInput = document.getElementById('auth-password');

  [nameInput, emailInput, passInput].forEach((el, idx) => {
    if (!el) return;
    el.value = '';
    el.defaultValue = '';
    el.setAttribute('name', `gk_field_${idx}_${uniqueStamp}`);
    el.setAttribute('readonly', 'readonly');
  });

  if (passInput) {
    passInput.type = 'password';
  }

  const eyeIcon = document.getElementById('auth-pass-eye');
  if (eyeIcon) {
    eyeIcon.setAttribute('data-lucide', 'eye');
  }
}

function clearAuthFormFields() {
  wipeAuthFieldsOnce();
  setTimeout(wipeAuthFieldsOnce, 60);
  setTimeout(wipeAuthFieldsOnce, 220);
}

function toggleAuthPassword() {
  const passInput = document.getElementById('auth-password');
  const eyeIcon = document.getElementById('auth-pass-eye');
  if (!passInput) return;

  const isHidden = passInput.type === 'password';
  passInput.type = isHidden ? 'text' : 'password';
  if (eyeIcon) {
    eyeIcon.setAttribute('data-lucide', isHidden ? 'eye-off' : 'eye');
    refreshIcons();
  }
}

function toggleAuthMode() {
  state.authMode = state.authMode === 'login' ? 'register' : 'login';
  syncAuthModeUI();
}

function syncAuthModeUI() {
  const isRegister = state.authMode === 'register';

  clearAuthFormFields();

  const titleEl = document.getElementById('auth-form-title');
  const subEl = document.getElementById('auth-form-subtitle');
  const headerIcon = document.getElementById('auth-header-icon');
  const nameGroup = document.getElementById('auth-name-group');
  const nameInput = document.getElementById('auth-name');
  const submitBtn = document.getElementById('auth-submit-btn');
  const dividerText = document.getElementById('auth-divider-text');
  const switchLabel = document.getElementById('auth-switch-label');
  const switchIcon = document.getElementById('auth-switch-icon');

  if (titleEl) titleEl.textContent = isRegister ? 'Buat Akun Baru' : 'Masuk ke Akun';
  if (subEl) {
    subEl.textContent = isRegister
      ? 'Daftarkan identitas penghuni kost untuk menyimpan data'
      : 'Masuk dengan email/username yang sudah terdaftar';
  }
  if (headerIcon) headerIcon.setAttribute('data-lucide', isRegister ? 'user-plus' : 'shield-check');
  if (nameGroup) nameGroup.classList.toggle('hidden', !isRegister);
  if (nameInput) nameInput.required = isRegister;
  if (submitBtn) {
    submitBtn.innerHTML = isRegister
      ? '<span>Daftar & Masuk Aplikasi</span><i data-lucide="arrow-right" class="w-4 h-4"></i>'
      : '<span>Masuk ke Aplikasi</span><i data-lucide="arrow-right" class="w-4 h-4"></i>';
  }
  if (dividerText) dividerText.textContent = isRegister ? 'Sudah memiliki akun?' : 'Belum punya akun?';
  if (switchLabel) switchLabel.textContent = isRegister ? 'Masuk ke Akun' : 'Daftar Akun';
  if (switchIcon) switchIcon.setAttribute('data-lucide', isRegister ? 'log-in' : 'user-plus');

  refreshIcons();
}

function enterMainApp(silent = false) {
  const authScreen = document.getElementById('auth-screen');
  const mainApp = document.getElementById('main-app');

  clearAuthFormFields();

  if (authScreen) authScreen.classList.add('hidden');
  if (mainApp) mainApp.classList.remove('hidden');

  switchTab('beranda');
  renderAll();

  if (!silent) {
    showToast(`Selamat datang, ${state.userName}!`);
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const nameVal = (document.getElementById('auth-name')?.value || '').trim();
  const emailVal = (document.getElementById('auth-email')?.value || '').trim();
  const passVal = document.getElementById('auth-password')?.value || '';

  if (!emailVal || !passVal) {
    showToast('Email/username dan kata sandi wajib diisi!', 'error');
    return;
  }

  if (state.authMode === 'register' && !nameVal) {
    showToast('Nama panggilan/lengkap wajib diisi saat mendaftar!', 'error');
    return;
  }

  const accountId = createAccountDocId(emailVal);
  const passHash = await hashPassword(passVal);

  if (isCloudReady && db && auth?.currentUser) {
    try {
      const accountRef = doc(db, 'artifacts', appId, 'public', 'data', 'accounts', accountId);
      const accountSnap = await getDoc(accountRef);

      if (state.authMode === 'register') {
        if (accountSnap.exists()) {
          showToast('Email atau username sudah terdaftar! Silakan masuk.', 'error');
          return;
        }

        await setDoc(accountRef, {
          accountId,
          userName: nameVal,
          userEmail: emailVal,
          passwordHash: passHash,
          createdAt: new Date().toISOString()
        });

        state.accountId = accountId;
        state.userName = nameVal;
        state.userEmail = emailVal;
        resetUserStateToBlank();
        state.isLoggedIn = true;

        await saveStateToCloud();
        const sessionRef = doc(db, 'artifacts', appId, 'users', auth.currentUser.uid, 'session', 'active');
        await setDoc(sessionRef, { accountId, updatedAt: new Date().toISOString() });

        subscribeToUserCloudState(accountId);
        enterMainApp(true);
        showToast('Akun baru berhasil dibuat & tersimpan di database!');
      } else {
        if (!accountSnap.exists()) {
          showToast('Akun belum terdaftar! Silakan klik "Daftar Akun" terlebih dahulu.', 'error');
          return;
        }

        const accData = accountSnap.data();
        if (accData.passwordHash !== passHash) {
          showToast('Kata sandi salah! Periksa kembali kata sandi Anda.', 'error');
          return;
        }

        state.accountId = accountId;
        state.userName = accData.userName || emailVal.split('@')[0];
        state.userEmail = accData.userEmail || emailVal;
        state.isLoggedIn = true;

        const userStateRef = doc(db, 'artifacts', appId, 'public', 'data', 'user_states', accountId);
        const stateSnap = await getDoc(userStateRef);
        if (stateSnap.exists()) {
          applyUserStateData(stateSnap.data());
        } else {
          resetUserStateToBlank();
          await saveStateToCloud();
        }

        const sessionRef = doc(db, 'artifacts', appId, 'users', auth.currentUser.uid, 'session', 'active');
        await setDoc(sessionRef, { accountId, updatedAt: new Date().toISOString() });

        subscribeToUserCloudState(accountId);
        enterMainApp();
      }
      return;
    } catch (err) {
      console.error('Error autentikasi cloud:', err);
      showToast('Gagal terhubung ke server database. Mencoba penyimpanan lokal...', 'warning');
    }
  }

  try {
    const localAccounts = JSON.parse(localStorage.getItem('gurukos_accounts_local') || '{}');
    if (state.authMode === 'register') {
      if (localAccounts[accountId]) {
        showToast('Email atau username sudah terdaftar di perangkat ini!', 'error');
        return;
      }
      localAccounts[accountId] = {
        accountId,
        userName: nameVal,
        userEmail: emailVal,
        passwordHash: passHash
      };
      localStorage.setItem('gurukos_accounts_local', JSON.stringify(localAccounts));

      state.accountId = accountId;
      state.userName = nameVal;
      state.userEmail = emailVal;
      resetUserStateToBlank();
      state.isLoggedIn = true;

      localStorage.setItem('gurukos_state_' + accountId, JSON.stringify(buildSerializableUserState()));
      localStorage.setItem('gurukos_active_session', accountId);
      enterMainApp(true);
      showToast('Akun baru berhasil dibuat di perangkat!');
    } else {
      const existingLocal = localAccounts[accountId];
      if (!existingLocal) {
        showToast('Akun belum terdaftar! Klik "Daftar Akun" untuk membuat akun baru.', 'error');
        return;
      }
      if (existingLocal.passwordHash !== passHash) {
        showToast('Kata sandi salah!', 'error');
        return;
      }

      state.accountId = accountId;
      state.userName = existingLocal.userName;
      state.userEmail = existingLocal.userEmail;
      state.isLoggedIn = true;

      const savedLocalState = localStorage.getItem('gurukos_state_' + accountId);
      if (savedLocalState) {
        applyUserStateData(JSON.parse(savedLocalState));
      } else {
        resetUserStateToBlank();
      }
      localStorage.setItem('gurukos_active_session', accountId);
      enterMainApp();
    }
  } catch (localErr) {
    showToast('Terjadi kesalahan saat memproses akun.', 'error');
  }
}

async function logoutApp() {
  if (unsubscribeUserState) {
    unsubscribeUserState();
    unsubscribeUserState = null;
  }

  if (isCloudReady && db && auth?.currentUser) {
    try {
      const sessionRef = doc(db, 'artifacts', appId, 'users', auth.currentUser.uid, 'session', 'active');
      await setDoc(sessionRef, { accountId: '' });
    } catch (e) {
      // Abaikan jika offline
    }
  }

  try {
    localStorage.removeItem('gurukos_active_session');
  } catch (e) {
    // Abaikan
  }

  state.isLoggedIn = false;
  state.accountId = '';
  state.authMode = 'login';
  syncAuthModeUI();

  const authScreen = document.getElementById('auth-screen');
  const mainApp = document.getElementById('main-app');
  if (mainApp) mainApp.classList.add('hidden');
  if (authScreen) authScreen.classList.remove('hidden');

  refreshIcons();
  showToast('Berhasil keluar ke halaman masuk akun.');
}

// -----------------------------------------------------------------------
// NAVIGASI TAB UTAMA
// -----------------------------------------------------------------------
function switchTab(tabName) {
  const tabs = ['beranda', 'anggaran', 'akun', 'tagihan', 'laporan'];
  tabs.forEach(t => {
    const section = document.getElementById(`tab-${t}`);
    const navBtn = document.getElementById(`nav-${t}`);
    if (section) {
      section.classList.toggle('hidden', t !== tabName);
    }
    if (navBtn) {
      if (t === tabName) {
        navBtn.className = 'nav-btn flex flex-col items-center gap-1 py-1.5 px-2 rounded-xl text-emerald-600 font-extrabold transition relative';
      } else {
        navBtn.className = 'nav-btn flex flex-col items-center gap-1 py-1.5 px-2 rounded-xl text-slate-400 hover:text-navy-900 font-semibold transition relative';
      }
    }
  });

  const scrollArea = document.getElementById('main-scroll');
  if (scrollArea) scrollArea.scrollTop = 0;
  refreshIcons();
}

// -----------------------------------------------------------------------
// KALKULASI FINANSIAL & RENDER TAB 1: BERANDA
// -----------------------------------------------------------------------
function getFinancialSummary() {
  const totalIncome = state.transactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const totalExpense = state.transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const balance = totalIncome - totalExpense;
  const days = Math.max(1, Number(state.daysUntilPayday) || 30);
  const usableBalance = state.tanggalTuaMode ? Math.floor(balance * 0.8) : balance;
  const dailySafe = usableBalance > 0 ? Math.floor(usableBalance / days) : 0;

  const todayStr = getTodayFormatted();
  const todaySpent = state.transactions
    .filter(t => t.type === 'expense' && (t.isToday || t.date === todayStr))
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  return { totalIncome, totalExpense, balance, usableBalance, dailySafe, todaySpent, days };
}

function getCategorySpentMap() {
  const map = {};
  state.transactions.forEach(t => {
    if (t.type === 'expense') {
      const cat = t.category || 'lainlain';
      map[cat] = (map[cat] || 0) + (Number(t.amount) || 0);
    }
  });
  return map;
}

function toggleHideBalance() {
  state.hideBalance = !state.hideBalance;
  renderDashboard();
  refreshIcons();
}

function renderDashboard() {
  const { balance, dailySafe, todaySpent, days } = getFinancialSummary();

  const greetingEl = document.getElementById('user-greeting');
  const headerDaysEl = document.getElementById('header-days-badge');
  const cardDaysEl = document.getElementById('card-days-pill');
  const balEl = document.getElementById('total-balance-display');
  const eyeEl = document.getElementById('eye-icon');
  const dailySafeEl = document.getElementById('daily-safe-amount');
  const dailyDaysHintEl = document.getElementById('daily-days-hint');
  const statusPillEl = document.getElementById('daily-status-pill');
  const todaySpentEl = document.getElementById('today-spent-text');
  const todayRemEl = document.getElementById('today-rem-text');
  const todayBarEl = document.getElementById('today-progress-bar');

  if (greetingEl) greetingEl.textContent = `Halo, ${state.userName} 👋`;
  if (headerDaysEl) headerDaysEl.textContent = `H-${days}`;
  if (cardDaysEl) cardDaysEl.textContent = `H-${days} Kiriman`;

  if (balEl) {
    balEl.textContent = state.hideBalance ? 'Rp •••••••' : formatRupiah(balance);
  }
  if (eyeEl) {
    eyeEl.setAttribute('data-lucide', state.hideBalance ? 'eye-off' : 'eye');
  }

  if (dailySafeEl) {
    dailySafeEl.innerHTML = state.hideBalance
      ? 'Rp ••••• <span class="text-xs font-medium text-emerald-100">/ hari</span>'
      : `${formatRupiah(dailySafe)} <span class="text-xs font-medium text-emerald-100">/ hari</span>`;
  }
  if (dailyDaysHintEl) dailyDaysHintEl.textContent = `÷ ${days} hari`;

  const todayRem = Math.max(0, dailySafe - todaySpent);
  if (todaySpentEl) todaySpentEl.textContent = state.hideBalance ? 'Rp •••' : formatRupiah(todaySpent);
  if (todayRemEl) todayRemEl.textContent = state.hideBalance ? 'Sisa Rp •••' : `Sisa ${formatRupiah(todayRem)}`;

  const pct = dailySafe > 0 ? Math.min(100, Math.round((todaySpent / dailySafe) * 100)) : (todaySpent > 0 ? 100 : 0);
  if (todayBarEl) {
    todayBarEl.style.width = `${pct}%`;
    todayBarEl.className = `h-full rounded-full transition-all duration-500 ${
      pct >= 100 ? 'bg-rose-400' : pct >= 75 ? 'bg-amber-300' : 'bg-gold-400'
    }`;
  }

  if (statusPillEl) {
    if (balance <= 0) {
      statusPillEl.textContent = 'Belum Ada Saldo';
      statusPillEl.className = 'text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-white/20 text-emerald-50 border border-white/25';
    } else if (todaySpent > dailySafe) {
      statusPillEl.textContent = 'Over Jatah Hari Ini!';
      statusPillEl.className = 'text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-rose-500/80 text-white border border-rose-300/50';
    } else if (pct >= 75) {
      statusPillEl.textContent = 'Mulai Waspada';
      statusPillEl.className = 'text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-400 text-navy-900';
    } else {
      statusPillEl.textContent = 'Aman Terkendali ✓';
      statusPillEl.className = 'text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-400/25 text-emerald-100 border border-emerald-300/40';
    }
  }

  renderQuickPresets();
  renderTransactionList();
}

// -----------------------------------------------------------------------
// CATAT CEPAT 1-TAP
// -----------------------------------------------------------------------
function renderQuickPresets() {
  const listEl = document.getElementById('quick-presets-list');
  const editBtn = document.getElementById('qp-edit-toggle-btn');
  const editIcon = document.getElementById('qp-edit-toggle-icon');
  const editLabel = document.getElementById('qp-edit-toggle-label');

  if (editBtn && editIcon && editLabel) {
    if (state.isEditingQuickPresets) {
      editBtn.className = 'h-7 px-2.5 rounded-xl bg-amber-500 text-navy-900 border border-amber-400 text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition active:scale-95';
      editIcon.setAttribute('data-lucide', 'check');
      editLabel.textContent = 'Selesai';
    } else {
      editBtn.className = 'h-7 px-2.5 rounded-xl bg-white hover:bg-amber-50 text-navy-900 border border-slate-200/90 text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition active:scale-95';
      editIcon.setAttribute('data-lucide', 'pencil');
      editLabel.textContent = 'Edit';
    }
  }

  if (!listEl) return;

  if (state.quickPresets.length === 0) {
    listEl.innerHTML = `
      <button type="button" onclick="openQuickPresetModal()" class="w-full py-4 rounded-2xl border border-dashed border-slate-300 bg-white/80 text-xs font-bold text-slate-500 hover:text-emerald-700 hover:border-emerald-400 transition">
        + Tambah Pintasan Catat Cepat Pertama
      </button>
    `;
    return;
  }

  listEl.innerHTML = state.quickPresets.map(qp => {
    if (state.isEditingQuickPresets) {
      return `
        <div class="relative shrink-0 w-[92px] bg-amber-50/90 border-2 border-dashed border-amber-400 rounded-2xl p-2.5 flex flex-col items-center text-center shadow-2xs">
          <button type="button" onclick="deleteQuickPreset('${qp.id}')" title="Hapus pintasan" class="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] font-black flex items-center justify-center shadow-sm">
            −
          </button>
          <button type="button" onclick="openQuickPresetModal('${qp.id}')" class="w-full flex flex-col items-center">
            <span class="w-10 h-10 rounded-xl ${qp.bgLight || 'bg-white'} flex items-center justify-center text-lg mb-1.5">${qp.icon}</span>
            <span class="text-[11px] font-extrabold text-navy-900 truncate w-full">${escapeHtml(qp.label)}</span>
            <span class="text-[10px] font-bold text-amber-700 mt-0.5">Ubah ✎</span>
          </button>
        </div>
      `;
    }

    return `
      <button type="button" onclick="triggerQuickPreset('${qp.id}')" class="shrink-0 w-[92px] bg-white hover:bg-emerald-50/70 border border-slate-200/80 rounded-2xl p-2.5 flex flex-col items-center text-center shadow-2xs transition active:scale-95">
        <span class="w-10 h-10 rounded-xl ${qp.bgLight || 'bg-emerald-50'} flex items-center justify-center text-lg mb-1.5">${qp.icon}</span>
        <span class="text-[11px] font-extrabold text-navy-900 truncate w-full">${escapeHtml(qp.label)}</span>
        <span class="text-[10px] font-extrabold text-emerald-600 mt-0.5">${formatRupiah(qp.amount)}</span>
      </button>
    `;
  }).join('');
}

function toggleQuickPresetEditMode() {
  state.isEditingQuickPresets = !state.isEditingQuickPresets;
  renderQuickPresets();
  refreshIcons();
}

function triggerQuickPreset(qpId) {
  const preset = state.quickPresets.find(q => q.id === qpId);
  if (!preset) return;

  state.transactions.unshift({
    id: 'tx-' + Date.now(),
    title: preset.label,
    category: preset.category || 'lainlain',
    type: 'expense',
    amount: Number(preset.amount) || 0,
    date: getTodayFormatted(),
    time: getCurrentTimeFormatted(),
    isToday: true
  });

  renderAll();
  showToast(`${preset.icon} ${preset.label} (-${formatRupiah(preset.amount)}) dicatat!`);
}

function openQuickPresetModal(editId = null) {
  const modal = document.getElementById('modal-quick-preset');
  const titleEl = document.getElementById('qp-modal-title');
  const idInput = document.getElementById('qp-edit-id');
  const labelInput = document.getElementById('qp-label-input');
  const amountInput = document.getElementById('qp-amount-input');
  const catInput = document.getElementById('qp-category-input');
  const delBtn = document.getElementById('qp-delete-modal-btn');
  const submitBtn = document.getElementById('qp-submit-btn');

  if (!modal) return;

  if (editId) {
    const existing = state.quickPresets.find(q => q.id === editId);
    if (existing) {
      titleEl.textContent = 'Edit Catat Cepat 1-Tap';
      idInput.value = existing.id;
      labelInput.value = existing.label;
      amountInput.value = existing.amount;
      catInput.value = existing.category || 'makan';
      selectQuickPresetIcon(existing.icon || '🍛');
      delBtn.classList.remove('hidden');
      submitBtn.textContent = 'Simpan Perubahan';
    }
  } else {
    titleEl.textContent = 'Tambah Catat Cepat 1-Tap';
    idInput.value = '';
    labelInput.value = '';
    amountInput.value = '';
    catInput.value = 'makan';
    selectQuickPresetIcon('🍛');
    delBtn.classList.add('hidden');
    submitBtn.textContent = 'Tambah ke Catat Cepat';
  }

  renderQuickPresetManageList();
  modal.classList.remove('hidden');
  refreshIcons();
}

function selectQuickPresetIcon(emoji) {
  const iconInput = document.getElementById('qp-icon-input');
  if (iconInput) iconInput.value = emoji;

  document.querySelectorAll('.qp-emoji-btn').forEach(btn => {
    if (btn.getAttribute('data-emoji') === emoji) {
      btn.className = 'qp-emoji-btn py-2 rounded-xl border-2 border-emerald-500 bg-emerald-50 text-lg flex items-center justify-center transition';
    } else {
      btn.className = 'qp-emoji-btn py-2 rounded-xl border border-slate-200 bg-slate-50 text-lg flex items-center justify-center transition';
    }
  });
}

function saveQuickPreset(event) {
  event.preventDefault();
  const editId = document.getElementById('qp-edit-id').value;
  const icon = document.getElementById('qp-icon-input').value || '🍛';
  const label = document.getElementById('qp-label-input').value.trim();
  const amount = Math.max(500, Number(document.getElementById('qp-amount-input').value) || 0);
  const category = document.getElementById('qp-category-input').value || 'makan';
  const bgLight = (state.categories[category] && state.categories[category].bgLight) || 'bg-emerald-50';

  if (!label) return;

  if (editId) {
    const idx = state.quickPresets.findIndex(q => q.id === editId);
    if (idx !== -1) {
      state.quickPresets[idx] = { ...state.quickPresets[idx], icon, label, amount, category, bgLight };
      showToast(`Pintasan "${label}" diperbarui!`);
    }
  } else {
    state.quickPresets.push({
      id: 'qp-' + Date.now(),
      icon,
      label,
      amount,
      category,
      bgLight
    });
    showToast(`"${label}" ditambahkan ke Catat Cepat 1-Tap!`);
  }

  closeModal('modal-quick-preset');
  renderAll();
}

function deleteQuickPreset(qpId) {
  state.quickPresets = state.quickPresets.filter(q => q.id !== qpId);
  renderAll();
  renderQuickPresetManageList();
  showToast('Pintasan Catat Cepat dihapus');
}

function deleteQuickPresetFromModal() {
  const editId = document.getElementById('qp-edit-id').value;
  if (editId) {
    deleteQuickPreset(editId);
    closeModal('modal-quick-preset');
  }
}

function renderQuickPresetManageList() {
  const listEl = document.getElementById('qp-manage-list');
  const countEl = document.getElementById('qp-manage-count');
  if (countEl) countEl.textContent = `${state.quickPresets.length} item`;
  if (!listEl) return;

  listEl.innerHTML = state.quickPresets.map(qp => `
    <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-base">${qp.icon}</span>
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(qp.label)}</p>
          <p class="text-[10px] font-bold text-emerald-600">${formatRupiah(qp.amount)}</p>
        </div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="openQuickPresetModal('${qp.id}')" class="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-extrabold text-navy-900 hover:bg-amber-50">
          Edit
        </button>
        <button type="button" onclick="deleteQuickPreset('${qp.id}')" class="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10px] font-extrabold text-rose-600 hover:bg-rose-100">
          Hapus
        </button>
      </div>
    </div>
  `).join('');
}

// -----------------------------------------------------------------------
// RIWAYAT TRANSAKSI & MODAL + CATAT
// -----------------------------------------------------------------------
function setTxFilter(filter) {
  state.txFilter = filter;
  ['all', 'expense', 'income'].forEach(f => {
    const btn = document.getElementById(`filter-${f}`);
    if (!btn) return;
    btn.className = f === filter
      ? 'px-2.5 py-1 rounded-lg bg-white text-navy-900 shadow-xs transition'
      : 'px-2.5 py-1 rounded-lg text-slate-500 hover:text-navy-900 transition';
  });
  renderTransactionList();
  refreshIcons();
}

function renderTransactionList() {
  const listEl = document.getElementById('transaction-list');
  if (!listEl) return;

  const filtered = state.transactions.filter(tx => {
    if (state.txFilter === 'all') return true;
    return tx.type === state.txFilter;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="text-center py-6 space-y-1">
        <p class="text-xs font-extrabold text-slate-500">Belum ada transaksi tercatat</p>
        <p class="text-[11px] text-slate-400">Ketuk tombol <strong>+ Catat</strong> di kanan bawah untuk mencatat pemasukan kiriman atau pengeluaran</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered.map(tx => {
    const isIncome = tx.type === 'income';
    const cat = state.categories[tx.category] || state.categories.lainlain;
    const iconEmoji = isIncome ? '💸' : cat.icon;
    const iconBg = isIncome ? 'bg-emerald-100' : cat.bgLight;
    const subtitle = isIncome ? 'Pemasukan / Kiriman' : cat.name;

    return `
      <div class="flex items-center justify-between p-2.5 rounded-2xl bg-slate-50/80 hover:bg-slate-100/80 border border-slate-100 transition group">
        <div class="flex items-center gap-3 min-w-0">
          <span class="w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center text-lg shrink-0">${iconEmoji}</span>
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(tx.title)}</p>
            <p class="text-[10px] text-slate-400 font-medium">${escapeHtml(subtitle)} • ${escapeHtml(tx.date || getTodayFormatted())}</p>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0 ml-2">
          <span class="text-xs font-black ${isIncome ? 'text-emerald-600' : 'text-rose-600'}">
            ${isIncome ? '+' : '-'}${formatRupiah(tx.amount)}
          </span>
          <button type="button" onclick="deleteTransaction('${tx.id}')" title="Hapus transaksi" class="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function deleteTransaction(txId) {
  state.transactions = state.transactions.filter(t => t.id !== txId);
  renderAll();
  showToast('Transaksi dihapus');
}

function openAddTxModal() {
  const modal = document.getElementById('modal-add-tx');
  const amountInput = document.getElementById('tx-amount');
  const titleInput = document.getElementById('tx-title');
  if (amountInput) amountInput.value = '';
  if (titleInput) titleInput.value = '';
  setTxType('expense');
  if (modal) modal.classList.remove('hidden');
  refreshIcons();
}

function setTxType(type) {
  state.newTxType = type;
  const expBtn = document.getElementById('tx-type-expense');
  const incBtn = document.getElementById('tx-type-income');
  const catWrap = document.getElementById('tx-category-wrapper');

  if (expBtn && incBtn) {
    if (type === 'expense') {
      expBtn.className = 'py-2 rounded-xl text-xs font-extrabold bg-white text-rose-600 shadow-xs transition';
      incBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 transition';
    } else {
      expBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 transition';
      incBtn.className = 'py-2 rounded-xl text-xs font-extrabold bg-white text-emerald-600 shadow-xs transition';
    }
  }
  if (catWrap) {
    catWrap.classList.toggle('hidden', type === 'income');
  }
}

function submitTransaction(event) {
  event.preventDefault();
  const amount = Math.max(500, Number(document.getElementById('tx-amount').value) || 0);
  const title = document.getElementById('tx-title').value.trim();
  const category = document.getElementById('tx-category').value || 'makan';

  if (!title || amount <= 0) return;

  state.transactions.unshift({
    id: 'tx-' + Date.now(),
    title,
    category: state.newTxType === 'income' ? 'pemasukan' : category,
    type: state.newTxType,
    amount,
    date: getTodayFormatted(),
    time: getCurrentTimeFormatted(),
    isToday: true
  });

  closeModal('modal-add-tx');
  renderAll();
  showToast(
    state.newTxType === 'income'
      ? `Pemasukan +${formatRupiah(amount)} ditambahkan!`
      : `Pengeluaran -${formatRupiah(amount)} tercatat!`
  );
}

// -----------------------------------------------------------------------
// RENDER TAB 2: POS KOST
// -----------------------------------------------------------------------
function changeDaysRemaining(delta) {
  state.daysUntilPayday = Math.min(60, Math.max(1, (Number(state.daysUntilPayday) || 30) + delta));
  renderAll();
}

function renderBudgets() {
  const daysValEl = document.getElementById('budget-days-value');
  const totalSummaryEl = document.getElementById('total-budget-summary');
  const listEl = document.getElementById('budget-categories-list');

  if (daysValEl) daysValEl.textContent = state.daysUntilPayday;

  const spentMap = getCategorySpentMap();
  const catEntries = Object.entries(state.categories);
  const totalLimit = catEntries.reduce((sum, [, c]) => sum + (Number(c.limit) || 0), 0);

  if (totalSummaryEl) totalSummaryEl.textContent = `Total ${formatRupiah(totalLimit)}`;
  if (!listEl) return;

  listEl.innerHTML = catEntries.map(([id, cat]) => {
    const spent = spentMap[id] || 0;
    const limit = Number(cat.limit) || 0;
    const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : (spent > 0 ? 100 : 0);
    const isOver = limit > 0 && spent > limit;

    return `
      <div class="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-2xs space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-10 h-10 rounded-2xl ${cat.bgLight} flex items-center justify-center text-lg shrink-0">${cat.icon}</span>
            <div class="min-w-0">
              <h4 class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(cat.name)}</h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Terpakai <strong class="${isOver ? 'text-rose-600' : 'text-navy-900'}">${formatRupiah(spent)}</strong> dari ${formatRupiah(limit)}
              </p>
            </div>
          </div>
          <button type="button" onclick="openEditSingleBudgetModal('${id}')" class="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-emerald-50 text-navy-900 hover:text-emerald-700 border border-slate-200 text-[11px] font-extrabold shrink-0 transition">
            Atur ✎
          </button>
        </div>

        <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all duration-500 ${isOver ? 'bg-rose-500' : ''}" style="width: ${pct}%; ${isOver ? '' : `background-color: ${cat.color}`}"></div>
        </div>
      </div>
    `;
  }).join('');
}

function openEditSingleBudgetModal(catId) {
  const cat = state.categories[catId];
  if (!cat) return;
  document.getElementById('edit-budget-cat-id').value = catId;
  document.getElementById('edit-budget-title').textContent = `Batas Pos ${cat.icon} ${cat.name}`;
  document.getElementById('edit-budget-limit-input').value = cat.limit || 0;
  document.getElementById('modal-edit-budget').classList.remove('hidden');
  refreshIcons();
}

function saveSingleBudget(event) {
  event.preventDefault();
  const catId = document.getElementById('edit-budget-cat-id').value;
  const newLimit = Math.max(0, Number(document.getElementById('edit-budget-limit-input').value) || 0);
  if (state.categories[catId]) {
    state.categories[catId].limit = newLimit;
    closeModal('modal-edit-budget');
    renderAll();
    showToast(`Batas anggaran ${state.categories[catId].name} diperbarui!`);
  }
}

function openEditTotalBudgetModal() {
  const catEntries = Object.entries(state.categories);
  const currentTotal = catEntries.reduce((s, [, c]) => s + (Number(c.limit) || 0), 0);
  const masterInput = document.getElementById('total-budget-master-input');
  const breakdownContainer = document.getElementById('total-budget-breakdown-inputs');

  if (masterInput) masterInput.value = currentTotal;
  if (breakdownContainer) {
    breakdownContainer.innerHTML = catEntries.map(([id, cat]) => `
      <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70 gap-2">
        <span class="text-xs font-extrabold text-navy-900 truncate">${cat.icon} ${escapeHtml(cat.name)}</span>
        <input type="number" min="0" step="5000" data-cat-limit-id="${id}" value="${cat.limit || 0}" class="w-28 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-black text-right text-navy-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
      </div>
    `).join('');
  }

  document.getElementById('modal-edit-total-budget').classList.remove('hidden');
  refreshIcons();
}

function onMasterTotalBudgetInput(rawVal) {
  const total = Math.max(0, Number(rawVal) || 0);
  const ratios = {
    makan: 0.35,
    tagihan: 0.30,
    harian: 0.12,
    tabungan: 0.10,
    hiburan: 0.08,
    lainlain: 0.05
  };

  document.querySelectorAll('[data-cat-limit-id]').forEach(inp => {
    const catId = inp.getAttribute('data-cat-limit-id');
    const ratio = ratios[catId] || 0;
    inp.value = Math.round((total * ratio) / 1000) * 1000;
  });
}

function applyQuickTotalPreset(amount) {
  const masterInput = document.getElementById('total-budget-master-input');
  if (masterInput) masterInput.value = amount;
  onMasterTotalBudgetInput(amount);
}

function saveTotalBudget(event) {
  event.preventDefault();
  document.querySelectorAll('[data-cat-limit-id]').forEach(inp => {
    const catId = inp.getAttribute('data-cat-limit-id');
    if (state.categories[catId]) {
      state.categories[catId].limit = Math.max(0, Number(inp.value) || 0);
    }
  });
  closeModal('modal-edit-total-budget');
  renderAll();
  showToast('Total & rincian pos anggaran kost disimpan!');
}

// -----------------------------------------------------------------------
// RENDER TAB 3: PENGELOLA AKUN & DOMPET
// -----------------------------------------------------------------------
function renderAccount() {
  const initialsEl = document.getElementById('account-avatar-initials');
  const nameEl = document.getElementById('account-display-name');
  const emailEl = document.getElementById('account-display-email');
  const kostEl = document.getElementById('account-display-kost');
  const campusEl = document.getElementById('account-display-campus');
  const cycleHintEl = document.getElementById('account-cycle-hint');
  const walletsListEl = document.getElementById('account-wallets-list');
  const walletsTotalEl = document.getElementById('account-wallets-total');

  const initials = (state.userName || 'GK')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('') || 'GK';

  if (initialsEl) initialsEl.textContent = initials;
  if (nameEl) nameEl.textContent = state.userName;
  if (emailEl) emailEl.textContent = state.userEmail;
  if (kostEl) kostEl.textContent = state.kostName;
  if (campusEl) campusEl.textContent = state.campusName;
  if (cycleHintEl) cycleHintEl.textContent = `Target bertahan hidup: H-${state.daysUntilPayday} menuju kiriman`;

  const totalWallet = state.wallets.reduce((s, w) => s + (Number(w.balance) || 0), 0);
  if (walletsTotalEl) walletsTotalEl.textContent = formatRupiah(totalWallet);

  if (walletsListEl) {
    if (state.wallets.length === 0) {
      walletsListEl.innerHTML = `<p class="text-xs text-slate-400 text-center py-3">Belum ada akun penyimpanan.</p>`;
    } else {
      walletsListEl.innerHTML = state.wallets.map(w => `
        <div class="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-9 h-9 rounded-xl bg-white border border-slate-200/70 flex items-center justify-center text-base shrink-0">${w.icon || '🏦'}</span>
            <div class="min-w-0">
              <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(w.name)}</p>
              <p class="text-xs font-black text-emerald-600 mt-0.5">${formatRupiah(w.balance)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="openWalletModal('${w.id}')" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 text-navy-900 border border-slate-200 text-[11px] font-extrabold">
              Edit
            </button>
            <button type="button" onclick="deleteWallet('${w.id}')" class="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `).join('');
    }
  }
}

function openEditProfileModal() {
  document.getElementById('profile-input-name').value = state.userName;
  document.getElementById('profile-input-email').value = state.userEmail;
  document.getElementById('profile-input-kost').value = state.kostName;
  document.getElementById('profile-input-campus').value = state.campusName;
  document.getElementById('modal-edit-profile').classList.remove('hidden');
  refreshIcons();
}

function saveProfile(event) {
  event.preventDefault();
  state.userName = document.getElementById('profile-input-name').value.trim() || state.userName;
  state.userEmail = document.getElementById('profile-input-email').value.trim() || state.userEmail;
  state.kostName = document.getElementById('profile-input-kost').value.trim() || state.kostName;
  state.campusName = document.getElementById('profile-input-campus').value.trim() || state.campusName;
  closeModal('modal-edit-profile');
  renderAll();
  showToast('Profil penghuni kost berhasil diperbarui!');
}

function openWalletModal(editId = null) {
  const titleEl = document.getElementById('wallet-modal-title');
  const idInput = document.getElementById('wallet-edit-id');
  const nameInput = document.getElementById('wallet-input-name');
  const typeInput = document.getElementById('wallet-input-type');
  const balInput = document.getElementById('wallet-input-balance');

  if (editId) {
    const w = state.wallets.find(item => item.id === editId);
    if (w) {
      titleEl.textContent = 'Edit Akun Dompet';
      idInput.value = w.id;
      nameInput.value = w.name;
      typeInput.value = w.type || 'bank';
      balInput.value = w.balance || 0;
    }
  } else {
    titleEl.textContent = 'Tambah Akun Penyimpanan';
    idInput.value = '';
    nameInput.value = '';
    typeInput.value = 'bank';
    balInput.value = '';
  }

  document.getElementById('modal-wallet').classList.remove('hidden');
  refreshIcons();
}

function saveWallet(event) {
  event.preventDefault();
  const editId = document.getElementById('wallet-edit-id').value;
  const name = document.getElementById('wallet-input-name').value.trim();
  const type = document.getElementById('wallet-input-type').value;
  const balance = Math.max(0, Number(document.getElementById('wallet-input-balance').value) || 0);
  const iconMap = { bank: '🏦', ewallet: '📱', cash: '💵' };

  if (!name) return;

  if (editId) {
    const idx = state.wallets.findIndex(w => w.id === editId);
    if (idx !== -1) {
      state.wallets[idx] = { ...state.wallets[idx], name, type, icon: iconMap[type] || '🏦', balance };
      showToast(`Akun "${name}" diperbarui!`);
    }
  } else {
    state.wallets.push({
      id: 'w-' + Date.now(),
      name,
      type,
      icon: iconMap[type] || '🏦',
      balance
    });
    showToast(`Akun "${name}" ditambahkan!`);
  }

  closeModal('modal-wallet');
  renderAll();
}

function deleteWallet(walletId) {
  state.wallets = state.wallets.filter(w => w.id !== walletId);
  renderAll();
  showToast('Akun dompet dihapus');
}

function openChangePasswordModal() {
  document.getElementById('new-password-input').value = '';
  document.getElementById('confirm-password-input').value = '';
  document.getElementById('modal-change-password').classList.remove('hidden');
  refreshIcons();
}

function openResetConfirmModal() {
  document.getElementById('modal-reset-confirm').classList.remove('hidden');
  refreshIcons();
}

function confirmResetAllData() {
  resetUserStateToBlank();
  closeModal('modal-reset-confirm');
  renderAll();
  showToast('Seluruh angka dikembalikan ke pengaturan awal (Rp 0)!');
}

async function saveNewPassword(event) {
  event.preventDefault();
  const p1 = document.getElementById('new-password-input').value;
  const p2 = document.getElementById('confirm-password-input').value;
  if (p1 !== p2) {
    showToast('Konfirmasi kata sandi tidak cocok!', 'error');
    return;
  }

  const newHash = await hashPassword(p1);

  if (state.accountId) {
    try {
      const localAccounts = JSON.parse(localStorage.getItem('gurukos_accounts_local') || '{}');
      if (localAccounts[state.accountId]) {
        localAccounts[state.accountId].passwordHash = newHash;
        localStorage.setItem('gurukos_accounts_local', JSON.stringify(localAccounts));
      }
    } catch (e) {}
  }

  if (isCloudReady && db && auth?.currentUser && state.accountId) {
    try {
      const accountRef = doc(db, 'artifacts', appId, 'public', 'data', 'accounts', state.accountId);
      await updateDoc(accountRef, { passwordHash: newHash });
      closeModal('modal-change-password');
      showToast('Kata sandi baru tersimpan di database!');
    } catch (err) {
      console.error('Gagal memperbarui kata sandi:', err);
      showToast('Gagal menyimpan kata sandi ke database.', 'error');
    }
  } else {
    closeModal('modal-change-password');
    showToast('Kata sandi akun diperbarui!');
  }
}

// -----------------------------------------------------------------------
// RENDER TAB 4: PENGINGAT TAGIHAN KOST & KALKULATOR PATUNGAN
// -----------------------------------------------------------------------
function renderBills() {
  const listEl = document.getElementById('bills-list');
  const badgeEl = document.getElementById('unpaid-count-badge');
  const dotEl = document.getElementById('unpaid-bill-dot');
  const editBtn = document.getElementById('bill-edit-toggle-btn');
  const editIcon = document.getElementById('bill-edit-toggle-icon');
  const editLabel = document.getElementById('bill-edit-toggle-label');

  const unpaidCount = state.bills.filter(b => !b.paid).length;

  if (badgeEl) {
    if (state.bills.length === 0) {
      badgeEl.textContent = '0 Tagihan';
      badgeEl.className = 'text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600';
    } else if (unpaidCount > 0) {
      badgeEl.textContent = `${unpaidCount} Belum Lunas`;
      badgeEl.className = 'text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200';
    } else {
      badgeEl.textContent = 'Semua Lunas ✓';
      badgeEl.className = 'text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200';
    }
  }

  if (dotEl) {
    dotEl.classList.toggle('hidden', unpaidCount === 0);
  }

  if (editBtn && editIcon && editLabel) {
    if (state.isEditingBills) {
      editBtn.className = 'h-7 px-2.5 rounded-xl bg-amber-500 text-navy-900 border border-amber-400 text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition active:scale-95';
      editIcon.setAttribute('data-lucide', 'check');
      editLabel.textContent = 'Selesai';
    } else {
      editBtn.className = 'h-7 px-2.5 rounded-xl bg-white hover:bg-amber-50 text-navy-900 border border-slate-200/90 text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition active:scale-95';
      editIcon.setAttribute('data-lucide', 'pencil');
      editLabel.textContent = 'Edit';
    }
  }

  if (!listEl) return;

  if (state.bills.length === 0) {
    listEl.innerHTML = `
      <div class="bg-white/90 border border-dashed border-slate-300 rounded-3xl p-5 text-center space-y-1">
        <p class="text-xs font-extrabold text-navy-900">Belum ada pengingat tagihan kost</p>
        <p class="text-[11px] text-slate-500">Ketuk tombol <strong>+</strong> di kanan atas untuk mencatat sewa kamar, WiFi, atau listrik</p>
      </div>
    `;
    refreshIcons();
    return;
  }

  listEl.innerHTML = state.bills.map(b => {
    if (state.isEditingBills) {
      return `
        <div class="bg-amber-50/70 rounded-3xl p-3.5 border-2 border-dashed border-amber-400 flex items-center justify-between gap-2.5 shadow-2xs">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-11 h-11 rounded-2xl bg-white border border-amber-200 flex items-center justify-center text-xl shrink-0">${b.icon || '🏠'}</span>
            <div class="min-w-0">
              <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(b.title)}</p>
              <p class="text-[11px] text-slate-500 truncate">${escapeHtml(b.due)}</p>
              <p class="text-xs font-black text-navy-900 mt-0.5">${formatRupiah(b.amount)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="openBillModal('${b.id}')" class="px-2.5 py-2 rounded-xl bg-white hover:bg-amber-100 text-navy-900 border border-slate-200 text-[11px] font-extrabold transition">
              Ubah ✎
            </button>
            <button type="button" onclick="deleteBill('${b.id}')" title="Hapus tagihan" class="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      `;
    }

    const isPaid = Boolean(b.paid);
    return `
      <div class="${isPaid ? 'bg-emerald-50/60 border-emerald-200/80' : 'bg-white border-slate-200/80'} rounded-3xl p-3.5 border shadow-2xs flex items-center justify-between gap-2.5 transition">
        <div class="flex items-center gap-3 min-w-0">
          <span class="w-11 h-11 rounded-2xl ${isPaid ? 'bg-emerald-100' : 'bg-amber-50'} flex items-center justify-center text-xl shrink-0">${b.icon || '🏠'}</span>
          <div class="min-w-0">
            <p class="text-xs font-extrabold ${isPaid ? 'line-through text-slate-400' : 'text-navy-900'} truncate">${escapeHtml(b.title)}</p>
            <p class="text-[11px] text-slate-500 truncate mt-0.5">${isPaid ? `Sudah dibayar ${escapeHtml(b.paidDate || getTodayFormatted())}` : escapeHtml(b.due)}</p>
            <p class="text-xs font-black ${isPaid ? 'text-emerald-600' : 'text-navy-900'} mt-0.5">${formatRupiah(b.amount)}</p>
          </div>
        </div>
        <button type="button" onclick="toggleBillPaid('${b.id}')" class="${isPaid ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'} px-3 py-2 rounded-xl text-[11px] font-extrabold shrink-0 transition active:scale-95">
          ${isPaid ? 'Lunas ✓' : 'Tandai Lunas'}
        </button>
      </div>
    `;
  }).join('');

  refreshIcons();
}

function toggleBillEditMode() {
  state.isEditingBills = !state.isEditingBills;
  renderBills();
  refreshIcons();
}

function toggleBillPaid(billId) {
  const bill = state.bills.find(b => b.id === billId);
  if (!bill) return;

  bill.paid = !bill.paid;
  if (bill.paid) {
    bill.paidDate = getTodayFormatted();
    state.transactions.unshift({
      id: 'tx-bill-' + bill.id + '-' + Date.now(),
      billRefId: bill.id,
      title: `Bayar ${bill.title}`,
      category: bill.category || 'tagihan',
      type: 'expense',
      amount: bill.amount,
      date: getTodayFormatted(),
      time: getCurrentTimeFormatted(),
      isToday: true
    });
    showToast(`Tagihan "${bill.title}" lunas & tercatat di pengeluaran!`);
  } else {
    state.transactions = state.transactions.filter(t => t.billRefId !== bill.id);
    showToast(`Status tagihan "${bill.title}" dikembalikan ke belum lunas`);
  }

  renderAll();
}

function openBillModal(editId = null) {
  const modal = document.getElementById('modal-bill');
  const titleEl = document.getElementById('bill-modal-title');
  const idInput = document.getElementById('bill-edit-id');
  const nameInput = document.getElementById('bill-title-input');
  const amountInput = document.getElementById('bill-amount-input');
  const dueInput = document.getElementById('bill-due-input');
  const catInput = document.getElementById('bill-category-input');
  const delBtn = document.getElementById('bill-delete-modal-btn');
  const submitBtn = document.getElementById('bill-submit-btn');

  if (!modal) return;

  if (editId) {
    const existing = state.bills.find(b => b.id === editId);
    if (existing) {
      titleEl.textContent = 'Edit Pengingat Tagihan';
      idInput.value = existing.id;
      nameInput.value = existing.title;
      amountInput.value = existing.amount;
      dueInput.value = existing.due;
      catInput.value = existing.category || 'tagihan';
      selectBillIcon(existing.icon || '🏠');
      delBtn.classList.remove('hidden');
      submitBtn.textContent = 'Simpan Perubahan';
    }
  } else {
    titleEl.textContent = 'Tambah Pengingat Tagihan';
    idInput.value = '';
    nameInput.value = '';
    amountInput.value = '';
    dueInput.value = '';
    catInput.value = 'tagihan';
    selectBillIcon('🏠');
    delBtn.classList.add('hidden');
    submitBtn.textContent = 'Tambah Pengingat';
  }

  renderBillManageList();
  modal.classList.remove('hidden');
  refreshIcons();
}

function selectBillIcon(emoji) {
  const hiddenInput = document.getElementById('bill-icon-input');
  if (hiddenInput) hiddenInput.value = emoji;

  document.querySelectorAll('.bill-emoji-btn').forEach(btn => {
    if (btn.getAttribute('data-emoji') === emoji) {
      btn.className = 'bill-emoji-btn py-2 rounded-xl border-2 border-emerald-500 bg-emerald-50 text-base flex items-center justify-center transition';
    } else {
      btn.className = 'bill-emoji-btn py-2 rounded-xl border border-slate-200 bg-slate-50 text-base flex items-center justify-center transition';
    }
  });
}

function saveBill(event) {
  event.preventDefault();
  const editId = document.getElementById('bill-edit-id').value;
  const icon = document.getElementById('bill-icon-input').value || '🏠';
  const title = document.getElementById('bill-title-input').value.trim();
  const amount = Math.max(1000, Number(document.getElementById('bill-amount-input').value) || 0);
  const due = document.getElementById('bill-due-input').value.trim() || 'Bulan ini';
  const category = document.getElementById('bill-category-input').value || 'tagihan';

  if (!title) return;

  if (editId) {
    const idx = state.bills.findIndex(b => b.id === editId);
    if (idx !== -1) {
      state.bills[idx] = {
        ...state.bills[idx],
        icon,
        title,
        amount,
        due,
        category
      };
      showToast(`Pengingat "${title}" diperbarui!`);
    }
  } else {
    state.bills.push({
      id: 'bill-' + Date.now(),
      icon,
      title,
      amount,
      due,
      category,
      paid: false
    });
    showToast(`Pengingat "${title}" ditambahkan!`);
  }

  closeModal('modal-bill');
  renderAll();
}

function deleteBill(billId) {
  state.bills = state.bills.filter(b => b.id !== billId);
  renderAll();
  renderBillManageList();
  showToast('Pengingat tagihan dihapus');
}

function deleteBillFromModal() {
  const editId = document.getElementById('bill-edit-id').value;
  if (editId) {
    deleteBill(editId);
    closeModal('modal-bill');
  }
}

function renderBillManageList() {
  const listEl = document.getElementById('bill-manage-list');
  const countEl = document.getElementById('bill-manage-count');
  if (countEl) countEl.textContent = `${state.bills.length} tagihan`;
  if (!listEl) return;

  if (state.bills.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-slate-400 text-center py-2">Daftar tagihan kosong.</p>`;
    return;
  }

  listEl.innerHTML = state.bills.map(b => `
    <div class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/70">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-base">${b.icon}</span>
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(b.title)}</p>
          <p class="text-[10px] font-bold text-slate-500">${formatRupiah(b.amount)} • ${escapeHtml(b.due)}</p>
        </div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" onclick="openBillModal('${b.id}')" class="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-extrabold text-navy-900 hover:bg-amber-50">
          Edit
        </button>
        <button type="button" onclick="deleteBill('${b.id}')" class="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10px] font-extrabold text-rose-600 hover:bg-rose-100">
          Hapus
        </button>
      </div>
    </div>
  `).join('');
}

function adjustSplitPeople(delta) {
  const peopleInput = document.getElementById('split-people');
  if (!peopleInput) return;
  const nextVal = Math.min(20, Math.max(2, (Number(peopleInput.value) || 2) + delta));
  peopleInput.value = nextVal;
  calculateSplit();
}

function calculateSplit() {
  const amount = Math.max(0, Number(document.getElementById('split-amount')?.value) || 0);
  const people = Math.max(2, Number(document.getElementById('split-people')?.value) || 2);
  const perPersonRaw = amount / people;
  const perPersonRounded = amount === 0 ? 0 : Math.ceil(perPersonRaw / 500) * 500;
  const outputEl = document.getElementById('split-per-person');
  if (outputEl) outputEl.textContent = formatRupiah(perPersonRounded);
  return { amount, people, perPersonRounded };
}

function copySplitToWhatsApp() {
  const title = document.getElementById('split-title')?.value.trim() || 'Patungan Kost';
  const { amount, people, perPersonRounded } = calculateSplit();
  const text = `*Info Patungan Kost — ${title}*\nTotal Tagihan: ${formatRupiah(amount)}\nJumlah Orang: ${people} orang\nIuran per orang: *${formatRupiah(perPersonRounded)}*\n\nDihitung via *GuRu Kos*`;

  const temp = document.createElement('textarea');
  temp.value = text;
  document.body.appendChild(temp);
  temp.select();
  try {
    document.execCommand('copy');
    showToast('Rincian patungan disalin! Siap ditempel di WA.');
  } catch (e) {
    showToast('Gagal menyalin teks', 'error');
  }
  document.body.removeChild(temp);
}

// -----------------------------------------------------------------------
// RENDER TAB 5: STATISTIK, GRAFIK DONAT, MUTASI PDF & MODE TANGGAL TUA
// -----------------------------------------------------------------------
function toggleTanggalTua() {
  const toggle = document.getElementById('tanggal-tua-toggle');
  state.tanggalTuaMode = Boolean(toggle && toggle.checked);

  const banner = document.getElementById('tanggal-tua-banner');
  const dot = document.getElementById('mode-indicator-dot');
  const modeText = document.getElementById('mode-indicator-text');

  if (banner) banner.classList.toggle('hidden', !state.tanggalTuaMode);
  if (dot) dot.className = `w-2 h-2 rounded-full ${state.tanggalTuaMode ? 'bg-rose-400 animate-pulse' : 'bg-gold-400'}`;
  if (modeText) {
    modeText.textContent = state.tanggalTuaMode
      ? 'GuRu Kos • Mode Tanggal Tua'
      : 'GuRu Kos • Mode Normal';
  }

  renderDashboard();
  saveStateToCloud();
  showToast(
    state.tanggalTuaMode
      ? 'Mode Tanggal Tua aktif! 20% saldo diamankan.'
      : 'Kembali ke Mode Normal',
    state.tanggalTuaMode ? 'warning' : 'success'
  );
}

function selectDonutCategory(catId) {
  selectedChartCategory = selectedChartCategory === catId ? null : catId;
  renderStats();
}

function renderStats() {
  const spentMap = getCategorySpentMap();
  const entries = Object.entries(state.categories)
    .map(([id, cat]) => ({ id, ...cat, amount: spentMap[id] || 0 }))
    .filter(item => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const grandExpense = entries.reduce((sum, item) => sum + item.amount, 0);
  const svgEl = document.getElementById('svg-donut-chart');
  const badgeEl = document.getElementById('chart-selected-badge');
  const centerLabelEl = document.getElementById('donut-center-label');
  const centerValEl = document.getElementById('donut-center-value');
  const breakdownEl = document.getElementById('category-breakdown-list');

  if (selectedChartCategory && !spentMap[selectedChartCategory]) {
    selectedChartCategory = null;
  }

  const selectedItem = selectedChartCategory
    ? entries.find(e => e.id === selectedChartCategory)
    : null;

  if (badgeEl) {
    badgeEl.textContent = selectedItem ? `${selectedItem.icon} ${selectedItem.name}` : 'Semua Pos';
  }
  if (centerLabelEl) {
    centerLabelEl.textContent = selectedItem ? selectedItem.name : 'Total Keluar';
  }
  if (centerValEl) {
    centerValEl.textContent = formatRupiah(selectedItem ? selectedItem.amount : grandExpense);
  }

  if (svgEl) {
    const radius = 72;
    const circumference = 2 * Math.PI * radius;

    if (grandExpense === 0) {
      svgEl.innerHTML = `
        <circle cx="100" cy="100" r="${radius}" fill="none" stroke="#e2e8f0" stroke-width="24" />
      `;
    } else {
      let offset = 0;
      svgEl.innerHTML = entries.map(item => {
        const fraction = item.amount / grandExpense;
        const dashLength = fraction * circumference;
        const isDimmed = selectedChartCategory && selectedChartCategory !== item.id;
        const segment = `
          <circle
            cx="100"
            cy="100"
            r="${radius}"
            fill="none"
            stroke="${item.color}"
            stroke-width="${selectedChartCategory === item.id ? '28' : '24'}"
            stroke-dasharray="${dashLength} ${circumference}"
            stroke-dashoffset="${-offset}"
            opacity="${isDimmed ? '0.3' : '1'}"
            class="cursor-pointer transition-all duration-300"
            onclick="selectDonutCategory('${item.id}')"
          />
        `;
        offset += dashLength;
        return segment;
      }).join('');
    }
  }

  if (breakdownEl) {
    if (entries.length === 0) {
      breakdownEl.innerHTML = `<p class="text-center text-xs text-slate-400 py-3">Belum ada pengeluaran tercatat. Grafik akan terisi otomatis saat ada transaksi keluar.</p>`;
    } else {
      breakdownEl.innerHTML = entries.map(item => {
        const pct = grandExpense > 0 ? Math.round((item.amount / grandExpense) * 100) : 0;
        const active = selectedChartCategory === item.id;
        return `
          <button type="button" onclick="selectDonutCategory('${item.id}')"
            class="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition ${active ? 'bg-emerald-50 border border-emerald-200' : 'hover:bg-slate-50'}">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${item.color}"></span>
              <span class="text-xs font-extrabold text-navy-900 truncate">${item.icon} ${escapeHtml(item.name)}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0 ml-2">
              <span class="text-[11px] font-bold text-slate-400">${pct}%</span>
              <span class="text-xs font-black text-navy-900">${formatRupiah(item.amount)}</span>
            </div>
          </button>
        `;
      }).join('');
    }
  }

  renderExpenseMutations();
}

function setMutationFilter(filter) {
  state.mutationFilter = filter;
  const filters = ['all', 'makan', 'tagihan', 'harian', 'tabungan', 'hiburan', 'lainlain'];
  filters.forEach(f => {
    const btn = document.getElementById(`mut-filter-${f}`);
    if (!btn) return;
    if (f === filter) {
      btn.className = 'px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-navy-900 text-white shrink-0 transition';
    } else {
      btn.className = 'px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 shrink-0 transition';
    }
  });
  renderExpenseMutations();
}

function getFilteredExpenseMutations() {
  return state.transactions.filter(tx => {
    if (tx.type !== 'expense') return false;
    if (state.mutationFilter === 'all') return true;
    return tx.category === state.mutationFilter;
  });
}

function renderExpenseMutations() {
  const listEl = document.getElementById('expense-mutation-list');
  const countBadge = document.getElementById('mutation-count-badge');
  const totalEl = document.getElementById('mutation-total-text');

  const expenses = getFilteredExpenseMutations();
  const total = expenses.reduce((sum, tx) => sum + tx.amount, 0);

  if (countBadge) countBadge.textContent = `${expenses.length} Transaksi`;
  if (totalEl) totalEl.textContent = formatRupiah(total);
  if (!listEl) return;

  if (expenses.length === 0) {
    listEl.innerHTML = `<p class="text-center text-xs text-slate-400 py-4">Belum ada mutasi pengeluaran pada pos ini.</p>`;
    return;
  }

  listEl.innerHTML = expenses.map(tx => {
    const cat = state.categories[tx.category] || state.categories.lainlain;
    return `
      <div class="py-2.5 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-8 h-8 rounded-xl ${cat.bgLight} flex items-center justify-center text-sm shrink-0">${cat.icon}</span>
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-navy-900 truncate">${escapeHtml(tx.title)}</p>
            <p class="text-[10px] text-slate-400 font-medium">${escapeHtml(cat.name)} • ${escapeHtml(tx.date || getTodayFormatted())}</p>
          </div>
        </div>
        <span class="text-xs font-black text-rose-600 shrink-0">-${formatRupiah(tx.amount)}</span>
      </div>
    `;
  }).join('');
}

function exportMutationPDF() {
  const expenses = getFilteredExpenseMutations();
  if (expenses.length === 0) {
    showToast('Belum ada mutasi pengeluaran untuk diunduh!', 'warning');
    return;
  }

  const { balance, dailySafe, days } = getFinancialSummary();
  const totalMutation = expenses.reduce((s, tx) => s + tx.amount, 0);
  const fileName = `Mutasi-GuRuKos-${state.userName.replace(/\s+/g, '_')}.pdf`;

  const prevDate = document.getElementById('pdf-preview-date');
  const prevUser = document.getElementById('pdf-preview-user');
  const prevTotal = document.getElementById('pdf-preview-total');
  const prevTbody = document.getElementById('pdf-preview-tbody');

  if (prevDate) prevDate.textContent = getTodayFormatted();
  if (prevUser) prevUser.textContent = `${state.userName} (${state.kostName})`;
  if (prevTotal) prevTotal.textContent = formatRupiah(totalMutation);

  if (prevTbody) {
    prevTbody.innerHTML = expenses.map((tx, idx) => {
      const cat = state.categories[tx.category] || state.categories.lainlain;
      return `
        <tr>
          <td class="py-1.5 px-2 text-slate-600">${idx + 1}</td>
          <td class="py-1.5 px-2 text-slate-600 whitespace-nowrap">${escapeHtml(tx.date || getTodayFormatted())}</td>
          <td class="py-1.5 px-2 font-bold text-navy-900">${escapeHtml(tx.title)}</td>
          <td class="py-1.5 px-2 text-slate-600">${escapeHtml(cat.name)}</td>
          <td class="py-1.5 px-2 text-right font-extrabold text-rose-600 whitespace-nowrap">${formatRupiah(tx.amount)}</td>
        </tr>
      `;
    }).join('');
  }

  if (window.jspdf && window.jspdf.jsPDF) {
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF();

      doc.setFillColor(10, 34, 64);
      doc.rect(0, 0, 210, 32, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('GuRu Kos — Laporan Mutasi Pengeluaran', 14, 15);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text(`BY GUSTI ALDI ROMADHONI  |  Penghuni: ${state.userName} (${state.kostName})`, 14, 23);

      doc.setTextColor(30, 41, 59);
      doc.setFontSize(10);
      doc.text(`Sisa Saldo Aktif: ${formatRupiah(balance)}`, 14, 42);
      doc.text(`Jatah Harian Aman (H-${days}): ${formatRupiah(dailySafe)} / hari`, 14, 48);
      doc.text(`Total Mutasi Keluar: ${formatRupiah(totalMutation)}`, 14, 54);

      const rows = expenses.map((tx, index) => {
        const cat = state.categories[tx.category] || state.categories.lainlain;
        return [
          index + 1,
          tx.date || getTodayFormatted(),
          tx.title,
          cat.name,
          formatRupiah(tx.amount)
        ];
      });

      if (typeof doc.autoTable === 'function') {
        doc.autoTable({
          startY: 60,
          head: [['No', 'Tanggal', 'Keterangan', 'Pos Anggaran', 'Nominal']],
          body: rows,
          theme: 'grid',
          headStyles: { fillColor: [0, 158, 96], textColor: 255, fontStyle: 'bold' },
          styles: { fontSize: 9, cellPadding: 3 }
        });
      }

      if (currentPdfBlobUrl) {
        URL.revokeObjectURL(currentPdfBlobUrl);
      }
      const pdfBlob = doc.output('blob');
      currentPdfBlobUrl = URL.createObjectURL(pdfBlob);

      const directLink = document.getElementById('pdf-direct-download-link');
      if (directLink) {
        directLink.href = currentPdfBlobUrl;
        directLink.setAttribute('download', fileName);
      }

      doc.save(fileName);
    } catch (err) {
      // Tetap buka modal pratinjau agar pengguna bisa cetak / simpan PDF
    }
  }

  const modal = document.getElementById('modal-pdf-preview');
  if (modal) modal.classList.remove('hidden');
  refreshIcons();
  showToast('Laporan mutasi siap diunduh atau dicetak!');
}

function openPdfInNewTab() {
  if (currentPdfBlobUrl) {
    window.open(currentPdfBlobUrl, '_blank');
  } else {
    window.print();
  }
}

function nextTip() {
  state.tipIndex = (state.tipIndex + 1) % state.tips.length;
  const tipEl = document.getElementById('hemat-tip-text');
  if (tipEl) tipEl.textContent = state.tips[state.tipIndex];
}

// -----------------------------------------------------------------------
// INISIALISASI GLOBAL & EKSPOR FUNGSI KE WINDOW
// -----------------------------------------------------------------------
function renderAll() {
  renderDashboard();
  renderBudgets();
  renderAccount();
  renderBills();
  renderStats();
  calculateSplit();
  refreshIcons();
  saveStateToCloud();
}

Object.assign(window, {
  handleAuthSubmit,
  toggleAuthPassword,
  toggleAuthMode,
  switchTab,
  logoutApp,
  toggleHideBalance,
  toggleQuickPresetEditMode,
  openQuickPresetModal,
  triggerQuickPreset,
  deleteQuickPreset,
  selectQuickPresetIcon,
  saveQuickPreset,
  deleteQuickPresetFromModal,
  setTxFilter,
  deleteTransaction,
  openAddTxModal,
  setTxType,
  submitTransaction,
  changeDaysRemaining,
  openEditTotalBudgetModal,
  openEditSingleBudgetModal,
  saveSingleBudget,
  applyQuickTotalPreset,
  onMasterTotalBudgetInput,
  saveTotalBudget,
  openEditProfileModal,
  saveProfile,
  openWalletModal,
  saveWallet,
  deleteWallet,
  openChangePasswordModal,
  saveNewPassword,
  exportBackupJSON,
  importBackupJSON,
  openResetConfirmModal,
  confirmResetAllData,
  toggleBillEditMode,
  openBillModal,
  toggleBillPaid,
  selectBillIcon,
  saveBill,
  deleteBill,
  deleteBillFromModal,
  adjustSplitPeople,
  calculateSplit,
  copySplitToWhatsApp,
  toggleTanggalTua,
  selectDonutCategory,
  setMutationFilter,
  exportMutationPDF,
  openPdfInNewTab,
  nextTip,
  closeModal
});

window.addEventListener('DOMContentLoaded', async () => {
  clearAuthFormFields();
  setupPWAInstall();
  renderAll();
  await initCloudDatabase();
});

window.addEventListener('pageshow', () => {
  if (!state.isLoggedIn) {
    clearAuthFormFields();
  }
});