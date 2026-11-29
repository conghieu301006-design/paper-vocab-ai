/* =========================================================
   CẤU HÌNH PDF.JS WORKER & PWA SERVICE WORKER
   ========================================================= */
pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

/* =========================================================
   HẰNG SỐ CẤU HÌNH & MODEL FALLBACK
   ========================================================= */
// Chủ web có thể dán thẳng mã Google OAuth Client ID (...apps.googleusercontent.com) vào đây
// để tất cả bạn bè mở link web lên là bấm "Đăng nhập bằng tài khoản Google" được ngay 1 click:
const DEFAULT_GOOGLE_CLIENT_ID = "995354993116-iv47n62a1scggrrft4erla5b4lc7o17l.apps.googleusercontent.com";

const DRIVE_FOLDER_NAME = "PaperVocab";
const DRIVE_SYNC_FILENAME = "papervocab_sync_state.json";
const GOOGLE_OAUTH_SCOPES =
  "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile";

const STORAGE_KEYS = {
  API_KEY: "pv_gemini_api_key_v1",
  VOCAB_BANK: "pv_vocab_bank_v1",
  TRANS_CACHE: "pv_translation_cache_v1",
  POPOVER_SIZE: "pv_popover_size_v1",
  POPOVER_POS: "pv_popover_pos_v1",
  GOOGLE_CLIENT_ID: "pv_google_client_id_v1",
  GDRIVE_SESSION: "pv_gdrive_session_v1",
};

const IDB_CONFIG = {
  NAME: "PaperVocabLibraryDB",
  VERSION: 1,
  STORE: "papers",
};

const HIGHLIGHT_COLORS = {
  none: { rgb: [0.39, 0.4, 0.95], pinRgb: [0.31, 0.27, 0.9], label: "Khung viền mỏng" },
  yellow: { rgb: [0.99, 0.88, 0.28], pinRgb: [0.92, 0.7, 0.05], label: "Vàng" },
  green: { rgb: [0.53, 0.94, 0.67], pinRgb: [0.09, 0.64, 0.29], label: "Xanh lá" },
  blue: { rgb: [0.58, 0.77, 0.99], pinRgb: [0.15, 0.39, 0.92], label: "Xanh dương" },
  pink: { rgb: [0.98, 0.66, 0.83], pinRgb: [0.86, 0.15, 0.47], label: "Hồng" },
};

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
];

const MINIMAL_THINKING_MODELS = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
]);

let preferredWorkingModel = null;
let deferredPwaPrompt = null;

const state = {
  docId: null,
  rawPdfBytes: null, // Uint8Array nguyên bản để lưu IndexedDB & xuất PDF bằng pdf-lib
  pdfDoc: null,
  scale: 1.3,
  minScale: 0.7,
  maxScale: 2.5,
  scaleStep: 0.2,
  renderToken: 0,
  uploadToken: 0,
  filename: "",
  numPages: 0,
  lastPage: 1,
  topicName: "Chung",
  topicSlug: "general",
  paperContext: "",
  userEditedContext: false,
  annotations: [], // Danh sách Highlight & Note của bài báo đang mở
  docTranslations: {}, // Từ đã dịch riêng của bài báo này (lưu trong IndexedDB)
  currentTranslation: null,
  pendingSelection: null, // { pageNumber, rects, selectedText, surroundingSentence, anchorRect }
  editingAnnotationId: null,
  activeTranslateController: null,
  activeContextController: null,
};

const driveState = {
  accessToken: "",
  expiresAt: 0,
  user: null, // { name, email }
  folderId: "",
  syncFileId: "",
  remotePapersMeta: {},
  syncing: false,
};

/* =========================================================
   THAM CHIẾU DOM
   ========================================================= */
const els = {
  fileInput: document.getElementById("pdf-file-input"),
  openLibraryBtn: document.getElementById("open-library-btn"),
  libraryCountBadge: document.getElementById("library-count-badge"),
  filenameLabel: document.getElementById("current-filename"),
  contextLoadingBadge: document.getElementById("context-loading-badge"),
  topicBadge: document.getElementById("topic-badge"),
  zoomOutBtn: document.getElementById("zoom-out-btn"),
  zoomInBtn: document.getElementById("zoom-in-btn"),
  zoomLevel: document.getElementById("zoom-level"),
  currentPage: document.getElementById("current-page"),
  totalPages: document.getElementById("total-pages"),
  exportAnnotatedPdfBtn: document.getElementById("export-annotated-pdf-btn"),
  annotCountBadge: document.getElementById("annot-count-badge"),
  toggleContextBtn: document.getElementById("toggle-context-btn"),
  contextPanel: document.getElementById("context-panel"),
  topicNameInput: document.getElementById("topic-name-input"),
  topicSlugInput: document.getElementById("topic-slug-input"),
  paperContextInput: document.getElementById("paper-context-input"),
  saveContextBtn: document.getElementById("save-context-btn"),
  contextStatusMsg: document.getElementById("context-status-msg"),
  openVocabDrawerBtn: document.getElementById("open-vocab-drawer-btn"),
  vocabCountBadge: document.getElementById("vocab-count-badge"),
  downloadCsvBtn: document.getElementById("download-csv-btn"),
  installPwaBtn: document.getElementById("install-pwa-btn"),
  openApikeyBtn: document.getElementById("open-apikey-btn"),
  apikeyStatusDot: document.getElementById("apikey-status-dot"),
  openHelpBtn: document.getElementById("open-help-btn"),
  emptyOpenHelpBtn: document.getElementById("empty-open-help-btn"),
  globalAlert: document.getElementById("global-alert"),
  globalAlertText: document.getElementById("global-alert-text"),
  closeAlertBtn: document.getElementById("close-alert-btn"),
  dropzoneArea: document.getElementById("dropzone-area"),
  dragOverlay: document.getElementById("drag-overlay"),
  emptyState: document.getElementById("empty-state"),
  recentPapersSection: document.getElementById("recent-papers-section"),
  recentPapersList: document.getElementById("recent-papers-list"),
  pagesContainer: document.getElementById("pdf-pages-container"),
  // Hover Note Preview Card
  noteHoverCard: document.getElementById("note-hover-card"),
  hoverNoteQuote: document.getElementById("hover-note-quote"),
  hoverNoteContent: document.getElementById("hover-note-content"),
  // Popover
  popover: document.getElementById("vocab-popover"),
  popoverDragHeader: document.getElementById("popover-drag-header"),
  popoverResetPosBtn: document.getElementById("popover-reset-pos-btn"),
  popoverResizeHandle: document.getElementById("popover-resize-handle"),
  sourceScrollWrap: document.getElementById("source-scroll-wrap"),
  sourceSelectionBox: document.getElementById("source-selection-box"),
  resultScrollWrap: document.getElementById("result-scroll-wrap"),
  explanationScrollWrap: document.getElementById("explanation-scroll-wrap"),
  popoverLoading: document.getElementById("popover-loading"),
  popoverLoadingWord: document.getElementById("popover-loading-word"),
  popoverLongSelection: document.getElementById("popover-long-selection"),
  longSelectionPreview: document.getElementById("long-selection-preview"),
  translateLongBtn: document.getElementById("translate-long-btn"),
  popoverError: document.getElementById("popover-error"),
  popoverErrorMsg: document.getElementById("popover-error-msg"),
  popoverConfigKeyBtn: document.getElementById("popover-config-key-btn"),
  popoverResult: document.getElementById("popover-result"),
  popoverCloseBtn: document.getElementById("popover-close-btn"),
  resWord: document.getElementById("res-word"),
  resPos: document.getElementById("res-pos"),
  resMeaning: document.getElementById("res-meaning"),
  resExplanation: document.getElementById("res-explanation"),
  resTopicHint: document.getElementById("res-topic-hint"),
  saveVocabBtn: document.getElementById("save-vocab-btn"),
  // Annotation controls inside Popover
  popoverAnnotBar: document.getElementById("popover-annot-bar"),
  toggleNoteEditorBtn: document.getElementById("toggle-note-editor-btn"),
  deleteAnnotBtn: document.getElementById("delete-annot-btn"),
  noteEditorBox: document.getElementById("note-editor-box"),
  annotNoteInput: document.getElementById("annot-note-input"),
  fillAiMeaningToNoteBtn: document.getElementById("fill-ai-meaning-to-note-btn"),
  saveAnnotNoteBtn: document.getElementById("save-annot-note-btn"),
  // API Key Modal
  apikeyModal: document.getElementById("apikey-modal"),
  closeApikeyModalBtn: document.getElementById("close-apikey-modal-btn"),
  apikeyInput: document.getElementById("apikey-input"),
  toggleShowKey: document.getElementById("toggle-show-key"),
  clearApikeyBtn: document.getElementById("clear-apikey-btn"),
  apikeyTestMsg: document.getElementById("apikey-test-msg"),
  testApikeyBtn: document.getElementById("test-apikey-btn"),
  saveApikeyBtn: document.getElementById("save-apikey-btn"),
  // Vocab Modal
  vocabModal: document.getElementById("vocab-modal"),
  vocabTopicSelector: document.getElementById("vocab-topic-selector"),
  modalDownloadCsvBtn: document.getElementById("modal-download-csv-btn"),
  closeVocabModalBtn: document.getElementById("close-vocab-modal-btn"),
  vocabListBody: document.getElementById("vocab-list-body"),
  // Library Modal
  libraryModal: document.getElementById("library-modal"),
  closeLibraryModalBtn: document.getElementById("close-library-modal-btn"),
  libraryListBody: document.getElementById("library-list-body"),
  // Help Modal
  helpModal: document.getElementById("help-modal"),
  closeHelpModalBtn: document.getElementById("close-help-modal-btn"),
  // Google Drive Modal & Header button
  openDriveBtn: document.getElementById("open-drive-btn"),
  driveBtnLabel: document.getElementById("drive-btn-label"),
  driveSyncDot: document.getElementById("drive-sync-dot"),
  driveModal: document.getElementById("drive-modal"),
  closeDriveModalBtn: document.getElementById("close-drive-modal-btn"),
  driveClientidSetup: document.getElementById("drive-clientid-setup"),
  googleClientidInput: document.getElementById("google-clientid-input"),
  saveClientidBtn: document.getElementById("save-clientid-btn"),
  driveLoggedOutView: document.getElementById("drive-logged-out-view"),
  googleLoginBtn: document.getElementById("google-login-btn"),
  toggleClientidEditBtn: document.getElementById("toggle-clientid-edit-btn"),
  driveFolderConsentView: document.getElementById("drive-folder-consent-view"),
  consentUserEmail: document.getElementById("consent-user-email"),
  declineFolderBtn: document.getElementById("decline-folder-btn"),
  confirmCreateFolderBtn: document.getElementById("confirm-create-folder-btn"),
  driveLoggedInView: document.getElementById("drive-logged-in-view"),
  driveUserName: document.getElementById("drive-user-name"),
  driveUserEmail: document.getElementById("drive-user-email"),
  openDriveFolderLink: document.getElementById("open-drive-folder-link"),
  driveSyncStatusText: document.getElementById("drive-sync-status-text"),
  googleLogoutBtn: document.getElementById("google-logout-btn"),
  manualSyncDriveBtn: document.getElementById("manual-sync-drive-btn"),
  driveModalMsg: document.getElementById("drive-modal-msg"),
};

/* =========================================================
   KHO LƯU TRỮ INDEXEDDB CHO TỦ SÁCH PDF
   ========================================================= */
function openLibraryDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_CONFIG.NAME, IDB_CONFIG.VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_CONFIG.STORE)) {
        const store = db.createObjectStore(IDB_CONFIG.STORE, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function computePdfFingerprint(uint8Bytes) {
  // Băm FNV-1a 64-bit nhanh & tương thích cả trên file:// lẫn https://
  let h1 = 0xdeadbeef ^ uint8Bytes.byteLength;
  let h2 = 0x41c6ce57 ^ uint8Bytes.byteLength;
  const len = uint8Bytes.byteLength;
  const step = Math.max(1, Math.floor(len / 8192));

  for (let i = 0; i < len; i += step) {
    const b = uint8Bytes[i];
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `pdf_${len}_${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

async function idbGetPaper(id) {
  try {
    const db = await openLibraryDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_CONFIG.STORE, "readonly");
      const req = tx.objectStore(IDB_CONFIG.STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSaveCurrentPaper(triggerCloudSync = true) {
  if (!state.docId || !state.rawPdfBytes) return;
  try {
    const db = await openLibraryDB();
    const existing = await idbGetPaper(state.docId);
    const record = {
      id: state.docId,
      driveFileId: existing?.driveFileId || driveState.remotePapersMeta?.[state.docId]?.driveFileId || null,
      filename: state.filename,
      fileSize: state.rawPdfBytes.byteLength,
      numPages: state.numPages,
      lastPage: state.lastPage || 1,
      scale: state.scale,
      topicName: state.topicName,
      topicSlug: state.topicSlug,
      paperContext: state.paperContext,
      userEditedContext: state.userEditedContext,
      annotations: state.annotations,
      docTranslations: state.docTranslations,
      pdfBytes: state.rawPdfBytes,
      updatedAt: new Date().toISOString(),
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_CONFIG.STORE, "readwrite");
      tx.objectStore(IDB_CONFIG.STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    refreshLibraryIndicators();
    if (triggerCloudSync) {
      scheduleDriveSyncPush();
    }
  } catch (err) {
    console.warn("Không thể lưu tài liệu vào IndexedDB:", err);
  }
}

async function idbPutRawRecord(record) {
  const db = await openLibraryDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_CONFIG.STORE, "readwrite");
    tx.objectStore(IDB_CONFIG.STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetAllRecords() {
  try {
    const db = await openLibraryDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_CONFIG.STORE, "readonly");
      const req = tx.objectStore(IDB_CONFIG.STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbListPapersSummary() {
  try {
    const db = await openLibraryDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_CONFIG.STORE, "readonly");
      const store = tx.objectStore(IDB_CONFIG.STORE);
      const items = [];
      const req = store.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const v = cursor.value;
          items.push({
            id: v.id,
            filename: v.filename,
            fileSize: v.fileSize || 0,
            numPages: v.numPages || 0,
            lastPage: v.lastPage || 1,
            topicName: v.topicName || "Bài báo",
            topicSlug: v.topicSlug || "general",
            annotCount: Array.isArray(v.annotations) ? v.annotations.length : 0,
            transCount: v.docTranslations ? Object.keys(v.docTranslations).length : 0,
            updatedAt: v.updatedAt || "",
          });
          cursor.continue();
        } else {
          items.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
          resolve(items);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbDeletePaper(id) {
  const db = await openLibraryDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_CONFIG.STORE, "readwrite");
    tx.objectStore(IDB_CONFIG.STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await refreshLibraryIndicators();
}

/* =========================================================
   TIỆN ÍCH CHUNG & LOCALSTORAGE
   ========================================================= */
function setVisible(el, visible, displayStyle = "") {
  if (!el) return;
  if (visible) {
    el.classList.remove("hidden", "is-hidden");
    if (displayStyle) {
      el.style.display = displayStyle;
    } else {
      el.style.removeProperty("display");
    }
  } else {
    el.classList.add("is-hidden");
    el.style.display = "none";
  }
}

function sanitizeSlug(raw) {
  if (!raw) return "general";
  const withoutDiacritics = String(raw)
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const slug = withoutDiacritics
    .replace(/[\s\-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "general";
}

function cleanInlineText(text) {
  if (!text) return "";
  return String(text)
    .normalize("NFKC")
    .replace(/([A-Za-z])-\s*[\r\n]+\s*([a-z])/g, "$1$2")
    .replace(/\u00ad/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatFileSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getApiKey() {
  return (localStorage.getItem(STORAGE_KEYS.API_KEY) || "").trim();
}

function setApiKey(key, triggerCloudSync = true) {
  const clean = (key || "").trim();
  if (clean) {
    localStorage.setItem(STORAGE_KEYS.API_KEY, clean);
  } else {
    localStorage.removeItem(STORAGE_KEYS.API_KEY);
  }
  updateApiKeyButtonUI();
  if (triggerCloudSync) scheduleDriveSyncPush();
}

function getVocabBank() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.VOCAB_BANK);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveVocabBank(bank, triggerCloudSync = true) {
  localStorage.setItem(STORAGE_KEYS.VOCAB_BANK, JSON.stringify(bank));
  if (triggerCloudSync) scheduleDriveSyncPush();
}

function getTranslationCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TRANS_CACHE);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setTranslationCacheEntry(key, value) {
  const cache = getTranslationCache();
  cache[key] = value;
  const keys = Object.keys(cache);
  if (keys.length > 500) {
    delete cache[keys[0]];
  }
  try {
    localStorage.setItem(STORAGE_KEYS.TRANS_CACHE, JSON.stringify(cache));
  } catch {
    localStorage.removeItem(STORAGE_KEYS.TRANS_CACHE);
  }
}

function showAlert(message) {
  els.globalAlertText.textContent = message;
  setVisible(els.globalAlert, true, "block");
}

function hideAlert() {
  setVisible(els.globalAlert, false);
}

function updateApiKeyButtonUI() {
  const hasKey = Boolean(getApiKey());
  if (hasKey) {
    els.openApikeyBtn.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100";
    els.apikeyStatusDot.className = "w-2 h-2 rounded-full bg-emerald-500";
  } else {
    els.openApikeyBtn.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100";
    els.apikeyStatusDot.className = "w-2 h-2 rounded-full bg-amber-500 animate-pulse";
  }
}

function updateExportPdfButtonUI() {
  if (!state.rawPdfBytes) {
    els.exportAnnotatedPdfBtn.disabled = true;
    els.exportAnnotatedPdfBtn.className =
      "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed";
    setVisible(els.annotCountBadge, false);
    return;
  }

  const count = state.annotations.length;
  els.exportAnnotatedPdfBtn.disabled = false;
  els.exportAnnotatedPdfBtn.className =
    count > 0
      ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer"
      : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer";

  if (count > 0) {
    els.annotCountBadge.textContent = String(count);
    setVisible(els.annotCountBadge, true, "inline-block");
  } else {
    setVisible(els.annotCountBadge, false);
  }
}

function updateVocabCountersUI() {
  const bank = getVocabBank();
  const list = bank[state.topicSlug] || [];
  const count = list.length;

  els.vocabCountBadge.textContent = String(count);

  if (count > 0) {
    els.vocabCountBadge.className =
      "px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-600 text-white font-bold tabular-nums";
    els.downloadCsvBtn.disabled = false;
    els.downloadCsvBtn.title = `Tải file ${state.topicSlug}.csv (${count} từ)`;
    els.downloadCsvBtn.className =
      "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer";
  } else {
    els.vocabCountBadge.className =
      "px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 text-slate-700 font-bold tabular-nums";
    els.downloadCsvBtn.disabled = true;
    els.downloadCsvBtn.title = "Lưu ít nhất 1 từ vựng để tải file CSV";
    els.downloadCsvBtn.className =
      "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed";
  }
}

function syncTopicUI(showBadge = true) {
  els.topicNameInput.value = state.topicName;
  els.topicSlugInput.value = state.topicSlug;
  els.paperContextInput.value = state.paperContext;

  if (showBadge && state.topicName) {
    els.topicBadge.textContent = state.topicName;
    els.topicBadge.title = state.topicName;
    setVisible(els.topicBadge, true, "inline-flex");
  } else {
    setVisible(els.topicBadge, false);
  }
  updateVocabCountersUI();
  updateExportPdfButtonUI();
}

/* =========================================================
   HIỂN THỊ TỦ TÀI LIỆU ĐÃ LƯU (HỢP NHẤT TRÊN MÁY & TRÊN DRIVE)
   ========================================================= */
async function getCombinedPapersList() {
  const localItems = await idbListPapersSummary();
  const byId = new Map();

  for (const loc of localItems) {
    const remote = driveState.remotePapersMeta?.[loc.id];
    byId.set(loc.id, {
      ...loc,
      onDrive: Boolean(remote?.driveFileId),
      isCloudOnly: false,
    });
  }

  const remoteMap = driveState.remotePapersMeta || {};
  for (const [docId, r] of Object.entries(remoteMap)) {
    if (!byId.has(docId) && r && r.driveFileId) {
      byId.set(docId, {
        id: docId,
        filename: r.filename || "paper.pdf",
        fileSize: r.fileSize || 0,
        numPages: r.numPages || 0,
        lastPage: r.lastPage || 1,
        topicName: r.topicName || "Bài báo",
        topicSlug: r.topicSlug || "general",
        annotCount: Array.isArray(r.annotations) ? r.annotations.length : 0,
        transCount: r.docTranslations ? Object.keys(r.docTranslations).length : 0,
        updatedAt: r.updatedAt || "",
        onDrive: true,
        isCloudOnly: true,
      });
    }
  }

  const merged = Array.from(byId.values());
  merged.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return merged;
}

async function refreshLibraryIndicators() {
  const papers = await getCombinedPapersList();
  els.libraryCountBadge.textContent = String(papers.length);
  els.libraryCountBadge.className =
    papers.length > 0
      ? "px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-600 text-white font-bold tabular-nums"
      : "px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 text-slate-700 font-bold tabular-nums";

  if (!state.pdfDoc) {
    if (papers.length > 0) {
      setVisible(els.recentPapersSection, true, "block");
      renderPaperCardsInto(els.recentPapersList, papers.slice(0, 6), false);
    } else {
      setVisible(els.recentPapersSection, false);
    }
  }
}

function renderPaperCardsInto(container, papers, insideModal = true) {
  container.innerHTML = "";
  if (!papers.length) {
    container.innerHTML = `
      <div class="text-center py-10 text-slate-400 col-span-full">
        Tủ sách chưa có file PDF nào.<br/>
        Mỗi khi bạn mở 1 bài báo PDF, ứng dụng sẽ tự động lưu vào đây (và đồng bộ vào thư mục <strong>PaperVocab</strong> trên Google Drive nếu đã đăng nhập)!
      </div>`;
    return;
  }

  for (const item of papers) {
    const isCurrent = item.id === state.docId;
    const card = document.createElement("div");
    card.className = `p-3.5 rounded-xl border transition flex items-start justify-between gap-3 ${
      isCurrent
        ? "border-indigo-400 bg-indigo-50/50"
        : "border-slate-200 bg-slate-50/60 hover:bg-white hover:border-indigo-300 hover:shadow-sm"
    }`;

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "text-left flex-1 min-w-0 space-y-1";
    mainBtn.addEventListener("click", async () => {
      if (insideModal) setVisible(els.libraryModal, false);
      await openSavedPaperById(item.id);
    });

    const titleRow = document.createElement("div");
    titleRow.className = "flex items-center gap-1.5 min-w-0";

    const nameEl = document.createElement("p");
    nameEl.className = "text-xs font-bold text-slate-900 truncate";
    nameEl.textContent = item.filename;
    titleRow.appendChild(nameEl);

    if (item.onDrive) {
      const cloudBadge = document.createElement("span");
      cloudBadge.className =
        "px-1.5 py-0.2 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0";
      cloudBadge.textContent = item.isCloudOnly ? "☁ Tải từ Drive" : "☁ Drive";
      titleRow.appendChild(cloudBadge);
    }

    const metaRow = document.createElement("div");
    metaRow.className = "flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500";
    metaRow.innerHTML = `
      <span class="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-semibold">${item.topicName}</span>
      <span>• Trang ${item.lastPage}/${item.numPages || "?"}</span>
      <span>• ${item.annotCount} Highlight/Note</span>
      <span>• ${item.transCount} từ đã dịch</span>
      ${item.fileSize ? `<span>• ${formatFileSize(item.fileSize)}</span>` : ""}
    `;

    mainBtn.append(titleRow, metaRow);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.title = "Xóa bài báo này khỏi Tủ PDF";
    delBtn.className = "text-slate-400 hover:text-rose-600 text-xs font-semibold px-1.5 py-0.5 shrink-0";
    delBtn.textContent = "Xóa";
    delBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await deletePaperEverywhere(item.id);
      if (insideModal) {
        const updated = await getCombinedPapersList();
        renderPaperCardsInto(els.libraryListBody, updated, true);
      }
    });

    card.append(mainBtn, delBtn);
    container.appendChild(card);
  }
}

async function openLibraryModal() {
  const papers = await getCombinedPapersList();
  renderPaperCardsInto(els.libraryListBody, papers, true);
  setVisible(els.libraryModal, true, "flex");
}

async function openSavedPaperById(docId) {
  let saved = await idbGetPaper(docId);

  // Nếu máy mới / link mới chưa có bản PDF local -> Tự động tải từ thư mục PaperVocab trên Google Drive về!
  if (!saved || !saved.pdfBytes) {
    const remoteMeta = driveState.remotePapersMeta?.[docId];
    if (remoteMeta && remoteMeta.driveFileId && isDriveTokenValid()) {
      try {
        showAlert(`Đang tải "${remoteMeta.filename}" từ thư mục PaperVocab trên Google Drive...`);
        const pdfUint8 = await downloadDriveFileBytes(remoteMeta.driveFileId);
        saved = {
          id: docId,
          driveFileId: remoteMeta.driveFileId,
          filename: remoteMeta.filename || "paper.pdf",
          fileSize: pdfUint8.byteLength,
          numPages: remoteMeta.numPages || 0,
          lastPage: remoteMeta.lastPage || 1,
          scale: remoteMeta.scale || 1.3,
          topicName: remoteMeta.topicName || "Chuyên ngành",
          topicSlug: sanitizeSlug(remoteMeta.topicSlug),
          paperContext: remoteMeta.paperContext || "",
          userEditedContext: Boolean(remoteMeta.userEditedContext),
          annotations: Array.isArray(remoteMeta.annotations) ? remoteMeta.annotations : [],
          docTranslations: remoteMeta.docTranslations || {},
          pdfBytes: pdfUint8,
          updatedAt: remoteMeta.updatedAt || new Date().toISOString(),
        };
        await idbPutRawRecord(saved);
        hideAlert();
      } catch (err) {
        showAlert(`Không thể tải file từ Google Drive: ${err.message || err}`);
        return;
      }
    } else if (remoteMeta && !isDriveTokenValid()) {
      openDriveModal();
      showDriveMessage("Phiên Google Drive đã hết hạn. Vui lòng bấm Đăng nhập lại để tải file PDF về máy.", false);
      return;
    } else {
      showAlert("Không tìm thấy dữ liệu PDF trong Tủ sách.");
      return;
    }
  }

  hideAlert();
  hidePopover();
  hideHoverNoteCard();

  const currentUploadToken = ++state.uploadToken;
  state.docId = saved.id;
  state.rawPdfBytes =
    saved.pdfBytes instanceof Uint8Array
      ? saved.pdfBytes
      : new Uint8Array(saved.pdfBytes);
  state.filename = saved.filename;
  state.scale = saved.scale || 1.3;
  state.lastPage = saved.lastPage || 1;
  state.topicName = saved.topicName || "Chuyên ngành";
  state.topicSlug = sanitizeSlug(saved.topicSlug);
  state.paperContext = saved.paperContext || "";
  state.userEditedContext = Boolean(saved.userEditedContext);
  state.annotations = Array.isArray(saved.annotations) ? saved.annotations : [];
  state.docTranslations = saved.docTranslations || {};

  els.filenameLabel.textContent = state.filename;
  els.filenameLabel.title = state.filename;

  const loadingTask = pdfjsLib.getDocument({ data: state.rawPdfBytes.slice() });
  state.pdfDoc = await loadingTask.promise;
  state.numPages = state.pdfDoc.numPages;

  setVisible(els.emptyState, false);
  setVisible(els.pagesContainer, true, "flex");
  els.totalPages.textContent = String(state.numPages);
  els.currentPage.disabled = false;
  els.currentPage.max = String(state.numPages);
  els.currentPage.value = String(state.lastPage);
  els.zoomInBtn.disabled = false;
  els.zoomOutBtn.disabled = false;

  syncTopicUI(true);
  await renderAllPages(state.lastPage);

  if (currentUploadToken === state.uploadToken) {
    await idbSaveCurrentPaper();
  }
}

/* =========================================================
   GỌI GEMINI REST API XOAY VÒNG ĐA MODEL
   ========================================================= */
const CONTEXT_SCHEMA = {
  type: "OBJECT",
  properties: {
    topic_name: { type: "STRING" },
    topic_slug: { type: "STRING" },
    paper_context: { type: "STRING" },
  },
  required: ["topic_name", "topic_slug", "paper_context"],
};

const TRANSLATION_SCHEMA = {
  type: "OBJECT",
  properties: {
    word: { type: "STRING" },
    part_of_speech: { type: "STRING" },
    vietnamese_meaning: { type: "STRING" },
    explanation: { type: "STRING" },
  },
  required: ["word", "part_of_speech", "vietnamese_meaning", "explanation"],
};

async function callGeminiStructured(promptText, responseSchema, externalSignal = null, customKey = null) {
  const apiKey = (customKey ?? getApiKey()).trim();
  if (!apiKey) {
    const err = new Error("Bạn chưa cài đặt Gemini API Key. Bấm nút bên dưới để nhập mã miễn phí.");
    err.code = "MISSING_API_KEY";
    throw err;
  }

  const candidateModels = [];
  if (preferredWorkingModel) candidateModels.push(preferredWorkingModel);
  for (const m of GEMINI_MODELS) {
    if (!candidateModels.includes(m)) candidateModels.push(m);
  }

  let lastError = null;

  for (const modelName of candidateModels) {
    if (externalSignal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const perModelController = new AbortController();
    const timeoutId = setTimeout(() => perModelController.abort(), 12000);
    const onExternalAbort = () => perModelController.abort();
    if (externalSignal) {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const thinkingLevel = MINIMAL_THINKING_MODELS.has(modelName) ? "MINIMAL" : "LOW";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            responseSchema: responseSchema,
            thinkingConfig: { thinkingLevel },
          },
        }),
        signal: perModelController.signal,
      });

      const body = await res.json().catch(() => ({}));

      if (!res.ok) {
        const apiMsg = body?.error?.message || `HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          if (/API_KEY|API key|key not valid|PERMISSION_DENIED/i.test(apiMsg)) {
            const keyErr = new Error("Mã Gemini API Key không hợp lệ. Vui lòng kiểm tra lại.");
            keyErr.code = "INVALID_API_KEY";
            throw keyErr;
          }
        }
        throw new Error(`${modelName}: ${apiMsg}`);
      }

      const rawText = body?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error(`${modelName}: Phản hồi rỗng`);

      const parsed = JSON.parse(rawText);
      preferredWorkingModel = modelName;
      return parsed;
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      if (err.code === "INVALID_API_KEY" || err.code === "MISSING_API_KEY") {
        throw err;
      }
      lastError = err;
      if (preferredWorkingModel === modelName) {
        preferredWorkingModel = null;
      }
    } finally {
      clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  }

  throw new Error(
    lastError?.message?.includes("429")
      ? "Bạn đang tra từ quá nhanh chạm giới hạn miễn phí (429). Vui lòng đợi vài giây rồi thử lại."
      : "Các máy chủ AI hiện đang bận tạm thời (503). Vui lòng thử lại sau vài giây."
  );
}

/* =========================================================
   MỞ FILE PDF MỚI (TỰ NHẬN DIỆN NẾU FILE ĐÃ TỪNG MỞ TRƯỚC ĐÓ!)
   ========================================================= */
async function handlePdfFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    showAlert("Vui lòng chọn file đúng định dạng .pdf.");
    return;
  }

  hideAlert();
  hidePopover();
  hideHoverNoteCard();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const uint8Bytes = new Uint8Array(arrayBuffer);
    const fingerprintId = await computePdfFingerprint(uint8Bytes);

    // Nếu bài báo này đã có sẵn trong Tủ sách -> khôi phục ngay toàn bộ Highlight, Note & từ đã dịch!
    const existingRecord = await idbGetPaper(fingerprintId);
    if (existingRecord) {
      await openSavedPaperById(fingerprintId);
      return;
    }

    const currentUploadToken = ++state.uploadToken;
    state.docId = fingerprintId;
    state.rawPdfBytes = uint8Bytes;
    state.filename = file.name;
    state.lastPage = 1;
    state.userEditedContext = false;
    state.annotations = [];
    state.docTranslations = {};

    els.filenameLabel.textContent = file.name;
    els.filenameLabel.title = file.name;

    const loadingTask = pdfjsLib.getDocument({ data: state.rawPdfBytes.slice() });
    state.pdfDoc = await loadingTask.promise;
    state.numPages = state.pdfDoc.numPages;

    setVisible(els.emptyState, false);
    setVisible(els.pagesContainer, true, "flex");
    els.totalPages.textContent = String(state.numPages);
    els.currentPage.disabled = false;
    els.currentPage.max = String(state.numPages);
    els.currentPage.value = "1";
    els.zoomInBtn.disabled = false;
    els.zoomOutBtn.disabled = false;

    // TẦNG 1 (0.02s): Đọc ngay Title + Abstract bằng PDF.js
    const localPreview = await extractFrontMatterWithPdfJs(state.pdfDoc);
    if (currentUploadToken === state.uploadToken) {
      state.topicName = localPreview.title.slice(0, 48);
      state.topicSlug = sanitizeSlug(localPreview.title.split(/\s+/).slice(0, 4).join("_"));
      state.paperContext = localPreview.compactContext || localPreview.title;
      syncTopicUI(true);
      await idbSaveCurrentPaper(false);
      // Nếu đã liên kết thư mục PaperVocab trên Google Drive -> tự động lưu file PDF gốc lên Drive!
      if (isDriveReady()) {
        uploadPaperPdfToDriveIfNeeded(state.docId).then(() => scheduleDriveSyncPush());
      }
    }

    renderAllPages();

    // TẦNG 2 (~1.5s nền): AI tóm tắt chuyên ngành tiếng Việt
    if (getApiKey() && localPreview.rawText.length >= 30) {
      enrichContextWithAI(localPreview.rawText, currentUploadToken);
    }
  } catch (err) {
    showAlert(`Không thể đọc file PDF: ${err.message || err}`);
  }
}

async function extractFrontMatterWithPdfJs(pdfDoc) {
  const pagesToRead = Math.min(2, pdfDoc.numPages);
  let maxFontHeight = 0;
  const page1Spans = [];
  const allTextChunks = [];

  for (let p = 1; p <= pagesToRead; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    let pageStr = "";
    for (const item of textContent.items) {
      const str = item.str || "";
      if (!str.trim()) {
        if (item.hasEOL) pageStr += "\n";
        continue;
      }

      if (p === 1 && Array.isArray(item.transform)) {
        const fontHeight = Math.abs(item.transform[3] || item.height || 0);
        const yFromBottom = item.transform[5] || 0;
        if (yFromBottom > viewport.height * 0.42 && /[A-Za-z]/.test(str) && str.trim().length >= 3) {
          if (fontHeight > maxFontHeight) maxFontHeight = fontHeight;
          page1Spans.push({ fontHeight, text: str.trim() });
        }
      }

      if (pageStr.endsWith("-") && /^[a-z]/.test(str)) {
        pageStr = pageStr.slice(0, -1) + str;
      } else if (pageStr && !/[\s\n]$/.test(pageStr)) {
        pageStr += " " + str;
      } else {
        pageStr += str;
      }

      if (item.hasEOL) pageStr += "\n";
    }
    allTextChunks.push(pageStr);
  }

  const titleParts = page1Spans
    .filter((s) => maxFontHeight > 0 && s.fontHeight >= maxFontHeight - 0.8)
    .map((s) => s.text);
  const guessedTitle = cleanInlineText(titleParts.join(" ")) || "Academic Paper";

  let combined = allTextChunks.join("\n\n").normalize("NFKC");
  combined = combined.replace(/([A-Za-z])-\s*[\r\n]+\s*([a-z])/g, "$1$2");

  const introMatch = combined.match(/\n\s*(?:1\.?\s+|I\.?\s+)?Introduction\s*\n/i);
  if (introMatch && introMatch.index > 300) {
    combined = combined.slice(0, introMatch.index);
  }

  const rawText = combined.slice(0, 2400).trim();
  const compactContext = cleanInlineText(rawText).slice(0, 1400);

  return { title: guessedTitle, rawText, compactContext };
}

async function enrichContextWithAI(extractedText, token) {
  if (state.activeContextController) {
    state.activeContextController.abort();
  }
  const controller = new AbortController();
  state.activeContextController = controller;

  setVisible(els.contextLoadingBadge, true, "inline-flex");

  const prompt = `Bạn là trợ lý nghiên cứu khoa học. Dưới đây là phần đầu của một bài báo học thuật (Tiêu đề, Abstract, Keywords):
"""
${extractedText}
"""
Hãy phân tích và trả về JSON gồm:
- topic_name: Tên lĩnh vực/chủ đề ngắn gọn bằng tiếng Việt (ví dụ: "Tối ưu hóa tổ hợp", "Kinh tế lượng", "Học sâu").
- topic_slug: Tên chủ đề ngắn gọn bằng tiếng Anh không dấu, viết thường, nối bằng dấu gạch dưới để đặt tên file (ví dụ: "combinatorial_optimization", "econometrics", "deep_learning").
- paper_context: Tóm tắt súc tích tối đa 3 câu bằng tiếng Việt về lĩnh vực, bài toán chính và các khái niệm trung tâm của bài báo để làm ngữ cảnh dịch thuật.`;

  try {
    const result = await callGeminiStructured(prompt, CONTEXT_SCHEMA, controller.signal);
    if (token === state.uploadToken && !state.userEditedContext) {
      state.topicName = (result.topic_name || state.topicName).trim();
      state.topicSlug = sanitizeSlug(result.topic_slug || state.topicSlug);
      state.paperContext = (result.paper_context || state.paperContext).trim();
      syncTopicUI(true);
      await idbSaveCurrentPaper();
    }
  } catch (err) {
    if (err.name !== "AbortError" && token === state.uploadToken && err.code === "INVALID_API_KEY") {
      showAlert("API Key hiện tại không hợp lệ. Vui lòng bấm nút 'API Key' ở góc phải trên để kiểm tra lại.");
    }
  } finally {
    if (token === state.uploadToken) {
      setVisible(els.contextLoadingBadge, false);
    }
  }
}

/* =========================================================
   RENDER TRANG PDF + LỚP HIGHLIGHT & MẨU NOTE NỔI
   ========================================================= */
let isRestoringScrollPage = false;

async function renderAllPages(scrollToPage = null) {
  if (!state.pdfDoc) return;

  const currentToken = ++state.renderToken;
  isRestoringScrollPage = Boolean(scrollToPage && scrollToPage > 1);
  els.zoomLevel.textContent = `${Math.round(state.scale * 100)}%`;
  els.pagesContainer.innerHTML = "";

  const outputScale = window.devicePixelRatio || 1;

  try {
    for (let pageNum = 1; pageNum <= state.pdfDoc.numPages; pageNum++) {
      if (currentToken !== state.renderToken) return;

      const page = await state.pdfDoc.getPage(pageNum);
      if (currentToken !== state.renderToken) return;

      const viewport = page.getViewport({ scale: state.scale });
      const wPx = Math.floor(viewport.width);
      const hPx = Math.floor(viewport.height);

      const pageWrapper = document.createElement("div");
      pageWrapper.className = "pdf-page-wrapper";
      pageWrapper.dataset.pageNumber = String(pageNum);
      pageWrapper.style.width = `${wPx}px`;
      pageWrapper.style.height = `${hPx}px`;
      pageWrapper.style.setProperty("--scale-factor", String(viewport.scale));

      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${wPx}px`;
      canvas.style.height = `${hPx}px`;

      const ctx = canvas.getContext("2d");
      const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

      const annotLayer = document.createElement("div");
      annotLayer.className = "pdf-annotation-layer";

      const textLayerDiv = document.createElement("div");
      textLayerDiv.className = "textLayer";
      textLayerDiv.style.width = `${wPx}px`;
      textLayerDiv.style.height = `${hPx}px`;
      textLayerDiv.style.setProperty("--scale-factor", String(viewport.scale));

      const pinsLayer = document.createElement("div");
      pinsLayer.className = "pdf-pins-layer";

      pageWrapper.append(canvas, annotLayer, textLayerDiv, pinsLayer);
      els.pagesContainer.appendChild(pageWrapper);

      attachPageAnnotationInteractions(pageWrapper, pageNum);
      renderPageAnnotations(pageWrapper, pageNum);

      const renderCanvasPromise = page.render({
        canvasContext: ctx,
        transform,
        viewport,
      }).promise;

      const renderTextPromise = pdfjsLib.renderTextLayer({
        textContentSource: page.streamTextContent(),
        container: textLayerDiv,
        viewport,
        textDivs: [],
      }).promise;

      await Promise.all([renderCanvasPromise, renderTextPromise]);

      if (scrollToPage && pageNum === scrollToPage && pageNum > 1) {
        pageWrapper.scrollIntoView({ behavior: "instant", block: "start" });
        isRestoringScrollPage = false;
      }
    }
  } finally {
    if (currentToken === state.renderToken) {
      isRestoringScrollPage = false;
      updateVisiblePageIndicator();
    }
  }
}

let activeHoveredAnnotId = null;
let popoverJustClosedByOutsideMousedown = false;

function findAnnotationAtPoint(clientX, clientY, pageWrapper, pageNum) {
  const pageRect = pageWrapper.getBoundingClientRect();
  if (!pageRect.width || !pageRect.height) return null;

  const nx = (clientX - pageRect.left) / pageRect.width;
  const ny = (clientY - pageRect.top) / pageRect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

  const pageAnnots = state.annotations.filter((a) => a.pageNumber === pageNum);
  // Ưu tiên mục được tạo mới hơn nếu có lồng nhau
  for (let i = pageAnnots.length - 1; i >= 0; i--) {
    const ann = pageAnnots[i];
    if (!Array.isArray(ann.rects)) continue;
    for (const r of ann.rects) {
      if (
        nx >= r.x - 0.002 &&
        nx <= r.x + r.w + 0.004 &&
        ny >= r.y - 0.002 &&
        ny <= r.y + r.h + 0.003
      ) {
        return ann;
      }
    }
  }
  return null;
}

function setAnnotationHoverHighlight(pageWrapper, annotId) {
  if (activeHoveredAnnotId === annotId) return;
  activeHoveredAnnotId = annotId;

  document.querySelectorAll(".pdf-highlight-rect.is-hovered, .pdf-note-pin.is-hovered").forEach((el) => {
    el.classList.remove("is-hovered");
  });

  if (annotId && pageWrapper) {
    pageWrapper
      .querySelectorAll(`[data-annot-id="${annotId}"]`)
      .forEach((el) => el.classList.add("is-hovered"));
  }
}

function getAnnotationAnchorRectOnScreen(ann, pageWrapper) {
  const pageRect = pageWrapper.getBoundingClientRect();
  const r = ann.rects[0];
  return {
    left: pageRect.left + r.x * pageRect.width,
    top: pageRect.top + r.y * pageRect.height,
    right: pageRect.left + (r.x + r.w) * pageRect.width,
    bottom: pageRect.top + (r.y + r.h) * pageRect.height,
    width: r.w * pageRect.width,
    height: r.h * pageRect.height,
  };
}

function attachPageAnnotationInteractions(pageWrapper, pageNum) {
  // Trỏ chuột trực tiếp vào bất kỳ đâu trên cụm từ đóng khung là hiện ngay phần ghi chú
  pageWrapper.addEventListener("mousemove", (e) => {
    if (e.buttons === 1) return; // Đang giữ chuột kéo bôi đen thì không bật thẻ hover
    const popOpen = !els.popover.classList.contains("is-hidden") && els.popover.style.display !== "none";
    if (popOpen) return;

    const hitAnn = findAnnotationAtPoint(e.clientX, e.clientY, pageWrapper, pageNum);
    if (hitAnn) {
      clearTimeout(hoverCardHideTimer);
      if (activeHoveredAnnotId !== hitAnn.id) {
        setAnnotationHoverHighlight(pageWrapper, hitAnn.id);
        showHoverNoteCard(hitAnn, getAnnotationAnchorRectOnScreen(hitAnn, pageWrapper), pageWrapper);
      }
    } else if (activeHoveredAnnotId) {
      setAnnotationHoverHighlight(pageWrapper, null);
      scheduleHideHoverNoteCard();
    }
  });

  pageWrapper.addEventListener("mouseleave", () => {
    setAnnotationHoverHighlight(pageWrapper, null);
    scheduleHideHoverNoteCard();
  });

  // Bấm chuột đơn (không kéo chọn chữ) vào cụm từ đã đóng khung để mở sửa/xóa Note
  pageWrapper.addEventListener("click", (e) => {
    if (popoverJustClosedByOutsideMousedown) return;
    if (e.target.closest(".pdf-note-pin")) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return; // Nếu vừa bôi đen chữ mới thì nhường cho bộ dịch

    const hitAnn = findAnnotationAtPoint(e.clientX, e.clientY, pageWrapper, pageNum);
    if (hitAnn) {
      hideHoverNoteCard();
      openPopoverForExistingAnnotation(
        hitAnn,
        getAnnotationAnchorRectOnScreen(hitAnn, pageWrapper)
      );
    }
  });
}

function renderPageAnnotations(pageWrapper, pageNum) {
  const annotLayer = pageWrapper.querySelector(".pdf-annotation-layer");
  const pinsLayer = pageWrapper.querySelector(".pdf-pins-layer");
  if (!annotLayer || !pinsLayer) return;

  annotLayer.innerHTML = "";
  pinsLayer.innerHTML = "";

  const pageAnnots = state.annotations.filter((a) => a.pageNumber === pageNum);
  for (const ann of pageAnnots) {
    if (!Array.isArray(ann.rects) || !ann.rects.length) continue;

    const hasNoteText = Boolean(ann.note && ann.note.trim());
    const styleColor = ann.color || (hasNoteText ? "none" : "yellow");

    for (const r of ann.rects) {
      const box = document.createElement("div");
      box.className = `pdf-highlight-rect${hasNoteText ? " has-note-border" : ""}`;
      box.dataset.color = styleColor;
      box.dataset.annotId = ann.id;
      box.style.left = `${(r.x * 100).toFixed(3)}%`;
      box.style.top = `${(r.y * 100).toFixed(3)}%`;
      box.style.width = `${(r.w * 100).toFixed(3)}%`;
      box.style.height = `${(r.h * 100).toFixed(3)}%`;
      annotLayer.appendChild(box);
    }

    // Chấm ký hiệu siêu nhỏ (5-6px, mờ nhẹ, không chữ) đặt ngay trên góc khung đầu tiên, không che chữ xung quanh
    const firstRect = ann.rects[0];
    const pin = document.createElement("button");
    pin.type = "button";
    pin.dataset.annotId = ann.id;
    pin.className = `pdf-note-pin ${hasNoteText ? "has-note" : "only-highlight"}`;
    pin.style.left = `${Math.min(99, (firstRect.x + firstRect.w) * 100).toFixed(3)}%`;
    pin.style.top = `${(firstRect.y * 100).toFixed(3)}%`;
    pin.setAttribute("aria-label", hasNoteText ? "Xem hoặc sửa ghi chú" : "Sửa đánh dấu");

    pin.addEventListener("mouseenter", () => {
      clearTimeout(hoverCardHideTimer);
      setAnnotationHoverHighlight(pageWrapper, ann.id);
      showHoverNoteCard(ann, getAnnotationAnchorRectOnScreen(ann, pageWrapper), pageWrapper);
    });

    pin.addEventListener("mouseleave", () => {
      setAnnotationHoverHighlight(pageWrapper, null);
      scheduleHideHoverNoteCard();
    });

    pin.addEventListener("click", (e) => {
      e.stopPropagation();
      hideHoverNoteCard();
      openPopoverForExistingAnnotation(ann, getAnnotationAnchorRectOnScreen(ann, pageWrapper));
    });

    pinsLayer.appendChild(pin);
  }
}

function rerenderSinglePageAnnotations(pageNum) {
  const wrapper = els.pagesContainer.querySelector(
    `.pdf-page-wrapper[data-page-number="${pageNum}"]`
  );
  if (wrapper) {
    renderPageAnnotations(wrapper, pageNum);
  }
  updateExportPdfButtonUI();
}

let hoverCardHideTimer = null;

function scheduleHideHoverNoteCard() {
  clearTimeout(hoverCardHideTimer);
  hoverCardHideTimer = setTimeout(() => {
    hideHoverNoteCard();
  }, 200);
}

function showHoverNoteCard(ann, anchorRect, pageWrapper) {
  const noteText = (ann.note || "").trim();
  if (!noteText) return;

  clearTimeout(hoverCardHideTimer);
  els.hoverNoteQuote.textContent = `"${cleanInlineText(ann.selectedText)}"`;
  els.hoverNoteContent.textContent = noteText;
  setVisible(els.noteHoverCard, true, "flex");

  const cardRect = els.noteHoverCard.getBoundingClientRect();
  const pageRect = pageWrapper.getBoundingClientRect();
  const margin = 12;

  // Ưu tiên đặt thẻ Note ở khoảng trống bên phải lề trang báo để không che dòng đang đọc!
  let left = pageRect.right + 14;
  if (left + cardRect.width + margin > window.innerWidth) {
    left = anchorRect.right + 10;
    if (left + cardRect.width + margin > window.innerWidth) {
      left = Math.max(margin, anchorRect.left - cardRect.width - 10);
    }
  }

  let top = anchorRect.top - 6;
  top = Math.max(margin, Math.min(top, window.innerHeight - cardRect.height - margin));

  els.noteHoverCard.style.left = `${Math.round(left)}px`;
  els.noteHoverCard.style.top = `${Math.round(top)}px`;
}

function hideHoverNoteCard() {
  clearTimeout(hoverCardHideTimer);
  setVisible(els.noteHoverCard, false);
}

let savePageScrollTimer = null;
function updateVisiblePageIndicator() {
  if (!state.pdfDoc || isRestoringScrollPage) return;
  const wrappers = els.pagesContainer.querySelectorAll(".pdf-page-wrapper");
  if (!wrappers.length) return;

  // Tính điểm nhìn thực tế theo chiều cao màn hình trình duyệt (window.innerHeight) bên dưới thanh Header
  const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom || 56;
  const focusY = headerBottom + Math.max(60, (window.innerHeight - headerBottom) * 0.35);

  let bestPage = 1;
  let minDistance = Infinity;

  wrappers.forEach((wrapper) => {
    const rect = wrapper.getBoundingClientRect();
    if (rect.top <= focusY && rect.bottom >= focusY) {
      bestPage = Number(wrapper.dataset.pageNumber);
      minDistance = 0;
    } else if (minDistance > 0) {
      const dist = Math.min(Math.abs(rect.top - focusY), Math.abs(rect.bottom - focusY));
      if (dist < minDistance) {
        minDistance = dist;
        bestPage = Number(wrapper.dataset.pageNumber);
      }
    }
  });

  if (document.activeElement !== els.currentPage) {
    els.currentPage.value = String(bestPage);
  }

  if (state.lastPage !== bestPage) {
    state.lastPage = bestPage;
    clearTimeout(savePageScrollTimer);
    savePageScrollTimer = setTimeout(() => idbSaveCurrentPaper(), 800);
  }
}

function jumpToPageNumber(targetPage) {
  if (!state.pdfDoc) return;
  const pageNum = Math.max(1, Math.min(state.numPages, Math.floor(Number(targetPage) || 1)));
  els.currentPage.value = String(pageNum);
  const wrapper = els.pagesContainer.querySelector(`.pdf-page-wrapper[data-page-number="${pageNum}"]`);
  if (wrapper) {
    wrapper.scrollIntoView({ behavior: "smooth", block: "start" });
    state.lastPage = pageNum;
    idbSaveCurrentPaper();
  }
}

/* =========================================================
   XỬ LÝ BÔI ĐEN VĂN BẢN, DỊCH AI & GẮN HIGHLIGHT / NOTE
   ========================================================= */
function computeNormalizedRectsForRange(range, pageWrapper) {
  const pageRect = pageWrapper.getBoundingClientRect();
  if (!pageRect.width || !pageRect.height) return [];

  const rawRects = Array.from(range.getClientRects())
    .filter((r) => r.width > 1.5 && r.height > 1.5)
    .map((r) => ({
      x: Math.max(0, Math.min(1, (r.left - pageRect.left) / pageRect.width)),
      y: Math.max(0, Math.min(1, (r.top - pageRect.top) / pageRect.height)),
      w: Math.min(1, r.width / pageRect.width),
      h: Math.min(1, r.height / pageRect.height),
    }))
    .filter((r) => r.w > 0.001 && r.h > 0.002);

  if (!rawRects.length) return [];

  // Sắp xếp từ trên xuống dưới, từ trái qua phải và gộp các span trên cùng 1 dòng
  rawRects.sort((a, b) => (Math.abs(a.y - b.y) < 0.006 ? a.x - b.x : a.y - b.y));
  const merged = [rawRects[0]];

  for (let i = 1; i < rawRects.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawRects[i];
    const sameLine = Math.abs(curr.y - prev.y) < Math.min(prev.h, curr.h) * 0.55;
    const closeHorizontally = curr.x <= prev.x + prev.w + 0.025;

    if (sameLine && closeHorizontally) {
      const right = Math.max(prev.x + prev.w, curr.x + curr.w);
      const top = Math.min(prev.y, curr.y);
      const bottom = Math.max(prev.y + prev.h, curr.y + curr.h);
      prev.x = Math.min(prev.x, curr.x);
      prev.y = top;
      prev.w = right - prev.x;
      prev.h = bottom - top;
    } else {
      merged.push(curr);
    }
  }

  return merged;
}

function extractSurroundingContext(range, selectedText) {
  const node = range.startContainer;
  const startOffsetInNode = range.startOffset;

  const textLayer = (
    node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement
  )?.closest(".textLayer");

  if (!textLayer) return selectedText;

  const spans = Array.from(textLayer.querySelectorAll("span"));
  if (!spans.length) return selectedText;

  const anchorSpan = (
    node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement
  )?.closest("span");

  let fullPageText = "";
  let approxSelectionIndex = -1;

  for (const span of spans) {
    const piece = span.textContent || "";
    if (!piece) continue;

    if (span === anchorSpan) {
      approxSelectionIndex = fullPageText.length + startOffsetInNode;
    }

    if (fullPageText.endsWith("-") && /^[a-z]/.test(piece)) {
      fullPageText = fullPageText.slice(0, -1) + piece;
    } else if (fullPageText && !/\s$/.test(fullPageText) && !/^\s/.test(piece)) {
      fullPageText += " " + piece;
    } else {
      fullPageText += piece;
    }
  }

  if (approxSelectionIndex < 0) {
    const fallbackIdx = fullPageText.toLowerCase().indexOf(selectedText.toLowerCase());
    approxSelectionIndex = fallbackIdx >= 0 ? fallbackIdx : 0;
  }

  const halfWindow = 130;
  let start = Math.max(0, approxSelectionIndex - halfWindow);
  let end = Math.min(fullPageText.length, approxSelectionIndex + selectedText.length + halfWindow);

  while (start > 0 && !/\s/.test(fullPageText[start - 1]) && approxSelectionIndex - start < 170) {
    start--;
  }
  while (
    end < fullPageText.length &&
    !/\s/.test(fullPageText[end]) &&
    end - (approxSelectionIndex + selectedText.length) < 170
  ) {
    end++;
  }

  return fullPageText.slice(start, end).replace(/\s+/g, " ").trim();
}

function getSavedPopoverSize() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.POPOVER_SIZE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.width && parsed?.height) return parsed;
    }
  } catch {}
  return { width: 500, height: 470 };
}

function applyPopoverSizeConstraints(width, height) {
  const maxW = Math.max(340, window.innerWidth - 24);
  const maxH = Math.max(360, window.innerHeight - 20);
  const clampedW = Math.max(340, Math.min(maxW, Math.round(width)));
  const clampedH = Math.max(360, Math.min(maxH, Math.round(height)));
  els.popover.style.width = `${clampedW}px`;
  els.popover.style.height = `${clampedH}px`;
  return { width: clampedW, height: clampedH };
}

function getSavedPopoverPosition() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.POPOVER_POS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.left === "number" && typeof parsed?.top === "number") {
        return parsed;
      }
    }
  } catch {}
  return null;
}

function positionPopover(selectionRect) {
  const popover = els.popover;
  const saved = getSavedPopoverSize();
  // Nếu đang mở khung Note bên dưới mà chiều cao hơi nhỏ thì tạm nới thêm tối thiểu 545px cho thoáng
  const noteOpen = !els.noteEditorBox.classList.contains("is-hidden") && els.noteEditorBox.style.display !== "none";
  const targetH = noteOpen ? Math.max(saved.height, 545) : saved.height;
  applyPopoverSizeConstraints(saved.width, targetH);

  setVisible(popover, true, "flex");

  const popRect = popover.getBoundingClientRect();
  const margin = 12;
  const gap = 10;
  const savedPos = getSavedPopoverPosition();

  let left;
  let top;

  if (savedPos) {
    // Ưu tiên đặt đúng vị trí người dùng đã kéo tới (vẫn kẹp an toàn trong màn hình)
    left = Math.max(margin, Math.min(savedPos.left, window.innerWidth - popRect.width - margin));
    top = Math.max(margin, Math.min(savedPos.top, window.innerHeight - popRect.height - margin));
    setVisible(els.popoverResetPosBtn, true, "inline-block");
  } else {
    left = selectionRect.left + selectionRect.width / 2 - popRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

    top = selectionRect.bottom + gap;
    if (top + popRect.height + margin > window.innerHeight) {
      top = selectionRect.top - popRect.height - gap;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - popRect.height - margin));
    setVisible(els.popoverResetPosBtn, false);
  }

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

function hidePopover() {
  if (state.activeTranslateController) {
    state.activeTranslateController.abort();
    state.activeTranslateController = null;
  }
  setVisible(els.popover, false);
  setVisible(els.noteEditorBox, false);
  state.currentTranslation = null;
  state.pendingSelection = null;
  state.editingAnnotationId = null;
}

function markSelectedColorDot(activeColor) {
  document.querySelectorAll(".hl-color-btn").forEach((btn) => {
    if (btn.dataset.hlColor === activeColor) {
      btn.classList.add("ring-2", "ring-offset-1", "ring-indigo-600", "scale-110");
    } else {
      btn.classList.remove("ring-2", "ring-offset-1", "ring-indigo-600", "scale-110");
    }
  });
}

function isWordAlreadySaved(word, topicSlug) {
  const bank = getVocabBank();
  const list = bank[topicSlug] || [];
  const target = cleanInlineText(word).toLowerCase();
  return list.some((item) => cleanInlineText(item.word).toLowerCase() === target);
}

function updateSaveButtonForWord(word) {
  if (isWordAlreadySaved(word, state.topicSlug)) {
    els.saveVocabBtn.disabled = true;
    els.saveVocabBtn.textContent = "Đã có trong sổ ✓";
    els.saveVocabBtn.className =
      "shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-default";
  } else {
    els.saveVocabBtn.disabled = false;
    els.saveVocabBtn.textContent = "+ Lưu vào Flashcard";
    els.saveVocabBtn.className =
      "shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition";
  }
}

function renderTranslationResult(result, surroundingSentence, rect) {
  const fullSource = state.pendingSelection?.selectedText || cleanInlineText(result.word);
  state.currentTranslation = {
    word: fullSource,
    part_of_speech: cleanInlineText(result.part_of_speech) || "term",
    vietnamese_meaning: cleanInlineText(result.vietnamese_meaning),
    explanation: cleanInlineText(result.explanation),
    context_sentence: cleanInlineText(surroundingSentence),
  };

  setVisible(els.popoverLoading, false);
  setVisible(els.popoverLongSelection, false);
  setVisible(els.popoverError, false);
  setVisible(els.popoverResult, true, "flex");
  setVisible(els.fillAiMeaningToNoteBtn, true, "inline-block");

  els.resWord.textContent = state.currentTranslation.word;
  els.resPos.textContent = state.currentTranslation.part_of_speech;
  setVisible(els.resPos, true, "inline-block");
  els.resMeaning.textContent = state.currentTranslation.vietnamese_meaning;
  els.resExplanation.textContent = state.currentTranslation.explanation;
  els.resTopicHint.textContent = `${state.topicSlug}.csv`;
  if (els.resultScrollWrap) els.resultScrollWrap.scrollTop = 0;
  if (els.explanationScrollWrap) els.explanationScrollWrap.scrollTop = 0;

  updateSaveButtonForWord(state.currentTranslation.word);
  positionPopover(rect);
}

function isTruncatedCachedPassage(normalizedWord, cachedObj) {
  if (!cachedObj) return true;
  if (normalizedWord.length > 70) {
    const meaning = (cachedObj.vietnamese_meaning || "").trim();
    if (meaning.endsWith("...") || meaning.endsWith("…")) return true;
  }
  return false;
}

async function runTranslationForSelection(normalizedWord, surroundingSentence, rect) {
  const docCacheKey = normalizedWord.toLowerCase();
  const globalCacheKey = `v2::${state.topicSlug}::${docCacheKey}::${surroundingSentence.slice(0, 100)}`;

  // Ưu tiên 1: Nếu đã từng dịch đầy đủ trong chính bài báo này -> hiện tức thì 0 giây!
  if (
    state.docTranslations &&
    state.docTranslations[docCacheKey] &&
    !isTruncatedCachedPassage(normalizedWord, state.docTranslations[docCacheKey])
  ) {
    renderTranslationResult(state.docTranslations[docCacheKey], surroundingSentence, rect);
    return;
  }

  // Ưu tiên 2: Cache toàn cục trên máy
  const savedCache = getTranslationCache();
  if (savedCache[globalCacheKey] && !isTruncatedCachedPassage(normalizedWord, savedCache[globalCacheKey])) {
    state.docTranslations[docCacheKey] = savedCache[globalCacheKey];
    idbSaveCurrentPaper();
    renderTranslationResult(savedCache[globalCacheKey], surroundingSentence, rect);
    return;
  }

  if (state.activeTranslateController) {
    state.activeTranslateController.abort();
  }
  const abortController = new AbortController();
  state.activeTranslateController = abortController;

  els.popoverLoadingWord.textContent = `"${normalizedWord.slice(0, 50)}${normalizedWord.length > 50 ? "..." : ""}"`;
  setVisible(els.resPos, false);
  setVisible(els.popoverLoading, true, "flex");
  setVisible(els.popoverLongSelection, false);
  setVisible(els.popoverError, false);
  setVisible(els.popoverResult, false);
  setVisible(els.fillAiMeaningToNoteBtn, false);
  positionPopover(rect);

  const effectiveContext =
    cleanInlineText(state.paperContext).slice(0, 1500) ||
    "Bài báo nghiên cứu khoa học học thuật bằng tiếng Anh.";

  const isLongPassage = normalizedWord.length > 80;
  const prompt = isLongPassage
    ? `Bạn là chuyên gia dịch thuật bài báo khoa học Anh - Việt.
- Ngữ cảnh chuyên ngành của bài báo: ${effectiveContext}
- Đoạn văn tiếng Anh cần dịch đầy đủ:
"""
${normalizedWord}
"""

Yêu cầu bắt buộc:
- Dịch ĐẦY ĐỦ, TRỌN VẸN 100% toàn bộ tất cả các câu trong đoạn văn trên sang tiếng Việt chuẩn văn phong khoa học. TUYỆT ĐỐI KHÔNG được tóm tắt, KHÔNG lược bỏ câu và KHÔNG dùng dấu "..." để cắt bớt bản dịch.
Trả về JSON gồm:
- word: 4-6 từ đầu tiên của đoạn gốc
- part_of_speech: "passage" (hoặc "sentence" nếu là 1 câu)
- vietnamese_meaning: toàn bộ bản dịch tiếng Việt đầy đủ 100% của đoạn văn trên
- explanation: tóm tắt siêu ngắn (1 câu) luận điểm cốt lõi của đoạn văn này trong bài báo`
    : `Bạn là chuyên gia dịch thuật tài liệu khoa học Anh - Việt.
- Ngữ cảnh bài báo đang đọc: ${effectiveContext}
- Đoạn/câu chứa từ cần dịch: "${surroundingSentence}"
- Từ/cụm từ cần dịch: "${normalizedWord}"

Hãy dịch chính xác từ/cụm từ trên sang tiếng Việt sao cho sát nhất với ngữ cảnh học thuật của bài báo. Nếu đây là thuật ngữ chuyên ngành thường giữ nguyên tiếng Anh hoặc có cách dịch chuẩn trong giới học thuật Việt Nam, hãy ưu tiên cách dùng chuẩn đó.
Trả về JSON gồm:
- word: từ/cụm từ gốc đã làm sạch
- part_of_speech: từ loại (n, v, adj, adv, phrase...)
- vietnamese_meaning: nghĩa tiếng Việt chuẩn chuyên ngành nhất (không cắt cụt bằng dấu "...")
- explanation: giải thích ngắn gọn (1 câu) về sắc thái nghĩa của từ này trong câu ví dụ`;

  try {
    const data = await callGeminiStructured(prompt, TRANSLATION_SCHEMA, abortController.signal);
    state.docTranslations[docCacheKey] = data;
    setTranslationCacheEntry(globalCacheKey, data);
    idbSaveCurrentPaper();
    renderTranslationResult(data, surroundingSentence, rect);
  } catch (err) {
    if (err.name === "AbortError") return;

    setVisible(els.popoverLoading, false);
    setVisible(els.popoverLongSelection, false);
    setVisible(els.popoverResult, false);
    setVisible(els.popoverError, true, "block");
    els.popoverErrorMsg.textContent = err.message || "Không thể dịch nội dung này.";
    setVisible(
      els.popoverConfigKeyBtn,
      err.code === "MISSING_API_KEY" || err.code === "INVALID_API_KEY",
      "inline-block"
    );
    positionPopover(rect);
  }
}

async function handleTextSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

  const range = selection.getRangeAt(0);
  const startElem =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
  const endElem =
    range.endContainer.nodeType === Node.ELEMENT_NODE
      ? range.endContainer
      : range.endContainer.parentElement;

  const pageWrapper =
    startElem?.closest(".pdf-page-wrapper") || endElem?.closest(".pdf-page-wrapper");
  if (!pageWrapper) return;
  if (!startElem?.closest(".textLayer") && !endElem?.closest(".textLayer")) return;

  const rawSelected = selection.toString().trim();
  if (!rawSelected || rawSelected.length < 2) return;

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  const pageNumber = Number(pageWrapper.dataset.pageNumber || 1);
  const normRects = computeNormalizedRectsForRange(range, pageWrapper);
  const normalizedText = cleanInlineText(rawSelected);
  const surroundingSentence = extractSurroundingContext(range, normalizedText);

  state.editingAnnotationId = null;
  state.pendingSelection = {
    pageNumber,
    rects: normRects,
    selectedText: normalizedText,
    surroundingSentence,
    anchorRect: rect,
  };

  // Hiển thị nguyên văn đoạn cần dịch vào Box 1 có thanh cuộn riêng
  els.sourceSelectionBox.textContent = normalizedText;
  if (els.sourceScrollWrap) els.sourceScrollWrap.scrollTop = 0;

  // Reset trạng thái thanh Highlight/Note cho vùng chọn mới
  markSelectedColorDot(null);
  els.annotNoteInput.value = "";
  setVisible(els.noteEditorBox, false);
  setVisible(els.deleteAnnotBtn, false);
  setVisible(els.resPos, false);

  const hasLetters = (normalizedText.match(/[a-zA-Z]/g) || []).length >= 2;

  // Nếu đoạn bôi đen dài > 250 ký tự (qua nhiều câu): không tự gọi AI để tiết kiệm quota,
  // nhưng vẫn hiện thanh Highlight 4 màu + Gắn Note + nút tùy chọn dịch cả đoạn!
  if (normalizedText.length > 250 || !hasLetters) {
    setVisible(els.popoverLoading, false);
    setVisible(els.popoverResult, false);
    setVisible(els.popoverError, false);
    setVisible(els.popoverLongSelection, true, "flex");
    setVisible(els.fillAiMeaningToNoteBtn, false);
    els.longSelectionPreview.textContent = hasLetters
      ? "Đoạn văn dài — không tự dịch để tiết kiệm lượt AI. Bạn có thể tô Highlight, gắn Note hoặc bấm nút dưới để dịch."
      : "Bạn có thể chọn màu Highlight hoặc gắn ghi chú cho vùng này.";
    setVisible(els.translateLongBtn, hasLetters, "inline-block");
    positionPopover(rect);
    return;
  }

  await runTranslationForSelection(normalizedText, surroundingSentence, rect);
}

/* =========================================================
   TẠO / SỬA / XÓA HIGHLIGHT & GHI CHÚ TRÊN BÀI BÁO
   ========================================================= */
async function upsertAnnotation({ color = null, note = undefined }) {
  let targetAnn = null;

  if (state.editingAnnotationId) {
    targetAnn = state.annotations.find((a) => a.id === state.editingAnnotationId);
    if (targetAnn) {
      if (color) targetAnn.color = color;
      if (note !== undefined) targetAnn.note = note.trim();
    }
  } else if (state.pendingSelection && state.pendingSelection.rects.length > 0) {
    // Mặc định: Nếu gắn Note mà chưa bấm chọn màu Highlight -> dùng khung viền mỏng ("none") thay vì tô màu nền!
    const defaultStyle = color || (note !== undefined ? "none" : "yellow");
    targetAnn = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      pageNumber: state.pendingSelection.pageNumber,
      selectedText: state.pendingSelection.selectedText,
      color: defaultStyle,
      note: note !== undefined ? note.trim() : "",
      rects: state.pendingSelection.rects,
      createdAt: new Date().toISOString(),
    };
    state.annotations.push(targetAnn);
    state.editingAnnotationId = targetAnn.id;
    setVisible(els.deleteAnnotBtn, true, "inline-block");
  }

  if (!targetAnn) return;

  markSelectedColorDot(targetAnn.color);
  rerenderSinglePageAnnotations(targetAnn.pageNumber);
  await idbSaveCurrentPaper();
}

function openPopoverForExistingAnnotation(ann, anchorRect) {
  state.editingAnnotationId = ann.id;
  state.pendingSelection = {
    pageNumber: ann.pageNumber,
    rects: ann.rects,
    selectedText: ann.selectedText,
    surroundingSentence: ann.selectedText,
    anchorRect,
  };

  els.sourceSelectionBox.textContent = ann.selectedText;
  if (els.sourceScrollWrap) els.sourceScrollWrap.scrollTop = 0;

  markSelectedColorDot(ann.color || "none");
  els.annotNoteInput.value = ann.note || "";
  els.annotNoteInput.scrollTop = 0;
  setVisible(els.deleteAnnotBtn, true, "inline-block");
  setVisible(els.noteEditorBox, true, "block");
  setVisible(els.resPos, false);

  const docKey = cleanInlineText(ann.selectedText).toLowerCase();
  const cachedTrans = state.docTranslations?.[docKey];

  if (cachedTrans) {
    renderTranslationResult(cachedTrans, ann.selectedText, anchorRect);
  } else {
    setVisible(els.popoverLoading, false);
    setVisible(els.popoverError, false);
    setVisible(els.popoverResult, false);
    setVisible(els.popoverLongSelection, true, "flex");
    els.longSelectionPreview.textContent = "Bấm nút bên dưới nếu bạn muốn AI dịch đoạn đã đánh dấu này.";
    setVisible(els.translateLongBtn, ann.selectedText.length >= 2, "inline-block");
    setVisible(els.fillAiMeaningToNoteBtn, false);
    positionPopover(anchorRect);
  }
}

async function deleteActiveAnnotation() {
  if (!state.editingAnnotationId) return;
  const idx = state.annotations.findIndex((a) => a.id === state.editingAnnotationId);
  if (idx >= 0) {
    const pageNum = state.annotations[idx].pageNumber;
    state.annotations.splice(idx, 1);
    hidePopover();
    rerenderSinglePageAnnotations(pageNum);
    await idbSaveCurrentPaper();
  }
}

/* =========================================================
   XUẤT FILE PDF KÈM HIGHLIGHT & STICKY NOTE TIẾNG VIỆT (PDF-LIB)
   ========================================================= */
async function exportAnnotatedPdf() {
  if (!state.rawPdfBytes || !window.PDFLib) {
    showAlert("Chưa sẵn sàng dữ liệu PDF để xuất file.");
    return;
  }

  const originalBtnHtml = els.exportAnnotatedPdfBtn.innerHTML;
  els.exportAnnotatedPdfBtn.disabled = true;
  els.exportAnnotatedPdfBtn.textContent = "Đang xuất PDF...";

  try {
    const { PDFDocument, PDFName, PDFArray, PDFHexString, rgb, BlendMode } = window.PDFLib;
    const pdfDoc = await PDFDocument.load(state.rawPdfBytes);
    const pages = pdfDoc.getPages();

    for (const ann of state.annotations) {
      const page = pages[(ann.pageNumber || 1) - 1];
      if (!page || !Array.isArray(ann.rects) || !ann.rects.length) continue;

      const { width, height } = page.getSize();
      const hasNote = Boolean(ann.note && ann.note.trim());
      const styleKey = ann.color || (hasNote ? "none" : "yellow");
      const palette = HIGHLIGHT_COLORS[styleKey] || HIGHLIGHT_COLORS.none;
      const [cr, cg, cb] = palette.rgb;

      const quadPoints = [];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const r of ann.rects) {
        const rx = r.x * width;
        const rw = r.w * width;
        const rh = r.h * height;
        const ry = height - (r.y + r.h) * height;

        if (styleKey === "none") {
          // Chế độ Note đóng khung viền mỏng (không tô nền, không che bất kỳ nét chữ nào)
          page.drawRectangle({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            borderColor: rgb(0.31, 0.27, 0.9),
            borderWidth: 0.65,
            borderOpacity: 0.6,
          });
        } else {
          // Chế độ tô màu nền Highlight bằng BlendMode.Multiply + viền mỏng nếu có kèm Note
          page.drawRectangle({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            color: rgb(cr, cg, cb),
            opacity: 0.45,
            blendMode: BlendMode.Multiply,
            ...(hasNote
              ? {
                  borderColor: rgb(0.31, 0.27, 0.9),
                  borderWidth: 0.55,
                  borderOpacity: 0.55,
                }
              : {}),
          });
        }

        minX = Math.min(minX, rx);
        minY = Math.min(minY, ry);
        maxX = Math.max(maxX, rx + rw);
        maxY = Math.max(maxY, ry + rh);

        quadPoints.push(rx, ry + rh, rx + rw, ry + rh, rx, ry, rx + rw, ry);
      }

      // Nếu có Ghi chú -> chấm ký hiệu siêu nhỏ góc trên khung + vùng hover ẩn chứa nội dung Note chuẩn Unicode
      const noteText = (ann.note || "").trim();
      if (noteText) {
        const firstR = ann.rects[0];
        const dotX = Math.min(width - 4, (firstR.x + firstR.w) * width);
        const dotY = height - firstR.y * height;
        page.drawCircle({
          x: dotX,
          y: dotY,
          size: 1.6,
          color: rgb(0.31, 0.27, 0.9),
          opacity: 0.65,
        });

        let annotsArray = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
        if (!annotsArray) {
          annotsArray = pdfDoc.context.obj([]);
          page.node.set(PDFName.of("Annots"), annotsArray);
        }

        // Gắn nội dung Note trực tiếp vào toàn bộ vùng khung: trỏ chuột vào cụm từ trên Edge/Chrome/Adobe hiện ngay Note, không có icon to che chữ!
        const hlAnnot = pdfDoc.context.obj({
          Type: "Annot",
          Subtype: "Highlight",
          Rect: [minX, minY, maxX, maxY],
          QuadPoints: quadPoints,
          Contents: PDFHexString.fromText(noteText),
          T: PDFHexString.fromText("PaperVocab AI"),
          C: palette.rgb,
          CA: 0.01,
          F: 4,
        });
        annotsArray.push(pdfDoc.context.register(hlAnnot));
      }
    }

    const outBytes = await pdfDoc.save();
    const blob = new Blob([outBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);

    const baseName = (state.filename || "paper").replace(/\.pdf$/i, "");
    const link = document.createElement("a");
    link.href = url;
    link.download = `${baseName}_annotated.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch (err) {
    showAlert(`Không thể xuất file PDF: ${err.message || err}`);
  } finally {
    els.exportAnnotatedPdfBtn.innerHTML = originalBtnHtml;
    els.annotCountBadge = document.getElementById("annot-count-badge");
    updateExportPdfButtonUI();
  }
}

/* =========================================================
   LƯU FLASHCARD & XUẤT CSV CHUẨN EXCEL
   ========================================================= */
function saveCurrentVocab() {
  if (!state.currentTranslation) return;

  const slug = sanitizeSlug(state.topicSlug);
  const bank = getVocabBank();
  if (!Array.isArray(bank[slug])) bank[slug] = [];

  const targetKey = state.currentTranslation.word.toLowerCase();
  const exists = bank[slug].some(
    (item) => cleanInlineText(item.word).toLowerCase() === targetKey
  );

  if (!exists) {
    bank[slug].push({
      ...state.currentTranslation,
      topic_slug: slug,
      created_at: new Date().toISOString(),
    });
    saveVocabBank(bank);
  }

  updateSaveButtonForWord(state.currentTranslation.word);
  updateVocabCountersUI();
}

function escapeCsvCell(val) {
  const cleaned = cleanInlineText(val || "");
  if (/[",\r\n]/.test(cleaned)) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

function downloadCsvForTopic(topicSlug) {
  const slug = sanitizeSlug(topicSlug);
  const bank = getVocabBank();
  const rows = bank[slug] || [];
  if (!rows.length) {
    showAlert(`Chưa có từ vựng nào trong chủ đề "${slug}".`);
    return;
  }

  const headers = [
    "Word",
    "Part_of_Speech",
    "Vietnamese_Meaning",
    "Explanation",
    "Context_Sentence",
    "Topic",
  ];

  const csvLines = [headers.join(",")];
  for (const r of rows) {
    csvLines.push(
      [
        escapeCsvCell(r.word),
        escapeCsvCell(r.part_of_speech),
        escapeCsvCell(r.vietnamese_meaning),
        escapeCsvCell(r.explanation),
        escapeCsvCell(r.context_sentence),
        escapeCsvCell(slug),
      ].join(",")
    );
  }

  const csvContent = "\uFEFF" + csvLines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* =========================================================
   MODALS: SỔ TỪ VỰNG & CÀI ĐẶT API KEY
   ========================================================= */
function openVocabModal() {
  const bank = getVocabBank();
  const topics = Object.keys(bank).filter((k) => (bank[k] || []).length > 0);
  if (!topics.includes(state.topicSlug)) {
    topics.unshift(state.topicSlug);
  }

  els.vocabTopicSelector.innerHTML = "";
  for (const slug of topics) {
    const count = (bank[slug] || []).length;
    const opt = document.createElement("option");
    opt.value = slug;
    opt.textContent = `${slug}.csv (${count} từ)`;
    if (slug === state.topicSlug) opt.selected = true;
    els.vocabTopicSelector.appendChild(opt);
  }

  renderVocabModalList(els.vocabTopicSelector.value || state.topicSlug);
  setVisible(els.vocabModal, true, "flex");
}

function renderVocabModalList(slug) {
  const bank = getVocabBank();
  const rows = bank[slug] || [];
  els.vocabListBody.innerHTML = "";

  if (!rows.length) {
    els.vocabListBody.innerHTML = `
      <div class="text-center py-10 text-slate-400">
        Chưa có từ vựng nào được lưu trong bộ <strong>${slug}.csv</strong>.<br/>
        Hãy bôi đen từ trên trang PDF và bấm "+ Lưu vào Flashcard".
      </div>`;
    return;
  }

  rows.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className =
      "p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3";

    const info = document.createElement("div");
    info.className = "space-y-1 min-w-0";

    const topRow = document.createElement("div");
    topRow.className = "flex items-center gap-2 flex-wrap";

    const wordEl = document.createElement("span");
    wordEl.className = "font-bold text-slate-900 text-sm";
    wordEl.textContent = item.word;

    const posEl = document.createElement("span");
    posEl.className =
      "px-1.5 py-0.2 rounded text-[10px] font-semibold uppercase bg-indigo-50 text-indigo-700 border border-indigo-100";
    posEl.textContent = item.part_of_speech || "term";

    const meaningEl = document.createElement("span");
    meaningEl.className = "font-bold text-indigo-700 text-sm";
    meaningEl.textContent = `— ${item.vietnamese_meaning}`;

    topRow.append(wordEl, posEl, meaningEl);

    const expEl = document.createElement("p");
    expEl.className = "text-slate-600";
    expEl.textContent = item.explanation || "";

    const ctxEl = document.createElement("p");
    ctxEl.className = "text-[11px] text-slate-400 italic truncate";
    ctxEl.textContent = item.context_sentence ? `"${item.context_sentence}"` : "";

    info.append(topRow, expEl, ctxEl);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "text-slate-400 hover:text-rose-600 px-1.5 py-0.5 text-xs font-semibold shrink-0";
    delBtn.textContent = "Xóa";
    delBtn.addEventListener("click", () => {
      const latestBank = getVocabBank();
      if (Array.isArray(latestBank[slug])) {
        latestBank[slug].splice(idx, 1);
        saveVocabBank(latestBank);
        renderVocabModalList(slug);
        updateVocabCountersUI();
      }
    });

    card.append(info, delBtn);
    els.vocabListBody.appendChild(card);
  });
}

function openApiKeyModal() {
  els.apikeyInput.value = getApiKey();
  setVisible(els.apikeyTestMsg, false);
  setVisible(els.apikeyModal, true, "flex");
}

function showApiKeyMessage(text, isSuccess) {
  els.apikeyTestMsg.textContent = text;
  els.apikeyTestMsg.className = isSuccess
    ? "text-xs font-medium rounded-lg px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200"
    : "text-xs font-medium rounded-lg px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200";
  setVisible(els.apikeyTestMsg, true, "block");
}

/* =========================================================
   ĐĂNG KÝ SỰ KIỆN GIAO DIỆN
   ========================================================= */
els.fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) {
    handlePdfFile(file);
    e.target.value = "";
  }
});

els.openLibraryBtn.addEventListener("click", openLibraryModal);
els.closeLibraryModalBtn.addEventListener("click", () => setVisible(els.libraryModal, false));

els.exportAnnotatedPdfBtn.addEventListener("click", exportAnnotatedPdf);

let dragDepth = 0;
window.addEventListener("dragenter", (e) => {
  if (e.dataTransfer?.types?.includes("Files")) {
    e.preventDefault();
    dragDepth++;
    setVisible(els.dragOverlay, true, "flex");
  }
});
window.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
});
window.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) setVisible(els.dragOverlay, false);
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  setVisible(els.dragOverlay, false);
  const file = e.dataTransfer?.files?.[0];
  if (file) handlePdfFile(file);
});

els.zoomInBtn.addEventListener("click", () => {
  if (!state.pdfDoc) return;
  hidePopover();
  state.scale = Math.min(state.maxScale, Math.round((state.scale + state.scaleStep) * 100) / 100);
  renderAllPages(state.lastPage);
  idbSaveCurrentPaper();
});

els.zoomOutBtn.addEventListener("click", () => {
  if (!state.pdfDoc) return;
  hidePopover();
  state.scale = Math.max(state.minScale, Math.round((state.scale - state.scaleStep) * 100) / 100);
  renderAllPages(state.lastPage);
  idbSaveCurrentPaper();
});

els.dropzoneArea.addEventListener("scroll", () => {
  hideHoverNoteCard();
  updateVisiblePageIndicator();
});
window.addEventListener("scroll", () => {
  hideHoverNoteCard();
  updateVisiblePageIndicator();
});

els.currentPage.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    jumpToPageNumber(els.currentPage.value);
    els.currentPage.blur();
  }
});
els.currentPage.addEventListener("change", () => {
  jumpToPageNumber(els.currentPage.value);
});

els.toggleContextBtn.addEventListener("click", () => {
  const hiddenNow = els.contextPanel.classList.contains("is-hidden") || els.contextPanel.style.display === "none";
  setVisible(els.contextPanel, hiddenNow, "block");
});

els.saveContextBtn.addEventListener("click", async () => {
  state.userEditedContext = true;
  state.topicName = els.topicNameInput.value.trim() || "Chuyên ngành";
  state.topicSlug = sanitizeSlug(els.topicSlugInput.value);
  state.paperContext = els.paperContextInput.value.trim();
  syncTopicUI(true);
  await idbSaveCurrentPaper();

  setVisible(els.contextStatusMsg, true, "inline");
  setTimeout(() => setVisible(els.contextStatusMsg, false), 2000);
});

els.downloadCsvBtn.addEventListener("click", () => downloadCsvForTopic(state.topicSlug));
els.openVocabDrawerBtn.addEventListener("click", openVocabModal);
els.closeVocabModalBtn.addEventListener("click", () => setVisible(els.vocabModal, false));
els.vocabTopicSelector.addEventListener("change", (e) => renderVocabModalList(e.target.value));
els.modalDownloadCsvBtn.addEventListener("click", () => {
  downloadCsvForTopic(els.vocabTopicSelector.value || state.topicSlug);
});

// Kéo di chuyển cả khung dịch sang vị trí khác & ghi nhớ tọa độ
if (els.popoverDragHeader) {
  els.popoverDragHeader.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return; // Không kéo khi bấm nút Đóng / Reset
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = els.popover.getBoundingClientRect();

    document.body.classList.add("pv-dragging");

    const onMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      const margin = 8;
      const maxLeft = Math.max(margin, window.innerWidth - startRect.width - margin);
      const maxTop = Math.max(margin, window.innerHeight - startRect.height - margin);

      const newLeft = Math.max(margin, Math.min(maxLeft, Math.round(startRect.left + dx)));
      const newTop = Math.max(margin, Math.min(maxTop, Math.round(startRect.top + dy)));
      els.popover.style.left = `${newLeft}px`;
      els.popover.style.top = `${newTop}px`;
    };

    const onUp = () => {
      document.body.classList.remove("pv-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const finalRect = els.popover.getBoundingClientRect();
      try {
        localStorage.setItem(
          STORAGE_KEYS.POPOVER_POS,
          JSON.stringify({
            left: Math.round(finalRect.left),
            top: Math.round(finalRect.top),
          })
        );
        setVisible(els.popoverResetPosBtn, true, "inline-block");
      } catch {}
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

if (els.popoverResetPosBtn) {
  els.popoverResetPosBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    localStorage.removeItem(STORAGE_KEYS.POPOVER_POS);
    setVisible(els.popoverResetPosBtn, false);
    if (state.pendingSelection?.anchorRect) {
      positionPopover(state.pendingSelection.anchorRect);
    }
  });
}

// Kéo to/nhỏ khung dịch tùy ý bằng tay cầm góc dưới-phải & ghi nhớ kích thước ưa thích
if (els.popoverResizeHandle) {
  els.popoverResizeHandle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = els.popover.getBoundingClientRect();
    const startW = startRect.width;
    const startH = startRect.height;

    document.body.classList.add("pv-resizing");

    const onMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      const maxAllowedW = Math.max(340, window.innerWidth - startRect.left - 12);
      const maxAllowedH = Math.max(360, window.innerHeight - startRect.top - 12);
      const newW = Math.max(340, Math.min(maxAllowedW, Math.round(startW + dx)));
      const newH = Math.max(360, Math.min(maxAllowedH, Math.round(startH + dy)));
      els.popover.style.width = `${newW}px`;
      els.popover.style.height = `${newH}px`;
    };

    const onUp = () => {
      document.body.classList.remove("pv-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const finalRect = els.popover.getBoundingClientRect();
      try {
        localStorage.setItem(
          STORAGE_KEYS.POPOVER_SIZE,
          JSON.stringify({
            width: Math.round(finalRect.width),
            height: Math.round(finalRect.height),
          })
        );
      } catch {}
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

// Sự kiện Thanh công cụ Highlight & Note trong Popover
document.querySelectorAll(".hl-color-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const color = btn.dataset.hlColor || "yellow";
    await upsertAnnotation({ color });
  });
});

els.toggleNoteEditorBtn.addEventListener("click", () => {
  const isHidden = els.noteEditorBox.classList.contains("is-hidden") || els.noteEditorBox.style.display === "none";
  setVisible(els.noteEditorBox, isHidden, "block");
  if (isHidden) {
    els.annotNoteInput.focus();
  }
  if (state.pendingSelection?.anchorRect) {
    positionPopover(state.pendingSelection.anchorRect);
  }
});

els.fillAiMeaningToNoteBtn.addEventListener("click", () => {
  if (!state.currentTranslation) return;
  const t = state.currentTranslation;
  const prefix = t.word.length > 60 ? "Bản dịch AI" : `${t.word} (${t.part_of_speech})`;
  const formatted = `${prefix}: ${t.vietnamese_meaning}${t.explanation ? ` — ${t.explanation}` : ""}`;
  els.annotNoteInput.value = els.annotNoteInput.value.trim()
    ? `${els.annotNoteInput.value.trim()}\n${formatted}`
    : formatted;
  els.annotNoteInput.scrollTop = els.annotNoteInput.scrollHeight;
  els.annotNoteInput.focus();
});

els.saveAnnotNoteBtn.addEventListener("click", async () => {
  const noteVal = els.annotNoteInput.value;
  await upsertAnnotation({ note: noteVal });
  hidePopover();
  window.getSelection()?.removeAllRanges();
});

els.deleteAnnotBtn.addEventListener("click", deleteActiveAnnotation);

els.translateLongBtn.addEventListener("click", async () => {
  if (!state.pendingSelection) return;
  const { selectedText, surroundingSentence, anchorRect } = state.pendingSelection;
  await runTranslationForSelection(selectedText.slice(0, 2200), surroundingSentence, anchorRect);
});

els.popoverCloseBtn.addEventListener("click", hidePopover);

// Cho phép di chuột vào thẻ Hover Note để cuộn đọc các ghi chú dài mà không bị tắt mất
els.noteHoverCard.addEventListener("mouseenter", () => {
  clearTimeout(hoverCardHideTimer);
});
els.noteHoverCard.addEventListener("mouseleave", () => {
  hideHoverNoteCard();
});

// API Key Modal events
els.openApikeyBtn.addEventListener("click", openApiKeyModal);
els.popoverConfigKeyBtn.addEventListener("click", () => {
  hidePopover();
  openApiKeyModal();
});
els.closeApikeyModalBtn.addEventListener("click", () => setVisible(els.apikeyModal, false));

els.toggleShowKey.addEventListener("change", (e) => {
  els.apikeyInput.type = e.target.checked ? "text" : "password";
});

els.clearApikeyBtn.addEventListener("click", () => {
  els.apikeyInput.value = "";
  setApiKey("");
  showApiKeyMessage("Đã xóa API Key khỏi trình duyệt trên máy này.", true);
});

els.testApikeyBtn.addEventListener("click", async () => {
  const candidate = els.apikeyInput.value.trim();
  if (!candidate) {
    showApiKeyMessage("Vui lòng dán mã API Key trước khi kiểm tra.", false);
    return;
  }
  els.testApikeyBtn.disabled = true;
  els.testApikeyBtn.textContent = "Đang kiểm tra...";
  try {
    await callGeminiStructured(
      'Dịch từ "method" sang tiếng Việt.',
      TRANSLATION_SCHEMA,
      null,
      candidate
    );
    setApiKey(candidate);
    showApiKeyMessage("Kết nối thành công! API Key hoạt động rất tốt ✓", true);
  } catch (err) {
    showApiKeyMessage(err.message || "Không thể kết nối với API Key này.", false);
  } finally {
    els.testApikeyBtn.disabled = false;
    els.testApikeyBtn.textContent = "Kiểm tra kết nối";
  }
});

els.saveApikeyBtn.addEventListener("click", () => {
  const candidate = els.apikeyInput.value.trim();
  if (!candidate) {
    showApiKeyMessage("Vui lòng dán mã API Key của bạn (ví dụ AQ.Ab8... hoặc AIza...).", false);
    return;
  }
  setApiKey(candidate);
  setVisible(els.apikeyModal, false);
  hideAlert();
});

// Help Modal events
els.openHelpBtn.addEventListener("click", () => setVisible(els.helpModal, true, "flex"));
els.emptyOpenHelpBtn.addEventListener("click", () => setVisible(els.helpModal, true, "flex"));
els.closeHelpModalBtn.addEventListener("click", () => setVisible(els.helpModal, false));

// PWA Install Prompt
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  setVisible(els.installPwaBtn, true, "inline-flex");
});

els.installPwaBtn.addEventListener("click", async () => {
  if (!deferredPwaPrompt) return;
  deferredPwaPrompt.prompt();
  await deferredPwaPrompt.userChoice;
  deferredPwaPrompt = null;
  setVisible(els.installPwaBtn, false);
});

/* =========================================================
   MODULE TÀI KHOẢN GOOGLE & ĐỒNG BỘ THƯ MỤC "PaperVocab" TRÊN DRIVE
   ========================================================= */
let driveSyncDebounceTimer = null;

function getGoogleClientId() {
  return (
    localStorage.getItem(STORAGE_KEYS.GOOGLE_CLIENT_ID) ||
    DEFAULT_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
}

function loadSavedDriveSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.GDRIVE_SESSION);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    driveState.accessToken = parsed.accessToken || "";
    driveState.expiresAt = Number(parsed.expiresAt || 0);
    driveState.user = parsed.user || null;
    driveState.folderId = parsed.folderId || "";
    driveState.syncFileId = parsed.syncFileId || "";
    driveState.remotePapersMeta = parsed.remotePapersMeta || {};
  } catch {
    // Bỏ qua nếu dữ liệu cũ lỗi
  }
}

function saveDriveSession() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.GDRIVE_SESSION,
      JSON.stringify({
        accessToken: driveState.accessToken,
        expiresAt: driveState.expiresAt,
        user: driveState.user,
        folderId: driveState.folderId,
        syncFileId: driveState.syncFileId,
        remotePapersMeta: driveState.remotePapersMeta,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
  updateDriveHeaderButtonUI();
}

function isDriveTokenValid() {
  return Boolean(driveState.accessToken && Date.now() < driveState.expiresAt - 30000);
}

function isDriveReady() {
  return Boolean(isDriveTokenValid() && driveState.folderId);
}

function updateDriveHeaderButtonUI() {
  if (isDriveReady() && driveState.user) {
    const shortName = (driveState.user.name || driveState.user.email || "Drive").split(" ")[0];
    els.driveBtnLabel.textContent = driveState.syncing ? "Đang lưu..." : shortName;
    els.openDriveBtn.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold transition";
    els.driveSyncDot.className = driveState.syncing
      ? "w-2 h-2 rounded-full bg-amber-500 animate-ping"
      : "w-2 h-2 rounded-full bg-emerald-500";
    setVisible(els.driveSyncDot, true, "inline-block");
  } else if (driveState.user && !isDriveTokenValid()) {
    els.driveBtnLabel.textContent = "Kết nối lại";
    els.openDriveBtn.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold transition";
    els.driveSyncDot.className = "w-2 h-2 rounded-full bg-amber-500";
    setVisible(els.driveSyncDot, true, "inline-block");
  } else {
    els.driveBtnLabel.textContent = "Đăng nhập";
    els.openDriveBtn.className =
      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition";
    setVisible(els.driveSyncDot, false);
  }
}

function showDriveMessage(text, isSuccess = true) {
  els.driveModalMsg.textContent = text;
  els.driveModalMsg.className = isSuccess
    ? "text-xs font-medium rounded-lg px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200"
    : "text-xs font-medium rounded-lg px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200";
  setVisible(els.driveModalMsg, true, "block");
}

function renderDriveModalViews() {
  const clientId = getGoogleClientId();
  els.googleClientidInput.value = clientId;

  if (!clientId) {
    setVisible(els.driveClientidSetup, true, "block");
    setVisible(els.driveLoggedOutView, false);
    setVisible(els.driveFolderConsentView, false);
    setVisible(els.driveLoggedInView, false);
    return;
  }

  setVisible(els.driveClientidSetup, false);

  if (isDriveTokenValid() && !driveState.folderId) {
    setVisible(els.driveLoggedOutView, false);
    setVisible(els.driveFolderConsentView, true, "block");
    setVisible(els.driveLoggedInView, false);
    els.consentUserEmail.textContent = driveState.user?.email || "bạn";
    return;
  }

  if (isDriveReady()) {
    setVisible(els.driveLoggedOutView, false);
    setVisible(els.driveFolderConsentView, false);
    setVisible(els.driveLoggedInView, true, "block");
    els.driveUserName.textContent = driveState.user?.name || "Tài khoản Google";
    els.driveUserEmail.textContent = driveState.user?.email || "";
    els.openDriveFolderLink.href = `https://drive.google.com/drive/folders/${driveState.folderId}`;
    return;
  }

  setVisible(els.driveLoggedOutView, true, "block");
  setVisible(els.driveFolderConsentView, false);
  setVisible(els.driveLoggedInView, false);
}

function openDriveModal() {
  setVisible(els.driveModalMsg, false);
  renderDriveModalViews();
  setVisible(els.driveModal, true, "flex");
}

async function driveApiFetch(url, options = {}) {
  if (!isDriveTokenValid()) {
    throw new Error("Phiên đăng nhập Google đã hết hạn.");
  }
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${driveState.accessToken}`);
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    driveState.accessToken = "";
    driveState.expiresAt = 0;
    saveDriveSession();
    throw new Error("Phiên Google đã hết hạn, vui lòng bấm Đăng nhập lại.");
  }
  return res;
}

async function findExistingPaperVocabFolder() {
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_FOLDER_NAME}' and trashed=false`
  );
  const res = await driveApiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`
  );
  const data = await res.json();
  return data.files?.[0]?.id || "";
}

async function createPaperVocabFolderOnDrive() {
  const res = await driveApiFetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || "Không thể tạo thư mục trên Google Drive.");
  }
  return data.id;
}

async function listFilesInPaperVocabFolder() {
  if (!driveState.folderId) return [];
  const q = encodeURIComponent(`'${driveState.folderId}' in parents and trashed=false`);
  const res = await driveApiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,appProperties,modifiedTime)&pageSize=200`
  );
  const data = await res.json();
  return data.files || [];
}

async function uploadMultipartToDrive({ metadata, contentBytes, mimeType, existingFileId = "" }) {
  const boundary = "pv_drive_boundary_" + Math.random().toString(36).slice(2);
  const metaHeader =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const enc = new TextEncoder();
  const part1 = enc.encode(metaHeader);
  const part2 = contentBytes instanceof Uint8Array ? contentBytes : enc.encode(String(contentBytes));
  const part3 = enc.encode(closing);

  const combined = new Uint8Array(part1.byteLength + part2.byteLength + part3.byteLength);
  combined.set(part1, 0);
  combined.set(part2, part1.byteLength);
  combined.set(part3, part1.byteLength + part2.byteLength);

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name";

  const res = await driveApiFetch(url, {
    method: existingFileId ? "PATCH" : "POST",
    headers: {
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: combined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || "Lỗi tải tệp lên Google Drive.");
  }
  return data;
}

async function downloadDriveFileBytes(fileId) {
  const res = await driveApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} khi tải PDF từ Drive`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

async function downloadDriveJsonFile(fileId) {
  const res = await driveApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

async function uploadPaperPdfToDriveIfNeeded(docId) {
  if (!isDriveReady()) return null;
  const localRec = await idbGetPaper(docId);
  if (!localRec || !localRec.pdfBytes) return null;
  if (localRec.driveFileId) return localRec.driveFileId;

  const existingFiles = await listFilesInPaperVocabFolder();
  const matched = existingFiles.find(
    (f) => f.appProperties?.pvDocId === docId || (f.name === localRec.filename && Number(f.size) === localRec.fileSize)
  );

  let driveFileId = matched?.id || "";
  if (!driveFileId) {
    const uploaded = await uploadMultipartToDrive({
      metadata: {
        name: localRec.filename,
        parents: [driveState.folderId],
        appProperties: { pvDocId: docId },
      },
      contentBytes:
        localRec.pdfBytes instanceof Uint8Array
          ? localRec.pdfBytes
          : new Uint8Array(localRec.pdfBytes),
      mimeType: "application/pdf",
    });
    driveFileId = uploaded.id;
  }

  localRec.driveFileId = driveFileId;
  await idbPutRawRecord(localRec);
  return driveFileId;
}

function mergeVocabBanks(localBank, remoteBank) {
  const merged = { ...(remoteBank || {}) };
  for (const [slug, list] of Object.entries(localBank || {})) {
    if (!Array.isArray(merged[slug])) merged[slug] = [];
    for (const item of list || []) {
      const wKey = cleanInlineText(item.word).toLowerCase();
      const exists = merged[slug].some(
        (x) => cleanInlineText(x.word).toLowerCase() === wKey
      );
      if (!exists) merged[slug].push(item);
    }
  }
  return merged;
}

async function syncWithGoogleDrive({ uploadLocalPdfs = true } = {}) {
  if (!isDriveReady() || driveState.syncing) return;
  driveState.syncing = true;
  updateDriveHeaderButtonUI();

  try {
    const folderFiles = await listFilesInPaperVocabFolder();
    const syncFile = folderFiles.find((f) => f.name === DRIVE_SYNC_FILENAME);
    if (syncFile) driveState.syncFileId = syncFile.id;

    const remoteState = syncFile ? await downloadDriveJsonFile(syncFile.id) : null;

    // 1. Khôi phục hoặc đồng bộ API Key
    if (!getApiKey() && remoteState?.apiKey) {
      setApiKey(remoteState.apiKey, false);
    }

    // 2. Hợp nhất 2 chiều Sổ từ vựng Flashcard
    const mergedVocab = mergeVocabBanks(getVocabBank(), remoteState?.vocabBank || {});
    saveVocabBank(mergedVocab, false);
    updateVocabCountersUI();

    // 3. Hợp nhất danh mục bài báo PDF + Highlight + Note + Từ đã dịch
    const remotePapers = { ...(remoteState?.papersMeta || {}) };

    // Bổ sung cả những file .pdf người dùng có sẵn trong thư mục PaperVocab trên Drive
    for (const f of folderFiles) {
      if (f.mimeType === "application/pdf") {
        const docId = f.appProperties?.pvDocId || `drive_${f.id}`;
        if (!remotePapers[docId]) {
          remotePapers[docId] = {
            id: docId,
            driveFileId: f.id,
            filename: f.name,
            fileSize: Number(f.size || 0),
            numPages: 0,
            lastPage: 1,
            scale: 1.3,
            topicName: f.name.replace(/\.pdf$/i, "").slice(0, 40),
            topicSlug: sanitizeSlug(f.name.replace(/\.pdf$/i, "").split(/\s+/).slice(0, 4).join("_")),
            paperContext: "",
            annotations: [],
            docTranslations: {},
            updatedAt: f.modifiedTime || new Date().toISOString(),
          };
        } else if (!remotePapers[docId].driveFileId) {
          remotePapers[docId].driveFileId = f.id;
        }
      }
    }

    const localRecords = await idbGetAllRecords();
    for (const loc of localRecords) {
      let driveFileId = loc.driveFileId || remotePapers[loc.id]?.driveFileId || "";
      if (uploadLocalPdfs && !driveFileId) {
        driveFileId = (await uploadPaperPdfToDriveIfNeeded(loc.id)) || "";
      }

      const rem = remotePapers[loc.id];
      const localNewer = !rem || String(loc.updatedAt) >= String(rem.updatedAt || "");
      const chosen = localNewer ? loc : rem;

      // Gộp từ đã dịch của cả 2 bên để không bao giờ phải dịch lại
      const mergedTranslations = {
        ...(rem?.docTranslations || {}),
        ...(loc.docTranslations || {}),
      };

      const mergedMeta = {
        id: loc.id,
        driveFileId,
        filename: chosen.filename || loc.filename,
        fileSize: loc.fileSize || rem?.fileSize || 0,
        numPages: loc.numPages || rem?.numPages || 0,
        lastPage: chosen.lastPage || 1,
        scale: chosen.scale || 1.3,
        topicName: chosen.topicName || loc.topicName,
        topicSlug: chosen.topicSlug || loc.topicSlug,
        paperContext: chosen.paperContext || loc.paperContext,
        userEditedContext: Boolean(chosen.userEditedContext),
        annotations: Array.isArray(chosen.annotations) ? chosen.annotations : [],
        docTranslations: mergedTranslations,
        updatedAt: chosen.updatedAt || new Date().toISOString(),
      };

      remotePapers[loc.id] = mergedMeta;

      // Cập nhật ngược lại bản local nếu bản trên Drive mới hơn
      await idbPutRawRecord({
        ...loc,
        ...mergedMeta,
        pdfBytes: loc.pdfBytes,
      });

      if (state.docId === loc.id) {
        state.annotations = mergedMeta.annotations;
        state.docTranslations = mergedMeta.docTranslations;
        state.topicName = mergedMeta.topicName;
        state.topicSlug = mergedMeta.topicSlug;
        state.paperContext = mergedMeta.paperContext;
        syncTopicUI(true);
      }
    }

    driveState.remotePapersMeta = remotePapers;

    // 4. Ghi file trạng thái đồng bộ mới nhất lên thư mục PaperVocab trên Drive
    const syncPayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      apiKey: getApiKey(),
      vocabBank: mergedVocab,
      papersMeta: remotePapers,
    };

    const uploadedSync = await uploadMultipartToDrive({
      metadata: driveState.syncFileId
        ? { name: DRIVE_SYNC_FILENAME }
        : { name: DRIVE_SYNC_FILENAME, parents: [driveState.folderId] },
      contentBytes: JSON.stringify(syncPayload, null, 2),
      mimeType: "application/json",
      existingFileId: driveState.syncFileId,
    });
    driveState.syncFileId = uploadedSync.id;
    saveDriveSession();
    await refreshLibraryIndicators();

    if (els.driveSyncStatusText) {
      els.driveSyncStatusText.textContent = `Đã đồng bộ lúc ${new Date().toLocaleTimeString("vi-VN")} (${Object.keys(remotePapers).length} PDF).`;
    }
  } catch (err) {
    console.warn("Google Drive sync warning:", err);
  } finally {
    driveState.syncing = false;
    updateDriveHeaderButtonUI();
  }
}

function scheduleDriveSyncPush() {
  if (!isDriveReady()) return;
  clearTimeout(driveSyncDebounceTimer);
  driveSyncDebounceTimer = setTimeout(() => {
    syncWithGoogleDrive({ uploadLocalPdfs: false });
  }, 1800);
}

async function deletePaperEverywhere(docId) {
  const localRec = await idbGetPaper(docId);
  const driveFileId = localRec?.driveFileId || driveState.remotePapersMeta?.[docId]?.driveFileId;

  await idbDeletePaper(docId);

  if (driveState.remotePapersMeta?.[docId]) {
    delete driveState.remotePapersMeta[docId];
    saveDriveSession();
  }

  if (driveFileId && isDriveReady()) {
    try {
      await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trashed: true }),
      });
    } catch {
      // Ignore if file already removed on Drive
    }
    scheduleDriveSyncPush();
  }
  await refreshLibraryIndicators();
}

function startGoogleOAuthLogin() {
  const clientId = getGoogleClientId();
  if (!clientId) {
    setVisible(els.driveClientidSetup, true, "block");
    showDriveMessage("Vui lòng nhập mã Google OAuth Client ID trước.", false);
    return;
  }

  if (!window.google?.accounts?.oauth2) {
    showDriveMessage("Đang tải thư viện đăng nhập Google, vui lòng thử lại sau 2 giây (cần mở qua http/https).", false);
    return;
  }

  const tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: GOOGLE_OAUTH_SCOPES,
    hint: driveState.user?.email || "",
    callback: async (tokenResponse) => {
      if (tokenResponse.error) {
        showDriveMessage(`Đăng nhập không thành công: ${tokenResponse.error}`, false);
        return;
      }

      // Kiểm tra xem người dùng đã tích chọn quyền Google Drive (drive.file) trên cửa sổ Google chưa
      const hasDriveScope =
        window.google.accounts.oauth2.hasGrantedAnyScope(
          tokenResponse,
          "https://www.googleapis.com/auth/drive.file"
        ) || (tokenResponse.scope || "").includes("drive.file");

      if (!hasDriveScope) {
        driveState.accessToken = "";
        driveState.expiresAt = 0;
        saveDriveSession();
        renderDriveModalViews();
        showDriveMessage(
          "Bạn chưa tích chọn ô cấp quyền Google Drive trong cửa sổ vừa rồi. Vui lòng bấm Đăng nhập lại và tích dấu ✓ vào ô Google Drive nhé!",
          false
        );
        return;
      }

      driveState.accessToken = tokenResponse.access_token;
      driveState.expiresAt = Date.now() + Number(tokenResponse.expires_in || 3599) * 1000;

      try {
        const uRes = await driveApiFetch("https://www.googleapis.com/oauth2/v3/userinfo");
        const uInfo = await uRes.json();
        driveState.user = {
          name: uInfo.name || uInfo.email || "Google User",
          email: uInfo.email || "",
        };

        const existingFolderId = await findExistingPaperVocabFolder();
        if (existingFolderId) {
          // Đã có sẵn thư mục PaperVocab từ lần dùng trước -> kết nối và kéo dữ liệu về ngay!
          driveState.folderId = existingFolderId;
          saveDriveSession();
          renderDriveModalViews();
          showDriveMessage(`Đã tìm thấy thư mục "${DRIVE_FOLDER_NAME}" trên Drive! Đang đồng bộ dữ liệu...`, true);
          await syncWithGoogleDrive({ uploadLocalPdfs: true });
          showDriveMessage("Đồng bộ hoàn tất! Toàn bộ PDF, API Key và Ghi chú đã sẵn sàng ✓", true);
        } else {
          // Lần đầu tiên -> Hỏi xin phép người dùng tạo thư mục PaperVocab trên Google Drive!
          driveState.folderId = "";
          saveDriveSession();
          setVisible(els.driveModalMsg, false);
          renderDriveModalViews();
        }
      } catch (err) {
        showDriveMessage(err.message || "Lỗi khi kiểm tra Google Drive.", false);
      }
    },
  });

  tokenClient.requestAccessToken({ prompt: driveState.user ? "" : "consent" });
}

// Sự kiện Modal Google Drive
els.openDriveBtn.addEventListener("click", openDriveModal);
els.closeDriveModalBtn.addEventListener("click", () => setVisible(els.driveModal, false));

els.toggleClientidEditBtn.addEventListener("click", () => {
  const hidden = els.driveClientidSetup.classList.contains("is-hidden");
  setVisible(els.driveClientidSetup, hidden, "block");
});

els.saveClientidBtn.addEventListener("click", () => {
  const val = els.googleClientidInput.value.trim();
  if (!val || !val.includes(".apps.googleusercontent.com")) {
    showDriveMessage("Mã Client ID phải có đuôi .apps.googleusercontent.com", false);
    return;
  }
  localStorage.setItem(STORAGE_KEYS.GOOGLE_CLIENT_ID, val);
  setVisible(els.driveModalMsg, false);
  renderDriveModalViews();
  showDriveMessage("Đã lưu Google Client ID! Giờ bạn có thể bấm Đăng nhập bằng Google.", true);
});

els.googleLoginBtn.addEventListener("click", startGoogleOAuthLogin);

els.declineFolderBtn.addEventListener("click", () => {
  setVisible(els.driveModal, false);
});

els.confirmCreateFolderBtn.addEventListener("click", async () => {
  els.confirmCreateFolderBtn.disabled = true;
  els.confirmCreateFolderBtn.textContent = "Đang tạo thư mục...";
  try {
    const newFolderId = await createPaperVocabFolderOnDrive();
    driveState.folderId = newFolderId;
    saveDriveSession();
    renderDriveModalViews();
    showDriveMessage(`Đã tạo thư mục "${DRIVE_FOLDER_NAME}" trên Google Drive! Đang tải dữ liệu lên...`, true);
    await syncWithGoogleDrive({ uploadLocalPdfs: true });
    showDriveMessage(`Hoàn tất! Mọi file PDF đã được lưu vào thư mục "${DRIVE_FOLDER_NAME}" trên Drive ✓`, true);
  } catch (err) {
    const rawMsg = err.message || "";
    if (/insufficient authentication scopes/i.test(rawMsg)) {
      driveState.accessToken = "";
      driveState.expiresAt = 0;
      driveState.folderId = "";
      saveDriveSession();
      renderDriveModalViews();
      showDriveMessage(
        "Tài khoản chưa được cấp quyền Google Drive. Vui lòng bấm Đăng nhập lại và nhớ tích dấu ✓ vào ô quyền Google Drive nhé!",
        false
      );
    } else {
      showDriveMessage(rawMsg || "Không thể tạo thư mục PaperVocab.", false);
    }
  } finally {
    els.confirmCreateFolderBtn.disabled = false;
    els.confirmCreateFolderBtn.textContent = "Đồng ý tạo thư mục PaperVocab";
  }
});

els.manualSyncDriveBtn.addEventListener("click", async () => {
  if (!isDriveTokenValid()) {
    startGoogleOAuthLogin();
    return;
  }
  els.manualSyncDriveBtn.disabled = true;
  els.manualSyncDriveBtn.textContent = "Đang đồng bộ...";
  try {
    await syncWithGoogleDrive({ uploadLocalPdfs: true });
    showDriveMessage("Đã đồng bộ dữ liệu 2 chiều với Google Drive thành công ✓", true);
  } catch (err) {
    showDriveMessage(err.message || "Lỗi đồng bộ.", false);
  } finally {
    els.manualSyncDriveBtn.disabled = false;
    els.manualSyncDriveBtn.textContent = "Đồng bộ ngay bây giờ";
  }
});

els.googleLogoutBtn.addEventListener("click", () => {
  if (driveState.accessToken && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(driveState.accessToken, () => {});
    } catch {}
  }
  driveState.accessToken = "";
  driveState.expiresAt = 0;
  driveState.user = null;
  driveState.folderId = "";
  driveState.syncFileId = "";
  driveState.remotePapersMeta = {};
  localStorage.removeItem(STORAGE_KEYS.GDRIVE_SESSION);
  updateDriveHeaderButtonUI();
  renderDriveModalViews();
  refreshLibraryIndicators();
});

// Sự kiện bôi đen chữ trên khung PDF
document.addEventListener("mouseup", (e) => {
  if (els.popover.contains(e.target)) return;
  if (e.target.closest(".pdf-note-pin")) return;
  if (e.target.closest("header")) return;
  if (
    !els.apikeyModal.classList.contains("is-hidden") ||
    !els.vocabModal.classList.contains("is-hidden") ||
    !els.libraryModal.classList.contains("is-hidden") ||
    !els.driveModal.classList.contains("is-hidden") ||
    !els.helpModal.classList.contains("is-hidden")
  ) {
    return;
  }
  setTimeout(() => {
    handleTextSelection();
  }, 25);
});

els.saveVocabBtn.addEventListener("click", saveCurrentVocab);

document.addEventListener("mousedown", (e) => {
  popoverJustClosedByOutsideMousedown = false;
  const popHidden = els.popover.classList.contains("is-hidden") || els.popover.style.display === "none";
  if (!popHidden && !els.popover.contains(e.target) && !e.target.closest(".pdf-note-pin")) {
    popoverJustClosedByOutsideMousedown = true;
    hidePopover();
    setTimeout(() => {
      popoverJustClosedByOutsideMousedown = false;
    }, 150);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    hidePopover();
    hideHoverNoteCard();
    setVisible(els.apikeyModal, false);
    setVisible(els.vocabModal, false);
    setVisible(els.libraryModal, false);
    setVisible(els.driveModal, false);
    setVisible(els.helpModal, false);
  }
});

els.closeAlertBtn.addEventListener("click", hideAlert);

/* =========================================================
   KHỞI ĐỘNG BAN ĐẦU
   ========================================================= */
loadSavedDriveSession();
updateDriveHeaderButtonUI();
updateApiKeyButtonUI();
updateVocabCountersUI();
updateExportPdfButtonUI();
refreshLibraryIndicators();

if (isDriveReady()) {
  syncWithGoogleDrive({ uploadLocalPdfs: false });
} else if (!getApiKey() && !driveState.user) {
  openApiKeyModal();
}
