// KKP Private Novel Reader PWA (v1.0 Empty Shell + IndexedDB + Incremental Merge + Mobile UX)
(function () {
  'use strict';

  const APP_VERSION = 'v1.7.5';

  const DEFAULT_UI = {
    theme: 'light',
    fontFamily: 'sans',
    fontSize: 18,
    lineHeight: 1.95,
    padX: 18,
    padY: 24,
    readingMode: 'zh-only',
    readingLayout: 'paged',
    sortDesc: false,
    activeNovelId: null,
    _v160ZhDefaultApplied: true
  };

  let novels = [];
  let chaptersMeta = [];
  let activeNovel = null;
  let activeChapter = null;
  let activeProgress = null;

  let uiSettings = { ...DEFAULT_UI };
  let cloudSyncSettings = { gasUrl: '', token: '' };
  let cloudSyncRunning = false;
  let trackerSyncRunning = false;
  let trackerFilter = 'all';

  let libraryOverview = [];
  let localManifestCache = [];
  let cloudCatalog = { scannedAt: 0, files: [] };
  let hiddenBooks = [];
  let activeBookActionTarget = null;
  let officialCoversList = [];
  let officialCoversById = new Map();
  let downloadingBookKeys = new Set();
  let downloadingProgress = new Map();
  let libraryFilter = 'all';
  let librarySort = 'recent';
  let currentTab = 'library';

  let currentDrawerTab = 'chapters';
  let immersiveMode = false;
  let scrollSaveTimer = null;
  let resizeTimer = null;
  let pageState = {
    currentPage: 0,
    totalPages: 1,
    colWidth: 0,
    colHeight: 0,
    colGap: 24,
    stride: 0
  };

  const el = {
    sidebar: document.getElementById('sidebar'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    btnSidebarGoLibrary: document.getElementById('btn-sidebar-go-library'),
    sidebarCurrentBookTitle: document.getElementById('sidebar-current-book-title'),
    sidebarCurrentBookBadge: document.getElementById('sidebar-current-book-badge'),
    librarySearch: document.getElementById('library-search'),
    librarySort: document.getElementById('library-sort'),
    libraryFilters: document.getElementById('library-filters'),
    libraryContinueWrap: document.getElementById('library-continue-wrap'),
    libraryGrid: document.getElementById('library-grid'),
    btnLibraryMerge: document.getElementById('btn-library-merge'),
    btnLibraryImport: document.getElementById('btn-library-import'),
    btnReaderBackLibrary: document.getElementById('btn-reader-back-library'),
    btnTopbarSettings: document.getElementById('btn-topbar-settings'),
    btnSidebarOffloadNovel: document.getElementById('btn-sidebar-offload-novel'),
    btnSidebarDeleteNovel: document.getElementById('btn-sidebar-delete-novel'),
    typoWebtoonNote: document.getElementById('typo-webtoon-note'),
    chapterList: document.getElementById('chapter-list'),
    bookmarkList: document.getElementById('bookmark-list'),
    chapterCount: document.getElementById('chapter-count'),
    bookmarkCount: document.getElementById('bookmark-count'),
    chapterSearch: document.getElementById('chapter-search'),
    btnSortChapters: document.getElementById('btn-sort-chapters'),
    topbar: document.getElementById('topbar'),
    activeNovelTitle: document.getElementById('active-novel-title'),
    activeChapterSubtitle: document.getElementById('active-chapter-subtitle'),
    tabLibrary: document.getElementById('tab-library'),
    tabTracker: document.getElementById('tab-tracker'),
    ptrIndicator: document.getElementById('ptr-indicator'),
    ptrLabel: document.getElementById('ptr-label'),
    tabReader: document.getElementById('tab-reader'),
    readerViewport: document.getElementById('reader-viewport'),
    readerPagerTrack: document.getElementById('reader-pager-track'),
    readerContent: document.getElementById('reader-content'),
    readerPageScrubber: document.getElementById('reader-page-scrubber'),
    readerPageRange: document.getElementById('reader-page-range'),
    readerScrubberLabel: document.getElementById('reader-scrubber-label'),
    readerScrubberPct: document.getElementById('reader-scrubber-pct'),
    readerPageStatus: document.getElementById('reader-page-status'),
    readerFooterNav: document.getElementById('reader-footer-nav'),
    btnLayoutPaged: document.getElementById('btn-layout-paged'),
    btnLayoutScroll: document.getElementById('btn-layout-scroll'),
    btnFontSans: document.getElementById('btn-font-sans'),
    btnFontSerif: document.getElementById('btn-font-serif'),
    btnThemeAuto: document.getElementById('btn-theme-auto'),
    btnThemeLight: document.getElementById('btn-theme-light'),
    btnThemeSepia: document.getElementById('btn-theme-sepia'),
    btnThemeDark: document.getElementById('btn-theme-dark'),
    notePopoverBackdrop: document.getElementById('note-popover-backdrop'),
    notePopoverTitle: document.getElementById('note-popover-title'),
    notePopoverText: document.getElementById('note-popover-text'),
    btnCloseNotePopover: document.getElementById('btn-close-note-popover'),
    readerProgress: document.getElementById('reader-progress'),
    btnPrevChapter: document.getElementById('btn-prev-chapter'),
    btnNextChapter: document.getElementById('btn-next-chapter'),
    mobBottomBar: document.getElementById('mobile-bottom-bar'),
    mobPrevChapter: document.getElementById('mob-prev-chapter'),
    mobNextChapter: document.getElementById('mob-next-chapter'),
    readingMode: document.getElementById('reading-mode'),
    fontSizeLabel: document.getElementById('font-size-label'),
    btnThemeToggle: document.getElementById('btn-theme-toggle'),
    typoBackdrop: document.getElementById('typo-sheet-backdrop'),
    sheetFontVal: document.getElementById('sheet-font-val'),
    sheetFontRange: document.getElementById('sheet-font-range'),
    sheetLhVal: document.getElementById('sheet-lh-val'),
    sheetLhRange: document.getElementById('sheet-lh-range'),
    sheetPadVal: document.getElementById('sheet-pad-val'),
    sheetPadRange: document.getElementById('sheet-pad-range'),
    sheetPadYVal: document.getElementById('sheet-pad-y-val'),
    sheetPadYRange: document.getElementById('sheet-pad-y-range'),
    sheetReadingMode: document.getElementById('sheet-reading-mode'),
    settingsModal: document.getElementById('settings-modal'),
    storageStatusPill: document.getElementById('storage-status-pill'),
    storageUsageText: document.getElementById('storage-usage-text'),
    btnCloudSync: document.getElementById('btn-cloud-sync'),
    cloudSyncBanner: document.getElementById('cloud-sync-banner'),
    cloudSyncBannerText: document.getElementById('cloud-sync-banner-text'),
    cloudSyncStatusPill: document.getElementById('cloud-sync-status-pill'),
    cloudSyncMetaText: document.getElementById('cloud-sync-meta-text'),
    cloudSyncEditor: document.getElementById('cloud-sync-editor'),
    btnToggleCloudEdit: document.getElementById('btn-toggle-cloud-edit'),
    settingGasUrl: document.getElementById('setting-gas-url'),
    settingGasToken: document.getElementById('setting-gas-token'),
    btnForceCloudSync: document.getElementById('btn-force-cloud-sync'),
    hiddenBooksSection: document.getElementById('hidden-books-section'),
    hiddenBooksCount: document.getElementById('hidden-books-count'),
    btnToggleHiddenBooks: document.getElementById('btn-toggle-hidden-books'),
    hiddenBooksPanel: document.getElementById('hidden-books-panel'),
    hiddenBooksList: document.getElementById('hidden-books-list'),
    hiddenBooksFooter: document.getElementById('hidden-books-footer'),
    btnRestoreAllHidden: document.getElementById('btn-restore-all-hidden'),
    bookActionBackdrop: document.getElementById('book-action-sheet-backdrop'),
    bookActionTitle: document.getElementById('book-action-title'),
    bookActionSubtitle: document.getElementById('book-action-subtitle'),
    btnCloseBookAction: document.getElementById('btn-close-book-action'),
    btnBookActionOffload: document.getElementById('btn-book-action-offload'),
    bookActionOffloadDesc: document.getElementById('book-action-offload-desc'),
    btnBookActionRemove: document.getElementById('btn-book-action-remove'),
    bookActionRemoveDesc: document.getElementById('book-action-remove-desc'),
    btnBookActionCancel: document.getElementById('btn-book-action-cancel'),
    clearConfirmModal: document.getElementById('clear-confirm-modal'),
    clearConfirmInput: document.getElementById('clear-confirm-input'),
    btnConfirmClear: document.getElementById('btn-confirm-clear'),
    importSummaryModal: document.getElementById('import-summary-modal'),
    importSummaryBody: document.getElementById('import-summary-body'),
    btnSidebarMergeNovel: document.getElementById('btn-sidebar-merge-novel'),
    mergeNovelModal: document.getElementById('merge-novel-modal'),
    mergeSourceTitle: document.getElementById('merge-source-title'),
    mergeTargetSelect: document.getElementById('merge-target-select'),
    btnConfirmMerge: document.getElementById('btn-confirm-merge'),
    inputImportLibrary: document.getElementById('input-import-library'),
    btnSyncTracker: document.getElementById('btn-sync-tracker'),
    trackerMetaText: document.getElementById('tracker-meta-text'),
    trackerFilters: document.getElementById('tracker-filters'),
    trackerNovelList: document.getElementById('tracker-novel-list'),
    imageLightbox: document.getElementById('image-lightbox'),
    lightboxImg: document.getElementById('lightbox-img'),
    lightboxCaptionWrap: document.getElementById('lightbox-caption-wrap'),
    lightboxCaptionZh: document.getElementById('lightbox-caption-zh'),
    lightboxCaptionActions: document.getElementById('lightbox-caption-actions'),
    lightboxCaptionKo: document.getElementById('lightbox-caption-ko'),
    btnLightboxToggleKo: document.getElementById('btn-lightbox-toggle-ko'),
    btnCloseLightbox: document.getElementById('btn-close-lightbox'),
    toast: document.getElementById('toast')
  };

  const ICONS = {
    book: '<path d="M2 5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M22 5a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v15a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2z"/>',
    library: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    sort: '<path d="M7 4v16"/><path d="m4 7 3-3 3 3"/><path d="M17 20V4"/><path d="m14 17 3 3 3-3"/>',
    import: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    translate: '<path d="M5 8l6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    cloudSync: '<path d="M17.5 19H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.26 9a3.5 3.5 0 0 1 .24 10z"/><path d="M12 12v5"/><path d="m9.5 14.5 2.5 2.5 2.5-2.5"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    externalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/>'
  };

  function iconSvg(name, extraClass = '') {
    const cls = extraClass ? `ui-ico ${extraClass}` : 'ui-ico';
    return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 768px)').matches;
  }

  function showToast(msg, duration = 2800) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.toast.classList.add('hidden'), duration);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stripHtmlTags(str) {
    return String(str || '')
      .replace(/<[^>]+>/g, '')
      .normalize('NFC')
      .trim();
  }

  const PURE_OPENING_EP_RE = /^(?:(?:第\s*\d+\s*[卷部季冊篇]|\d+\s*(?:권|부))\s*[-·・:：\s]*)?(?:第\s*\d+\s*[話화회章回篇]|\d+\s*[話화회章回篇]|(?:ep|episode|ch|chapter)\.?\s*\d+)$/i;
  const TITLE_OPENING_EP_RE = /^(.*?)[\s\-·・:：]+(?:(?:第\s*\d+\s*[卷部季冊篇]|\d+\s*권)\s*[\s\-·・:：]*)?(?:第\s*\d+\s*[話화회章回篇]|\d+\s*[話화회章回篇]|(?:ep|episode|ch|chapter)\.?\s*\d+)$/i;

  function matchesNovelTitlePrefix(prefix, novel) {
    const pNorm = ReaderDB.normalizeTitle(prefix).replace(/\s+/g, '');
    if (pNorm.length < 2) return false;
    const candidates = [];
    if (novel?.title) candidates.push(novel.title);
    if (Array.isArray(novel?.aliases)) candidates.push(...novel.aliases);
    for (const name of candidates) {
      const nNorm = ReaderDB.normalizeTitle(name).replace(/\s+/g, '');
      if (nNorm.length < 2) continue;
      if (pNorm === nNorm) return true;
      const shorter = pNorm.length <= nNorm.length ? pNorm : nNorm;
      const longer = pNorm.length <= nNorm.length ? nNorm : pNorm;
      if (shorter.length >= 2 && longer.includes(shorter)) return true;
      if (typeof ReaderSync?.isOrderedSubsequence === 'function' && ReaderSync.isOrderedSubsequence(shorter, longer)) {
        return true;
      }
    }
    return false;
  }

  function isRedundantOpeningTitleBlock(block, novel, chapter) {
    if (!block || typeof block !== 'object') return false;
    const bType = block.type || 'paragraph';
    if (bType !== 'paragraph') return false;

    const zhRaw = stripHtmlTags(block.zh || '');
    const koRaw = stripHtmlTags(block.ko || '');
    if (!zhRaw && !koRaw) return false;
    if (zhRaw.includes('\n') || koRaw.includes('\n')) return false;

    const hasTitleStyle = block.align === 'center' || Boolean(block.bold);
    const chTitleNorm = ReaderDB.normalizeTitle(chapter?.title || '').replace(/\s+/g, '');
    const zhNorm = ReaderDB.normalizeTitle(zhRaw).replace(/\s+/g, '');
    const koNorm = ReaderDB.normalizeTitle(koRaw).replace(/\s+/g, '');
    const exactChapterTitle = Boolean(chTitleNorm && (zhNorm === chTitleNorm || koNorm === chTitleNorm));

    if (!hasTitleStyle && !exactChapterTitle) return false;

    if ((zhRaw && PURE_OPENING_EP_RE.test(zhRaw)) || (koRaw && PURE_OPENING_EP_RE.test(koRaw))) {
      return true;
    }

    if (zhRaw) {
      const mZh = TITLE_OPENING_EP_RE.exec(zhRaw);
      if (mZh && matchesNovelTitlePrefix(mZh[1], novel)) return true;
    }
    if (koRaw) {
      const mKo = TITLE_OPENING_EP_RE.exec(koRaw);
      if (mKo && matchesNovelTitlePrefix(mKo[1], novel)) return true;
    }

    return false;
  }

  function isSafeImageSrc(src) {
    const s = String(src || '').trim();
    return /^data:image\/[a-z0-9.+-]+;base64,/i.test(s) || /^https?:\/\//i.test(s) || /^\.\//.test(s);
  }

  function openImageLightbox(block) {
    if (!el.imageLightbox || !el.lightboxImg || !block || !isSafeImageSrc(block.src)) return;
    el.lightboxImg.src = block.src;
    el.lightboxImg.alt = block.alt || block.caption || '章節插圖';
    const zhText = (block.caption || block.zh || '').trim();
    const koText = (block.ko || '').trim();
    if (zhText || koText) {
      el.lightboxCaptionWrap.classList.remove('hidden');
      el.lightboxCaptionZh.innerHTML = zhText ? renderRichText(zhText) : '';
      el.lightboxCaptionZh.classList.toggle('hidden', !zhText);
      if (koText) {
        el.lightboxCaptionActions.classList.remove('hidden');
        el.lightboxCaptionKo.innerHTML = renderRichText(koText);
        el.lightboxCaptionKo.classList.add('hidden');
        el.btnLightboxToggleKo.textContent = '顯示圖片韓文原文';
      } else {
        el.lightboxCaptionActions.classList.add('hidden');
        el.lightboxCaptionKo.classList.add('hidden');
      }
    } else {
      el.lightboxCaptionWrap.classList.add('hidden');
    }
    el.imageLightbox.classList.remove('hidden');
  }

  function closeImageLightbox() {
    if (!el.imageLightbox) return;
    el.imageLightbox.classList.add('hidden');
    if (el.lightboxImg) el.lightboxImg.src = '';
  }

  function openNotePopover(term, text) {
    if (!el.notePopoverBackdrop || !el.notePopoverText) return;
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const cleanTerm = String(term || '').trim();
    if (el.notePopoverTitle) {
      el.notePopoverTitle.textContent = cleanTerm ? `翻譯註解 · ${cleanTerm}` : '翻譯註解';
    }
    el.notePopoverText.textContent = cleanText;
    el.notePopoverBackdrop.classList.remove('hidden');
  }

  function closeNotePopover() {
    el.notePopoverBackdrop?.classList.add('hidden');
  }

  // Safely render whitelisted inline formatting tags (<alert>, <red>, <i>, <b>, <s>, <note>) & newlines
  function renderRichText(str) {
    let safe = escapeHtml(str || '');
    const notePlaceholders = [];
    const stashNote = (termHtml, noteText) => {
      const cleanTermAttr = String(termHtml || '')
        .replace(/&lt;\/?(?:alert|red|i|b|s)&gt;/gi, '')
        .replace(/\r?\n/g, ' ')
        .trim();
      const cleanNoteAttr = String(noteText || '').replace(/\r?\n/g, '&#10;');
      const idx = notePlaceholders.length;
      notePlaceholders.push(
        `<button class="rt-note-btn" type="button" data-note-term="${cleanTermAttr}" data-note-text="${cleanNoteAttr}" aria-label="查看翻譯註解">註</button>`
      );
      return `${termHtml}\uE000RT_NOTE_${idx}\uE001`;
    };
    safe = safe
      .replace(/&lt;note\s+text=&quot;([\s\S]*?)&quot;&gt;([\s\S]*?)&lt;\/note&gt;/gi, (_, noteText, term) =>
        stashNote(term, noteText)
      )
      .replace(/&lt;note&gt;([\s\S]*?)&lt;\/note&gt;/gi, (_, noteText) => stashNote('', noteText))
      .replace(/&lt;alert&gt;([\s\S]*?)&lt;\/alert&gt;/gi, '<span class="rt-alert">$1</span>')
      .replace(/&lt;red&gt;([\s\S]*?)&lt;\/red&gt;/gi, '<span class="rt-red">$1</span>')
      .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, '<em>$1</em>')
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<strong>$1</strong>')
      .replace(/&lt;s&gt;([\s\S]*?)&lt;\/s&gt;/gi, '<s>$1</s>')
      .replace(/\n/g, '<br>');
    if (notePlaceholders.length) {
      safe = safe.replace(/\uE000RT_NOTE_(\d+)\uE001/g, (_, i) => notePlaceholders[Number(i)] || '');
    }
    return safe;
  }

  function splitParagraphs(text) {
    return String(text || '')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function resolveEffectiveTheme(themePref) {
    const pref = themePref || 'light';
    if (pref === 'auto') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    if (pref === 'sepia' || pref === 'dark' || pref === 'light') return pref;
    return 'light';
  }

  function applySettingsToUI() {
    const themePref = uiSettings.theme || 'light';
    const effectiveTheme = resolveEffectiveTheme(themePref);
    document.body.dataset.theme = effectiveTheme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        effectiveTheme === 'dark' ? '#131314' : effectiveTheme === 'sepia' ? '#EFE5CE' : '#F8FAFD'
      );
    }
    el.btnThemeAuto?.classList.toggle('active', themePref === 'auto');
    el.btnThemeLight?.classList.toggle('active', themePref === 'light');
    el.btnThemeSepia?.classList.toggle('active', themePref === 'sepia');
    el.btnThemeDark?.classList.toggle('active', themePref === 'dark');

    el.btnThemeToggle.innerHTML = effectiveTheme === 'dark' ? iconSvg('sun') : iconSvg('moon');
    const rootStyle = document.documentElement.style;
    const fontKey = uiSettings.fontFamily === 'serif' ? 'serif' : 'sans';
    rootStyle.setProperty('--reader-font-family', fontKey === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)');
    rootStyle.setProperty('--reader-font-size', `${uiSettings.fontSize}px`);
    rootStyle.setProperty('--reader-line-height', String(uiSettings.lineHeight));
    const desktopPad = isMobileViewport() ? uiSettings.padX : Math.max(28, uiSettings.padX + 24);
    const padY = Number.isFinite(Number(uiSettings.padY)) ? Number(uiSettings.padY) : DEFAULT_UI.padY;
    rootStyle.setProperty('--reader-pad-x', `${desktopPad}px`);
    rootStyle.setProperty('--reader-pad-y', `${padY}px`);

    if (el.btnFontSans) el.btnFontSans.classList.toggle('active', fontKey === 'sans');
    if (el.btnFontSerif) el.btnFontSerif.classList.toggle('active', fontKey === 'serif');

    el.fontSizeLabel.textContent = `${uiSettings.fontSize}px`;
    el.readingMode.value = uiSettings.readingMode;
    el.sheetFontVal.textContent = `${uiSettings.fontSize}px`;
    el.sheetFontRange.value = String(uiSettings.fontSize);
    el.sheetLhVal.textContent = Number(uiSettings.lineHeight).toFixed(2);
    el.sheetLhRange.value = String(uiSettings.lineHeight);
    el.sheetPadVal.textContent = `${uiSettings.padX}px`;
    el.sheetPadRange.value = String(uiSettings.padX);
    if (el.sheetPadYVal) el.sheetPadYVal.textContent = `${padY}px`;
    if (el.sheetPadYRange) el.sheetPadYRange.value = String(padY);
    el.sheetReadingMode.value = uiSettings.readingMode;
    el.btnSortChapters.innerHTML = `${iconSvg('sort', 'ui-ico-sm')}<span>${uiSettings.sortDesc ? '倒序' : '正序'}</span>`;
    applyPagedModeClass();

    if (el.cloudSyncStatusPill) {
      const ready = Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token);
      el.cloudSyncStatusPill.textContent = ready ? '已連線' : '未設定';
      el.cloudSyncStatusPill.classList.toggle('ready', ready);
    }

    const webtoon = isWebtoonContext();
    el.typoWebtoonNote?.classList.toggle('hidden', !webtoon);
    document.querySelectorAll('.typo-novel-only').forEach((node) => {
      node.classList.toggle('hidden', webtoon);
    });
  }

  async function persistUiSettings() {
    await ReaderDB.setSetting('ui', uiSettings);
    applySettingsToUI();
  }

  function openDrawer() {
    if (isMobileViewport()) {
      el.sidebar.classList.add('open');
      el.drawerBackdrop.classList.remove('hidden');
    } else {
      el.sidebar.classList.remove('collapsed');
    }
    const activeEl = el.chapterList.querySelector('.list-item.active');
    if (activeEl) {
      setTimeout(() => activeEl.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
    }
  }

  function closeDrawer() {
    if (isMobileViewport()) {
      el.sidebar.classList.remove('open');
      el.drawerBackdrop.classList.add('hidden');
    } else {
      el.sidebar.classList.add('collapsed');
    }
  }

  function toggleDrawer() {
    if (isMobileViewport()) {
      if (el.sidebar.classList.contains('open')) closeDrawer();
      else openDrawer();
    } else {
      el.sidebar.classList.toggle('collapsed');
    }
  }

  function isWebtoonContext() {
    return Boolean(
      activeNovel?.mediaType === 'webtoon' ||
        activeChapter?.mediaType === 'webtoon' ||
        ReaderDB.isWebtoonParagraphList(activeChapter?.paragraphs)
    );
  }

  function isPagedMode() {
    return !isWebtoonContext() && uiSettings.readingLayout !== 'scroll' && Boolean(activeNovel && activeChapter);
  }

  function applyPagedModeClass() {
    const webtoon = isWebtoonContext() && Boolean(activeNovel && activeChapter);
    const paged = isPagedMode();
    el.tabReader.classList.toggle('webtoon-mode', webtoon);
    el.tabReader.classList.toggle('paged-mode', paged);
    el.readerPageStatus.classList.toggle('hidden', !paged);
    el.readerPageScrubber?.classList.toggle('hidden', !paged || pageState.totalPages <= 1);
    if (el.btnLayoutPaged) el.btnLayoutPaged.classList.toggle('active', uiSettings.readingLayout !== 'scroll');
    if (el.btnLayoutScroll) el.btnLayoutScroll.classList.toggle('active', uiSettings.readingLayout === 'scroll');

    if (!paged) {
      el.readerContent.style.width = '';
      el.readerContent.style.height = '';
      el.readerContent.style.columnWidth = '';
      el.readerContent.style.columnGap = '';
      el.readerContent.style.transform = '';
      el.readerContent.classList.remove('dragging', 'no-anim');
    }
  }

  function updatePageStatusText() {
    if (!isPagedMode()) return;
    const chIdx = chaptersMeta.findIndex((c) => c.key === activeChapter?.key);
    const chPart = chIdx >= 0 ? `第 ${chIdx + 1} / ${chaptersMeta.length} 話` : '';
    const cur = pageState.currentPage + 1;
    const tot = Math.max(1, pageState.totalPages);
    const pgPart = `第 ${cur} / ${tot} 頁`;
    el.readerPageStatus.textContent = chPart ? `${chPart} · ${pgPart}` : pgPart;

    if (el.readerPageScrubber && el.readerPageRange) {
      el.readerPageScrubber.classList.toggle('hidden', tot <= 1);
      el.readerPageRange.min = '1';
      el.readerPageRange.max = String(tot);
      el.readerPageRange.value = String(cur);
      if (el.readerScrubberLabel) {
        el.readerScrubberLabel.textContent = chIdx >= 0 ? `${chIdx + 1}/${chaptersMeta.length}話 · ${cur}/${tot}頁` : `${cur}/${tot}頁`;
      }
      if (el.readerScrubberPct) {
        const pct = tot > 1 ? Math.round(((cur - 1) / (tot - 1)) * 100) : 100;
        el.readerScrubberPct.textContent = `${pct}%`;
      }
    }
  }

  function goToPage(pageIdx, { animate = true, save = true } = {}) {
    if (!isPagedMode()) return;
    const maxPage = Math.max(0, pageState.totalPages - 1);
    const clamped = Math.max(0, Math.min(maxPage, Number(pageIdx) || 0));
    pageState.currentPage = clamped;
    el.readerContent.classList.remove('dragging');
    el.readerContent.classList.toggle('no-anim', !animate);
    el.readerContent.style.transform = `translate3d(${-clamped * pageState.stride}px, 0, 0)`;
    updatePageStatusText();
    if (save) {
      scheduleSaveScroll();
    }
  }

  function recalcPagination({ targetPage = null, preserveRatio = false, animate = false } = {}) {
    applyPagedModeClass();
    if (!isPagedMode()) return;
    if (!el.tabReader.classList.contains('active')) return;

    const prevRatio = pageState.totalPages > 1 ? pageState.currentPage / (pageState.totalPages - 1) : 0;
    const track = el.readerPagerTrack;
    const W = Math.max(200, Math.floor(track.clientWidth));
    const H = Math.max(200, Math.floor(track.clientHeight));
    const G = Math.max(16, Math.round(uiSettings.padX * 2));
    const stride = W + G;

    el.readerContent.classList.add('no-anim');
    el.readerContent.style.width = `${W}px`;
    el.readerContent.style.height = `${H}px`;
    el.readerContent.style.columnWidth = `${W}px`;
    el.readerContent.style.columnGap = `${G}px`;

    // Measure populated columns accurately (including trailing chapter-notes card) without phantom column
    const contentRect = el.readerContent.getBoundingClientRect();
    const byScroll = Math.max(1, Math.round((el.readerContent.scrollWidth + G) / stride));
    const notesCard = el.readerContent.querySelector('.chapter-notes-card');
    let lastBlock = notesCard;
    if (!lastBlock) {
      const visibleBlocks = el.readerContent.querySelectorAll('.para-block:not(.block-blank)');
      lastBlock = visibleBlocks.length ? visibleBlocks[visibleBlocks.length - 1] : null;
    }
    let totalPages = byScroll;
    if (lastBlock) {
      const lastRight = lastBlock.getBoundingClientRect().right - contentRect.left;
      const byLast = lastRight > 0 ? Math.max(1, Math.ceil((lastRight - 2) / stride)) : 1;
      totalPages = Math.max(1, Math.min(byScroll, byLast));
    }

    pageState = {
      currentPage: 0,
      totalPages,
      colWidth: W,
      colHeight: H,
      colGap: G,
      stride
    };

    let nextPage = 0;
    if (targetPage === 'first') {
      nextPage = 0;
    } else if (targetPage === 'last') {
      nextPage = totalPages - 1;
    } else if (typeof targetPage === 'number' && Number.isFinite(targetPage)) {
      nextPage = targetPage;
    } else if (preserveRatio) {
      nextPage = Math.round(prevRatio * Math.max(0, totalPages - 1));
    } else {
      const saved = activeProgress?.scrollMap?.[activeChapter.key];
      if (saved && typeof saved.pageIndex === 'number' && saved.totalPages === totalPages) {
        nextPage = saved.pageIndex;
      } else if (saved && saved.percent > 0.01) {
        nextPage = Math.round(saved.percent * Math.max(0, totalPages - 1));
      }
    }

    goToPage(nextPage, { animate, save: false });
  }

  async function nextPage() {
    if (!isPagedMode()) return;
    if (pageState.currentPage < pageState.totalPages - 1) {
      goToPage(pageState.currentPage + 1, { animate: true, save: true });
      return;
    }
    const idx = chaptersMeta.findIndex((c) => c.key === activeChapter.key);
    if (idx >= 0 && idx < chaptersMeta.length - 1) {
      await openChapterByKey(chaptersMeta[idx + 1].key, { targetPage: 'first' });
    } else {
      showToast('已經是最後一話最後一頁');
    }
  }

  async function prevPage() {
    if (!isPagedMode()) return;
    if (pageState.currentPage > 0) {
      goToPage(pageState.currentPage - 1, { animate: true, save: true });
      return;
    }
    const idx = chaptersMeta.findIndex((c) => c.key === activeChapter.key);
    if (idx > 0) {
      await openChapterByKey(chaptersMeta[idx - 1].key, { targetPage: 'last' });
    } else {
      showToast('已經是第一話第一頁');
    }
  }

  function setImmersive(flag) {
    if (!isMobileViewport()) return;
    immersiveMode = flag;
    document.body.classList.toggle('immersive-active', immersiveMode);
    el.topbar.classList.toggle('immersive-hidden', immersiveMode);
    el.mobBottomBar.classList.toggle('immersive-hidden', immersiveMode);
  }

  let pendingBackTarget = null;
  let backFallbackTimer = null;

  function syncHistoryState(mode, tabName) {
    try {
      const state = {
        kkpApp: true,
        tab: tabName,
        novelId: tabName === 'reader' ? (activeNovel?.id || null) : null
      };
      const hash = `#${tabName}`;
      if (mode === 'push') {
        window.history.pushState(state, '', hash);
      } else {
        window.history.replaceState(state, '', hash);
      }
    } catch {
      // Ignore history API errors in restricted contexts
    }
  }

  function exitReaderTo(targetTab = 'library') {
    saveCurrentScrollNow().catch(() => {});
    if (isMobileViewport()) closeDrawer();
    closeImageLightbox();
    el.typoBackdrop?.classList.add('hidden');
    if (currentTab === 'reader' && window.history.state?.kkpApp && window.history.state?.tab === 'reader') {
      pendingBackTarget = targetTab;
      clearTimeout(backFallbackTimer);
      backFallbackTimer = setTimeout(() => {
        if (!pendingBackTarget) return;
        const fallback = pendingBackTarget;
        pendingBackTarget = null;
        switchTab(fallback, { historyAction: 'replace' });
      }, 140);
      window.history.back();
      return;
    }
    switchTab(targetTab, { historyAction: 'replace' });
  }

  function isAnyOverlayOpen() {
    return Boolean(
      (el.sidebar && el.sidebar.classList.contains('open')) ||
        (el.settingsModal && !el.settingsModal.classList.contains('hidden')) ||
        (el.clearConfirmModal && !el.clearConfirmModal.classList.contains('hidden')) ||
        (el.importSummaryModal && !el.importSummaryModal.classList.contains('hidden')) ||
        (el.mergeNovelModal && !el.mergeNovelModal.classList.contains('hidden')) ||
        (el.imageLightbox && !el.imageLightbox.classList.contains('hidden')) ||
        (el.notePopoverBackdrop && !el.notePopoverBackdrop.classList.contains('hidden')) ||
        (el.bookActionBackdrop && !el.bookActionBackdrop.classList.contains('hidden')) ||
        (el.typoBackdrop && !el.typoBackdrop.classList.contains('hidden'))
    );
  }

  function clearTabSlideState() {
    [el.tabLibrary, el.tabTracker].forEach((panel) => {
      if (!panel) return;
      panel.classList.remove('slide-from-left', 'slide-from-right');
      panel.style.transform = '';
      panel.style.transition = '';
    });
  }

  function switchTab(tabName, { preserveImmersive = false, skipPaginationRecalc = false, historyAction = 'auto', immersive = null, slideFrom = null } = {}) {
    const allowed = new Set(['library', 'tracker', 'reader']);
    const prevTab = currentTab;
    const nextTab = allowed.has(tabName) ? tabName : 'library';
    clearTabSlideState();
    currentTab = nextTab;
    document.body.classList.toggle('on-reader-tab', nextTab === 'reader');
    if (nextTab !== 'reader') {
      if (isMobileViewport()) closeDrawer();
      el.sidebar.classList.remove('open');
      el.drawerBackdrop.classList.add('hidden');
      closeImageLightbox();
      el.typoBackdrop?.classList.add('hidden');
    }
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === nextTab);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${nextTab}`);
    });
    if ((slideFrom === 'left' || slideFrom === 'right') && (nextTab === 'library' || nextTab === 'tracker')) {
      const targetPanel = nextTab === 'library' ? el.tabLibrary : el.tabTracker;
      if (targetPanel) {
        const cls = slideFrom === 'right' ? 'slide-from-right' : 'slide-from-left';
        void targetPanel.offsetWidth;
        targetPanel.classList.add(cls);
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          targetPanel.classList.remove(cls);
        };
        targetPanel.addEventListener('animationend', cleanup, { once: true });
        setTimeout(cleanup, 280);
      }
    }
    if (nextTab !== 'reader') {
      setImmersive(false, { skipRecalc: true });
    } else if (immersive === true) {
      setImmersive(Boolean(activeNovel && activeChapter && isMobileViewport()), { skipRecalc: skipPaginationRecalc });
    } else if (!preserveImmersive) {
      setImmersive(false, { skipRecalc: skipPaginationRecalc });
    }
    if (historyAction !== 'none') {
      if (historyAction === 'replace') {
        syncHistoryState('replace', nextTab);
      } else if (historyAction === 'push') {
        syncHistoryState('push', nextTab);
      } else {
        if (prevTab !== 'reader' && nextTab === 'reader') {
          syncHistoryState('push', 'reader');
        } else if (prevTab !== 'reader' && nextTab !== 'reader') {
          syncHistoryState('replace', nextTab);
        } else if (prevTab === 'reader' && nextTab !== 'reader') {
          syncHistoryState('replace', nextTab);
        }
      }
    }
    renderTopMeta();
    if (nextTab === 'library') {
      refreshLibraryOverview().catch(() => renderLibraryTab());
    } else if (nextTab === 'reader' && isPagedMode() && !skipPaginationRecalc) {
      requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
    } else if (nextTab === 'tracker') {
      renderTrackerTab();
    }
  }

  function switchDrawerTab(tabName) {
    currentDrawerTab = tabName;
    document.querySelectorAll('.drawer-subtab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.drawerTab === tabName);
    });
    document.getElementById('drawer-panel-chapters').classList.toggle('active', tabName === 'chapters');
    document.getElementById('drawer-panel-bookmarks').classList.toggle('active', tabName === 'bookmarks');
  }

  function computeCurrentScrollPercent() {
    if (isPagedMode()) {
      return pageState.totalPages > 1 ? pageState.currentPage / (pageState.totalPages - 1) : 0;
    }
    const scroller = el.tabReader;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    if (maxScroll <= 0) return 0;
    return Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
  }

  async function saveCurrentScrollNow() {
    if (!activeNovel || !activeChapter) return;
    const percent = computeCurrentScrollPercent();
    const pageInfo = isPagedMode()
      ? { pageIndex: pageState.currentPage, totalPages: pageState.totalPages }
      : null;
    if (!activeProgress) activeProgress = await ReaderDB.getProgress(activeNovel.id);
    activeProgress.lastChapterKey = activeChapter.key;
    activeProgress.lastChapterTitle = activeChapter.title;
    activeProgress.scrollMap = activeProgress.scrollMap || {};
    activeProgress.scrollMap[activeChapter.key] = {
      percent,
      pageIndex: pageInfo ? pageInfo.pageIndex : null,
      totalPages: pageInfo ? pageInfo.totalPages : null,
      updatedAt: Date.now()
    };
    await ReaderDB.saveChapterScroll(activeNovel.id, activeChapter.key, activeChapter.title, percent, pageInfo);
  }

  function scheduleSaveScroll() {
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => {
      saveCurrentScrollNow().catch(() => {});
    }, 260);
  }

  function restoreScrollForChapter(chapterKey, { targetPage = null } = {}) {
    if (isPagedMode()) {
      requestAnimationFrame(() => recalcPagination({ targetPage, preserveRatio: false, animate: false }));
      return;
    }
    const saved = activeProgress?.scrollMap?.[chapterKey]?.percent || 0;
    requestAnimationFrame(() => {
      const scroller = el.tabReader;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (saved > 0.02 && saved < 0.98 && maxScroll > 0) {
        scroller.scrollTop = Math.round(maxScroll * saved);
      } else {
        scroller.scrollTop = 0;
      }
    });
  }

  async function loadNovelContext(novelId, preferredChapterKey = null) {
    novels = await ReaderDB.listNovels();
    activeNovel = novels.find((n) => n.id === novelId) || novels.find((n) => !n.offloaded) || novels[0] || null;

    if (!activeNovel) {
      chaptersMeta = [];
      activeChapter = null;
      activeProgress = null;
      uiSettings.activeNovelId = null;
      await persistUiSettings();
      renderAll();
      return;
    }

    uiSettings.activeNovelId = activeNovel.id;
    await ReaderDB.setSetting('ui', uiSettings);

    const [meta, progress] = await Promise.all([
      ReaderDB.listChaptersMeta(activeNovel.id),
      ReaderDB.getProgress(activeNovel.id)
    ]);

    chaptersMeta = meta;
    activeProgress = progress;

    let targetKey = preferredChapterKey || progress?.lastChapterKey || null;
    if (!targetKey || !chaptersMeta.some((c) => c.key === targetKey)) {
      targetKey = chaptersMeta[0]?.key || null;
    }

    activeChapter = targetKey ? await ReaderDB.getChapter(targetKey) : null;
    applySettingsToUI();
    renderAll();
    if (currentTab === 'library') {
      await refreshLibraryOverview();
    } else {
      refreshLibraryOverview().catch(() => {});
    }
    if (activeChapter) {
      restoreScrollForChapter(activeChapter.key);
    }
  }

  async function openChapterByKey(chapterKey, options = {}) {
    if (!activeNovel || !chapterKey) return;
    await saveCurrentScrollNow();
    activeChapter = await ReaderDB.getChapter(chapterKey);
    if (activeChapter) {
      const existingEntry = activeProgress?.scrollMap?.[activeChapter.key];
      await ReaderDB.saveChapterScroll(
        activeNovel.id,
        activeChapter.key,
        activeChapter.title,
        existingEntry?.percent || 0,
        existingEntry && typeof existingEntry.pageIndex === 'number'
          ? { pageIndex: existingEntry.pageIndex, totalPages: existingEntry.totalPages }
          : null
      );
      activeProgress = await ReaderDB.getProgress(activeNovel.id);
    }
    renderAll();
    switchTab('reader', {
      preserveImmersive: options.preserveImmersive !== false,
      skipPaginationRecalc: true,
      immersive: options.immersive ?? null
    });
    if (isMobileViewport()) closeDrawer();
    if (activeChapter) restoreScrollForChapter(activeChapter.key, options);
  }

  function renderAll() {
    renderSidebar();
    renderTopMeta();
    renderReader();
    renderLibraryTab();
  }

  function coverPaletteIndex(str) {
    let hash = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    }
    return hash % 6;
  }

  async function loadOfficialCovers() {
    try {
      const res = await fetch('./covers/covers_manifest.json', { cache: 'no-cache' });
      if (!res || !res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data?.covers) ? data.covers : [];
      const nextList = [];
      const nextById = new Map();
      for (const entry of list) {
        if (!entry || !entry.id || !entry.file) continue;
        const cleanFile = String(entry.file).replace(/^\/+/, '');
        const item = {
          id: String(entry.id).trim(),
          title: String(entry.title || '').normalize('NFC').trim(),
          shortTitle: String(entry.shortTitle || '').normalize('NFC').trim(),
          koTitle: String(entry.koTitle || '').normalize('NFC').trim(),
          aliases: Array.isArray(entry.aliases)
            ? entry.aliases.map((a) => String(a || '').normalize('NFC').trim()).filter(Boolean)
            : [],
          mediaType: entry.mediaType === 'webtoon' ? 'webtoon' : 'novel',
          src: `./covers/${cleanFile}`
        };
        nextList.push(item);
        nextById.set(item.id, item);
      }
      officialCoversList = nextList;
      officialCoversById = nextById;
    } catch {
      // Offline or manifest unavailable: fall back to tracker/local cover
    }
  }

  function isKoreanFallbackTitle(currentTitle, officialTitle) {
    const cur = String(currentTitle || '').normalize('NFC').trim();
    const off = String(officialTitle || '').normalize('NFC').trim();
    if (!cur || !off || cur === off) return false;
    const hasChinese = (s) => /[\u4E00-\u9FFF]/.test(s);
    const hasHangul = (s) => /[\uAC00-\uD7A3]/.test(s);
    return hasChinese(off) && hasHangul(cur) && !hasChinese(cur);
  }

  function resolveOfficialCoverEntry(target) {
    if (!target || typeof target !== 'object' || !officialCoversList.length) return null;
    const idCandidates = [
      target.trackerNovel?.id,
      target.novelId,
      target.id,
      target.novel?.id
    ];
    for (const rawId of idCandidates) {
      const id = String(rawId || '').trim();
      if (id && officialCoversById.has(id)) {
        return officialCoversById.get(id);
      }
    }

    const mediaType =
      target.mediaType === 'webtoon' || target.novel?.mediaType === 'webtoon' ? 'webtoon' : 'novel';
    const pool = officialCoversList.filter((c) => c.mediaType === mediaType);
    if (!pool.length) return null;

    const stripWtSuffix = (s) =>
      String(s || '')
        .normalize('NFC')
        .replace(/(?:[（(]\s*條漫\s*[)）]|\s+條漫)\s*$/, '')
        .trim();

    const normKey = (s) =>
      ReaderDB.normalizeTitle(stripWtSuffix(s)).replace(/[\s:：_·\-]+/g, '');

    const targetNames = Array.from(
      new Set(
        [
          target.title,
          target.koTitle,
          target.shortTitle,
          target.novel?.title,
          ...(Array.isArray(target.aliases) ? target.aliases : []),
          ...(Array.isArray(target.novel?.aliases) ? target.novel.aliases : [])
        ]
          .map(normKey)
          .filter((s) => s.length >= 2)
      )
    );
    if (!targetNames.length) return null;

    const entryNames = (entry) =>
      [entry.title, entry.shortTitle, entry.koTitle, ...(Array.isArray(entry.aliases) ? entry.aliases : [])]
        .map(normKey)
        .filter((s) => s.length >= 2);

    for (const entry of pool) {
      const eNames = entryNames(entry);
      if (eNames.some((en) => targetNames.includes(en))) return entry;
    }
    for (const entry of pool) {
      const eNames = entryNames(entry);
      const matched = eNames.some((en) =>
        targetNames.some((tn) => {
          const shorter = en.length <= tn.length ? en : tn;
          const longer = en.length <= tn.length ? tn : en;
          return (
            (shorter.length >= 2 && longer.includes(shorter)) ||
            (typeof ReaderSync?.isOrderedSubsequence === 'function' && ReaderSync.isOrderedSubsequence(shorter, longer))
          );
        })
      );
      if (matched) return entry;
    }
    return null;
  }

  function resolveOfficialCover(target) {
    return resolveOfficialCoverEntry(target)?.src || '';
  }

  async function reconcileLocalNovelTitlesWithOfficial() {
    try {
      const localList = await ReaderDB.listNovels();
      if (!Array.isArray(localList) || !localList.length) return 0;
      const trackerNovels = ReaderSync.loadTrackerStatus()?.novels || [];
      let updatedCount = 0;

      for (const novel of localList) {
        if (!novel || !novel.id) continue;
        const official = resolveOfficialCoverEntry(novel);
        const mediaType = novel.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        let matchedTracker = null;
        if (!official && Array.isArray(trackerNovels) && trackerNovels.length) {
          matchedTracker = findMatchingTrackerNovel({ novel, mediaType }, trackerNovels);
        }

        let preferredTitle = String(official?.title || matchedTracker?.title || '').normalize('NFC').trim();
        if (!preferredTitle) continue;
        if (mediaType === 'webtoon' && !/(?:[（(]\s*條漫\s*[)）]|\s+條漫)\s*$/.test(preferredTitle)) {
          preferredTitle = `${preferredTitle}（條漫）`;
        }

        if (!isKoreanFallbackTitle(novel.title, preferredTitle)) continue;

        const oldTitle = String(novel.title || '').normalize('NFC').trim();
        const extraAliases = [
          oldTitle,
          official?.koTitle,
          matchedTracker?.koTitle,
          ...(Array.isArray(novel.aliases) ? novel.aliases : [])
        ]
          .map((a) => String(a || '').normalize('NFC').trim())
          .filter((a) => a && a !== preferredTitle);

        const dedupedAliases = [];
        const seen = new Set();
        for (const a of extraAliases) {
          const k = ReaderDB.normalizeTitle(a);
          if (!k || seen.has(k)) continue;
          seen.add(k);
          dedupedAliases.push(a);
        }

        novel.title = preferredTitle;
        if (dedupedAliases.length) novel.aliases = dedupedAliases;
        await ReaderDB.saveNovel(novel);
        updatedCount++;
      }

      if (updatedCount > 0) {
        novels = await ReaderDB.listNovels();
      }
      return updatedCount;
    } catch {
      return 0;
    }
  }

  function buildCoverMarkup(item, overrideCover = '') {
    const isWebtoon = item.mediaType === 'webtoon';
    const candidate = overrideCover && isSafeImageSrc(overrideCover) ? overrideCover : item.cover;
    const safeCover = candidate && isSafeImageSrc(candidate) ? candidate : '';
    if (safeCover) {
      return `<img src="${escapeHtml(safeCover)}" alt="${escapeHtml(item.novel.title)}" loading="lazy" decoding="async" />`;
    }
    const pal = coverPaletteIndex(item.novel.title || item.novel.id);
    const alias = Array.isArray(item.novel.aliases) && item.novel.aliases.length ? item.novel.aliases[0] : '';
    return `
      <div class="lib-gen-cover lib-gen-cover-${pal}">
        <div class="lib-gen-cover-tag">${isWebtoon ? 'WEBTOON' : 'NOVEL'}</div>
        <div class="lib-gen-cover-title">${escapeHtml(item.novel.title)}</div>
        <div class="lib-gen-cover-sub">${escapeHtml(alias)}</div>
      </div>
    `;
  }

  function formatRelativeTime(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    if (diff < 60 * 1000) return '剛剛';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分鐘前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小時前`;
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  async function refreshLibraryOverview() {
    try {
      const [overview, manifest] = await Promise.all([
        ReaderDB.getLibraryOverview(),
        ReaderDB.listSyncManifest()
      ]);
      libraryOverview = overview;
      localManifestCache = manifest;
    } catch {
      libraryOverview = [];
      localManifestCache = [];
    }
    renderLibraryTab();
  }

  function normalizeHiddenList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => ({
        id: String(entry.id || ReaderDB.uid('hid')),
        title: String(entry.title || '未命名作品'),
        mediaType: entry.mediaType === 'webtoon' ? 'webtoon' : 'novel',
        trackerId: entry.trackerId ? String(entry.trackerId) : null,
        novelId: entry.novelId ? String(entry.novelId) : null,
        normNames: Array.isArray(entry.normNames)
          ? Array.from(new Set(entry.normNames.map((n) => ReaderDB.normalizeTitle(n)).filter(Boolean)))
          : [],
        hiddenAt: Number(entry.hiddenAt) || Date.now()
      }));
  }

  function collectBookNormNames(book) {
    if (!book || typeof book !== 'object') return [];
    const rawNames = [
      book.title,
      ...(Array.isArray(book.aliases) ? book.aliases : [])
    ];
    if (book.trackerNovel && typeof book.trackerNovel === 'object') {
      rawNames.push(book.trackerNovel.title, book.trackerNovel.shortTitle, book.trackerNovel.koTitle);
      if (Array.isArray(book.trackerNovel.folders)) {
        rawNames.push(...book.trackerNovel.folders.map((f) => ReaderSync.normalizeFolderName(f)));
      }
    }
    if (Array.isArray(book.cloudFiles)) {
      for (const f of book.cloudFiles) {
        const leaf = ReaderSync.normalizeFolderName(f?.folder);
        if (leaf && !ReaderSync.isSharedContainerFolder(leaf)) {
          rawNames.push(leaf);
        }
      }
    }
    return Array.from(new Set(rawNames.map((s) => ReaderDB.normalizeTitle(s)).filter(Boolean)));
  }

  function isBookHidden(book, list = hiddenBooks) {
    if (!book || !Array.isArray(list) || !list.length) return false;
    const bookMedia = book.mediaType === 'webtoon' ? 'webtoon' : 'novel';
    const bookTrackerId = book.trackerNovel?.id ? String(book.trackerNovel.id) : null;
    const bookNovelId = book.novelId ? String(book.novelId) : null;
    const bookNormNames = new Set(collectBookNormNames(book));

    return list.some((entry) => {
      if (!entry) return false;
      const entryMedia = entry.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      if (entryMedia !== bookMedia) return false;
      if (entry.trackerId && bookTrackerId && entry.trackerId === bookTrackerId) return true;
      if (entry.novelId && bookNovelId && entry.novelId === bookNovelId) return true;
      if (Array.isArray(entry.normNames)) {
        for (const nm of entry.normNames) {
          if (nm && bookNormNames.has(nm)) return true;
        }
      }
      return false;
    });
  }

  async function hideBookFromShelf(book) {
    if (!book) return;
    if (isBookHidden(book, hiddenBooks)) return;
    const entry = {
      id: ReaderDB.uid('hid'),
      title: String(book.title || '未命名作品'),
      mediaType: book.mediaType === 'webtoon' ? 'webtoon' : 'novel',
      trackerId: book.trackerNovel?.id ? String(book.trackerNovel.id) : null,
      novelId: book.novelId ? String(book.novelId) : null,
      normNames: collectBookNormNames(book),
      hiddenAt: Date.now()
    };
    hiddenBooks = [...hiddenBooks, entry];
    await ReaderDB.setSetting('hiddenBooks', hiddenBooks);
    renderHiddenBooksSettings();
  }

  async function unhideBookById(hiddenId) {
    const next = hiddenBooks.filter((entry) => entry.id !== hiddenId);
    if (next.length === hiddenBooks.length) return;
    hiddenBooks = next;
    await ReaderDB.setSetting('hiddenBooks', hiddenBooks);
    renderHiddenBooksSettings();
    renderLibraryTab();
    showToast('已恢復顯示');
  }

  async function unhideAllBooks() {
    if (!hiddenBooks.length) return;
    hiddenBooks = [];
    await ReaderDB.setSetting('hiddenBooks', hiddenBooks);
    renderHiddenBooksSettings();
    renderLibraryTab();
    showToast('已恢復顯示全部作品');
  }

  async function unhideMatchingNovelRecord(novel) {
    if (!novel || !hiddenBooks.length) return;
    const pseudoBook = {
      novelId: novel.id || null,
      title: novel.title || '',
      aliases: Array.isArray(novel.aliases) ? novel.aliases : [],
      mediaType: novel.mediaType === 'webtoon' ? 'webtoon' : 'novel'
    };
    const next = hiddenBooks.filter((entry) => !isBookHidden(pseudoBook, [entry]));
    if (next.length !== hiddenBooks.length) {
      hiddenBooks = next;
      await ReaderDB.setSetting('hiddenBooks', hiddenBooks);
      renderHiddenBooksSettings();
    }
  }

  function hasBookCloudSource(book) {
    if (!book) return false;
    return Boolean(
      (Array.isArray(book.cloudFiles) && book.cloudFiles.length > 0) ||
        book.trackerNovel ||
        (book.cloudEpisodeHint || 0) > 0
    );
  }

  function openBookActionSheet(book) {
    if (!book || !el.bookActionBackdrop) return;
    activeBookActionTarget = book;
    const isWebtoon = book.mediaType === 'webtoon';
    const mediaLabel = isWebtoon ? '條漫' : '小說';
    const isDownloaded = Boolean(book.isDownloaded && book.localItem);
    const hasCloud = hasBookCloudSource(book);

    if (el.bookActionTitle) el.bookActionTitle.textContent = book.title || '書本管理';
    if (el.bookActionSubtitle) {
      el.bookActionSubtitle.textContent = isDownloaded
        ? `已下載 ${book.localItem.chapterCount} 話 · ${mediaLabel}`
        : `雲端未下載 · ${mediaLabel}`;
    }
    el.btnBookActionOffload?.classList.toggle('hidden', !isDownloaded);
    if (el.bookActionOffloadDesc) {
      el.bookActionOffloadDesc.textContent = hasCloud
        ? '釋放手機空間，保留封面、閱讀進度與書籤（不動雲端）'
        : '釋放手機空間，保留封面、閱讀進度與書籤';
    }
    if (el.bookActionRemoveDesc) {
      el.bookActionRemoveDesc.textContent = hasCloud
        ? '清除本機資料並從手機書架隱藏，不動雲端'
        : '永久刪除本機章節、閱讀進度與書籤';
    }
    el.bookActionBackdrop.classList.remove('hidden');
  }

  function closeBookActionSheet() {
    el.bookActionBackdrop?.classList.add('hidden');
    activeBookActionTarget = null;
  }

  async function offloadBookAction(book) {
    if (!book || !book.novelId || !book.isDownloaded) return;
    if (activeNovel?.id === book.novelId) {
      await saveCurrentScrollNow();
    }
    await ReaderDB.offloadNovelChapters(book.novelId);
    closeBookActionSheet();
    if (isMobileViewport()) closeDrawer();
    if (activeNovel?.id === book.novelId) {
      await loadNovelContext(null);
      if (currentTab === 'reader') exitReaderTo('library');
    } else {
      novels = await ReaderDB.listNovels();
    }
    await refreshLibraryOverview();
    showToast(`已清除《${book.title}》本機內容，保留封面與進度`);
  }

  async function removeBookAction(book) {
    if (!book) return;
    const hasCloud = hasBookCloudSource(book);
    const confirmMsg = hasCloud
      ? `確定要從手機書架移除《${book.title}》嗎？\n\n會清除本機下載內容與閱讀進度，並隱藏此書封面（Google Drive 雲端檔案不動，之後可在「設定 → 已隱藏作品」恢復）。`
      : `確定要永久刪除《${book.title}》與其所有本機章節、閱讀進度嗎？`;
    if (!confirm(confirmMsg)) return;

    const targetNovelId = book.novelId || null;
    if (book.isLocal && targetNovelId) {
      await ReaderDB.deleteNovel(targetNovelId);
    }
    if (hasCloud) {
      await hideBookFromShelf(book);
    }
    closeBookActionSheet();
    if (isMobileViewport()) closeDrawer();
    if (targetNovelId && activeNovel?.id === targetNovelId) {
      await loadNovelContext(null);
      if (currentTab === 'reader') exitReaderTo('library');
    } else {
      novels = await ReaderDB.listNovels();
    }
    await refreshLibraryOverview();
    showToast(hasCloud ? `已從書架移除《${book.title}》（雲端不動）` : `已刪除《${book.title}》`);
  }

  function attachBookLongPress(cardEl, book) {
    if (!cardEl || !book) return;
    const LONG_PRESS_MS = 480;
    const MOVE_CANCEL_PX = 10;
    let pressTimer = null;
    let startX = 0;
    let startY = 0;

    const clearPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
      cardEl.classList.remove('is-pressing');
    };

    cardEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1 || e.target.closest('button, a, input')) return;
        const t = e.touches[0];
        startX = t.clientX;
        startY = t.clientY;
        clearPress();
        cardEl.classList.add('is-pressing');
        pressTimer = setTimeout(() => {
          pressTimer = null;
          cardEl.classList.remove('is-pressing');
          cardEl._suppressClickUntil = Date.now() + 600;
          try {
            navigator.vibrate?.(15);
          } catch {
            // ignore
          }
          openBookActionSheet(book);
        }, LONG_PRESS_MS);
      },
      { passive: true }
    );

    cardEl.addEventListener(
      'touchmove',
      (e) => {
        if (!pressTimer || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (Math.hypot(t.clientX - startX, t.clientY - startY) > MOVE_CANCEL_PX) {
          clearPress();
        }
      },
      { passive: true }
    );

    cardEl.addEventListener('touchend', clearPress, { passive: true });
    cardEl.addEventListener('touchcancel', clearPress, { passive: true });

    cardEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target.closest('button, a, input')) return;
      if (Date.now() > (cardEl._suppressClickUntil || 0)) {
        clearPress();
        cardEl._suppressClickUntil = Date.now() + 600;
        openBookActionSheet(book);
      }
    });
  }

  function getUnifiedBooks() {
    const trackerData = ReaderSync.loadTrackerStatus();
    return ReaderSync.buildCloudBooks({
      remoteFiles: cloudCatalog?.files || [],
      localOverview: Array.isArray(libraryOverview) ? libraryOverview : [],
      localManifest: Array.isArray(localManifestCache) ? localManifestCache : [],
      trackerStatus: trackerData
    })
      .map((book) => {
        const official = resolveOfficialCoverEntry(book);
        if (official?.title && isKoreanFallbackTitle(book.title, official.title)) {
          const prevTitle = String(book.title || '').normalize('NFC').trim();
          const mergedAliases = Array.from(
            new Set([prevTitle, ...(Array.isArray(book.aliases) ? book.aliases : [])].filter((a) => a && a !== official.title))
          );
          return {
            ...book,
            title: official.title,
            aliases: mergedAliases
          };
        }
        return book;
      })
      .filter((book) => !isBookHidden(book, hiddenBooks));
  }

  function refreshWaitfreeCountdownsInPlace() {
    const trackerData = ReaderSync.loadTrackerStatus();
    const trackerNovels = trackerData && Array.isArray(trackerData.novels) ? trackerData.novels : [];
    if (!trackerNovels.length) return;
    const byId = new Map(trackerNovels.map((n) => [String(n.id), n]));
    const wfOverrides = ReaderSync.loadWaitfreeOverrides();

    document.querySelectorAll('[data-wf-novel-id]').forEach((node) => {
      const nid = node.getAttribute('data-wf-novel-id');
      const tn = byId.get(nid);
      if (!tn) return;
      const wf = ReaderSync.resolveWaitfreeState(tn, wfOverrides);
      if (!wf.supported) return;

      if (node.dataset.wfRole === 'badge') {
        node.textContent = wf.shortBadgeText || '';
        node.classList.toggle('is-ready', Boolean(wf.isReady));
        node.classList.toggle('hidden', !wf.shortBadgeText);
      } else if (node.dataset.wfRole === 'bar') {
        node.classList.remove('is-ready', 'is-counting', 'is-idle');
        node.classList.add(wf.isReady ? 'is-ready' : wf.hasTimer ? 'is-counting' : 'is-idle');
        const txtEl = node.querySelector('[data-wf-role="text"]');
        if (txtEl) {
          txtEl.innerHTML = wf.isReady
            ? '<span class="status-dot is-ok"></span><strong>可免費閱讀</strong>'
            : wf.hasTimer
              ? `<span class="status-dot is-muted"></span><strong>${escapeHtml(wf.countdownText)}</strong>${wf.nextFreeTimeLabel ? `（預計 ${escapeHtml(wf.nextFreeTimeLabel)}）` : ''}`
              : `等待免費（${escapeHtml(wf.periodLabel)}）· 點右側開始倒數`;
        }
      }
    });
  }

  function findMatchingTrackerNovel(libraryItem, trackerNovels) {
    if (!libraryItem || !libraryItem.novel || !Array.isArray(trackerNovels) || !trackerNovels.length) {
      return null;
    }
    const itemMedia = libraryItem.mediaType === 'webtoon' ? 'webtoon' : 'novel';
    const pool = trackerNovels.filter((tn) => (tn.mediaType === 'webtoon' ? 'webtoon' : 'novel') === itemMedia);
    if (!pool.length) return null;

    const itemId = String(libraryItem.novel.id || '').trim();
    if (itemId) {
      const byId = pool.find((tn) => String(tn.id || '').trim() === itemId);
      if (byId) return byId;
    }

    const itemNames = Array.from(
      new Set(
        [libraryItem.novel.title, ...(Array.isArray(libraryItem.novel.aliases) ? libraryItem.novel.aliases : [])]
          .map((s) => ReaderDB.normalizeTitle(s))
          .filter(Boolean)
      )
    );
    if (!itemNames.length) return null;

    const exact = pool.find((tn) => {
      const tNames = [tn.title, tn.shortTitle, tn.koTitle].map((s) => ReaderDB.normalizeTitle(s)).filter(Boolean);
      return tNames.some((name) => itemNames.includes(name));
    });
    if (exact) return exact;

    return (
      pool.find((tn) => {
        const tNames = [tn.title, tn.shortTitle, tn.koTitle].map((s) => ReaderDB.normalizeTitle(s)).filter(Boolean);
        return tNames.some((tName) =>
          itemNames.some((iName) => tName.length >= 2 && iName.length >= 2 && (tName.includes(iName) || iName.includes(tName)))
        );
      }) || null
    );
  }

  function buildLibrarySummaryText(allBooks) {
    const books = Array.isArray(allBooks) ? allBooks : getUnifiedBooks();
    if (!books.length) return '尚無作品・下拉刷新書架或匯入 JSON';
    const downloadedCount = books.filter((b) => b.isDownloaded).length;
    const cloudOnlyCount = books.filter((b) => !b.isDownloaded && (b.pendingFiles.length > 0 || b.cloudFiles.length > 0 || b.isOffloaded)).length;
    const parts = [`已下載 ${downloadedCount} 部`];
    if (cloudOnlyCount) parts.push(`雲端未載 ${cloudOnlyCount} 部`);
    return parts.join('・');
  }

  function renderLibraryTab() {
    if (!el.libraryGrid || !el.libraryFilters) return;

    const allBooks = getUnifiedBooks();
    const downloadedCount = allBooks.filter((b) => b.isDownloaded).length;
    const cloudOnlyCount = allBooks.filter((b) => !b.isDownloaded && (b.pendingFiles.length > 0 || b.cloudFiles.length > 0 || b.isOffloaded)).length;
    const novelCount = allBooks.filter((b) => b.mediaType !== 'webtoon').length;
    const webtoonCount = allBooks.filter((b) => b.mediaType === 'webtoon').length;

    if (el.btnLibraryMerge) {
      el.btnLibraryMerge.classList.toggle('hidden', downloadedCount < 2);
    }

    if (currentTab === 'library' && el.activeChapterSubtitle) {
      el.activeChapterSubtitle.textContent = buildLibrarySummaryText(allBooks);
    }

    const filterDefs = [
      { id: 'all', label: '全部', count: allBooks.length },
      { id: 'novel', label: '小說', count: novelCount },
      { id: 'webtoon', label: '條漫', count: webtoonCount },
      ...(cloudOnlyCount > 0
        ? [
            { id: 'downloaded', label: '已下載', count: downloadedCount },
            { id: 'cloud', label: '雲端', count: cloudOnlyCount }
          ]
        : [])
    ];
    if (libraryFilter === 'downloaded' && cloudOnlyCount === 0) libraryFilter = 'all';
    if (libraryFilter === 'cloud' && cloudOnlyCount === 0) libraryFilter = 'all';

    el.libraryFilters.innerHTML = filterDefs
      .map(
        (f) => `
        <button class="tracker-filter-btn ${libraryFilter === f.id ? 'active' : ''}" type="button" data-lib-filter="${f.id}">
          <span>${f.label}</span>
          <span class="tracker-filter-count">${f.count}</span>
        </button>
      `
      )
      .join('');
    el.libraryFilters.querySelectorAll('[data-lib-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        libraryFilter = btn.dataset.libFilter || 'all';
        renderLibraryTab();
      });
    });

    const wfOverrides = ReaderSync.loadWaitfreeOverrides();

    // Continue Reading hero card (downloaded books only)
    const downloadedBooks = allBooks.filter((b) => b.isDownloaded && b.localItem);
    const continueBook =
      downloadedBooks
        .filter((b) => b.localItem.lastReadAt > 0)
        .sort((a, b) => b.localItem.lastReadAt - a.localItem.lastReadAt)[0] ||
      downloadedBooks.find((b) => activeNovel && b.novelId === activeNovel.id) ||
      null;

    if (el.libraryContinueWrap) {
      if (continueBook) {
        const continueItem = continueBook.localItem;
        const isWebtoon = continueItem.mediaType === 'webtoon';
        const lastTitle = continueItem.progress?.lastChapterTitle || continueItem.firstChapterTitle || '第 1 話';
        const chIdx = continueItem.currentChapterIndex >= 0 ? continueItem.currentChapterIndex + 1 : 0;
        const pct = Math.round((continueItem.currentChapterPercent || 0) * 100);
        const progRatio =
          continueItem.chapterCount > 0 && chIdx > 0
            ? Math.min(100, Math.round(((chIdx - 1 + (continueItem.currentChapterPercent || 0)) / continueItem.chapterCount) * 100))
            : pct;
        const relTime = formatRelativeTime(continueItem.lastReadAt);
        const metaParts = [lastTitle];
        if (chIdx > 0) metaParts.push(`${chIdx}/${continueItem.chapterCount} 話`);
        if (pct > 2) metaParts.push(`本話 ${pct}%`);
        if (relTime) metaParts.push(relTime);

        el.libraryContinueWrap.classList.remove('hidden');
        const continueCover = resolveOfficialCover(continueBook) || continueBook.cover || '';
        el.libraryContinueWrap.innerHTML = `
          <div class="card library-continue-card" data-open-novel="${escapeHtml(continueItem.novel.id)}" role="button" tabindex="0">
            <div class="library-continue-thumb">${buildCoverMarkup(continueItem, continueCover)}</div>
            <div class="library-continue-info">
              <div class="library-continue-eyebrow">
                <span>繼續閱讀</span>
                <span class="media-pill ${isWebtoon ? 'is-webtoon' : ''}">${isWebtoon ? '條漫' : '小說'}</span>
              </div>
              <div class="library-continue-title">${escapeHtml(continueBook.title || continueItem.novel.title)}</div>
              <div class="library-continue-meta">${escapeHtml(metaParts.join(' · '))}</div>
              <div class="library-progress-bar"><div class="library-progress-fill" style="width:${progRatio}%"></div></div>
            </div>
            <button class="btn btn-primary library-continue-cta" type="button">閱讀</button>
          </div>
        `;
        const continueCard = el.libraryContinueWrap.querySelector('[data-open-novel]');
        if (continueCard) {
          attachBookLongPress(continueCard, continueBook);
          continueCard.addEventListener('click', async () => {
            if (Date.now() < (continueCard._suppressClickUntil || 0)) return;
            await saveCurrentScrollNow();
            await loadNovelContext(continueItem.novel.id);
            switchTab('reader', { immersive: true, skipPaginationRecalc: true });
            if (activeChapter) restoreScrollForChapter(activeChapter.key);
          });
        }
      } else {
        el.libraryContinueWrap.classList.add('hidden');
        el.libraryContinueWrap.innerHTML = '';
      }
    }

    // Filter + Search + Sort
    const q = (el.librarySearch?.value || '').trim().toLowerCase();
    let list = allBooks.filter((b) => {
      if (libraryFilter === 'webtoon' && b.mediaType !== 'webtoon') return false;
      if (libraryFilter === 'novel' && b.mediaType === 'webtoon') return false;
      if (libraryFilter === 'downloaded' && !b.isDownloaded) return false;
      if (libraryFilter === 'cloud' && b.isDownloaded) return false;
      if (!q) return true;
      const hay = [b.title, ...(Array.isArray(b.aliases) ? b.aliases : [])]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const getLastRead = (b) => b.localItem?.lastReadAt || 0;
    const getUpdated = (b) => Math.max(b.localItem?.updatedAt || 0, Date.parse(b.latestCloudModTime || '') || 0);

    if (librarySort === 'updated') {
      list = [...list].sort((a, b) => getUpdated(b) - getUpdated(a));
    } else if (librarySort === 'title') {
      list = [...list].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-Hant'));
    } else {
      list = [...list].sort((a, b) => {
        if (a.isDownloaded !== b.isDownloaded) return a.isDownloaded ? -1 : 1;
        return getLastRead(b) - getLastRead(a) || getUpdated(b) - getUpdated(a);
      });
    }

    el.libraryGrid.innerHTML = '';
    if (!allBooks.length) {
      el.libraryGrid.innerHTML = `
        <div class="card library-empty-card">
          <div class="empty-icon">${iconSvg('library', 'ui-ico-xl')}</div>
          <h2>書庫目前是空的</h2>
          <p class="hint" style="margin:8px auto 16px;max-width:420px;">
            點右上角「刷新書架」瀏覽雲端封面與書名，點想看的那本再下載；也可以直接匯入本機 JSON。
          </p>
          <div class="inline-row wrap-row" style="justify-content:center;">
            <button id="btn-lib-empty-import" class="btn btn-primary" type="button">${iconSvg('import', 'ui-ico-sm')}<span>匯入 JSON 檔</span></button>
            <button id="btn-lib-empty-sync" class="btn btn-secondary" type="button">${iconSvg('cloudSync', 'ui-ico-sm')}<span>刷新雲端書架</span></button>
          </div>
        </div>
      `;
      el.libraryGrid.querySelector('#btn-lib-empty-import')?.addEventListener('click', () => el.inputImportLibrary.click());
      el.libraryGrid.querySelector('#btn-lib-empty-sync')?.addEventListener('click', () => refreshCloudCatalogAction({ force: false }));
      return;
    }

    if (!list.length) {
      const canRefreshWebtoon =
        libraryFilter === 'webtoon' && Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token);
      el.libraryGrid.innerHTML = `
        <div class="card library-empty-card">
          <p class="hint">${canRefreshWebtoon ? '目前書庫尚未載入條漫，點下方按鈕刷新雲端書架即可瀏覽並下載。' : '目前篩選或搜尋條件下沒有符合的作品。'}</p>
          ${
            canRefreshWebtoon
              ? `<div class="inline-row wrap-row" style="justify-content:center;margin-top:12px;">
                  <button id="btn-lib-filter-refresh" class="btn btn-primary" type="button">${iconSvg('cloudSync', 'ui-ico-sm')}<span>刷新雲端書架</span></button>
                </div>`
              : ''
          }
        </div>
      `;
      el.libraryGrid.querySelector('#btn-lib-filter-refresh')?.addEventListener('click', () => {
        refreshCloudCatalogAction({ force: false });
      });
      return;
    }

    const appendLibraryCard = (book) => {
      const isWebtoon = book.mediaType === 'webtoon';
      const isDownloaded = Boolean(book.isDownloaded && book.localItem);
      const isActive = Boolean(isDownloaded && activeNovel && book.novelId === activeNovel.id);
      const isDownloading = downloadingBookKeys.has(book.bookKey);
      const dlMsg = downloadingProgress.get(book.bookKey) || '下載中…';
      const pendingCount = book.pendingFiles.length;
      const pendingEp = book.pendingEpisodeHint || pendingCount;
      const hasCloudUpdate = isDownloaded && pendingCount > 0;

      const card = document.createElement('article');
      card.className = `library-card ${isActive ? 'is-active' : ''} ${!isDownloaded ? 'is-cloud-only' : ''}`;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const matchedTracker = book.trackerNovel;
      const wf = matchedTracker ? ReaderSync.resolveWaitfreeState(matchedTracker, wfOverrides) : null;
      const wfBadgeHtml =
        wf && wf.supported
          ? `<span class="library-waitfree-badge ${wf.isReady ? 'is-ready' : ''} ${wf.shortBadgeText ? '' : 'hidden'}" data-wf-role="badge" data-wf-novel-id="${escapeHtml(matchedTracker.id)}">${escapeHtml(wf.shortBadgeText || '')}</span>`
          : '';

      const resolvedBookCover = resolveOfficialCover(book) || book.cover || '';
      const coverItem = book.localItem || {
        mediaType: book.mediaType,
        cover: resolvedBookCover,
        novel: { id: book.novelId || book.bookKey, title: book.title, aliases: book.aliases }
      };

      let countLabel = '';
      let metaText = '';
      let progRatio = 0;
      let statusBadgeHtml = '';
      let actionRowHtml = '';

      if (isDownloaded) {
        const item = book.localItem;
        countLabel = `${item.chapterCount} 話`;
        metaText = item.chapterCount ? `最新：${item.latestChapterTitle || ''}` : '尚無章節';
        if (item.chapterCount > 0 && item.lastReadAt > 0 && item.progress?.lastChapterTitle) {
          const chIdx = item.currentChapterIndex >= 0 ? item.currentChapterIndex + 1 : 1;
          const pct = Math.round((item.currentChapterPercent || 0) * 100);
          metaText = `讀到 ${item.progress.lastChapterTitle}${pct > 2 ? ` (${pct}%)` : ''}`;
          progRatio = Math.min(100, Math.round(((chIdx - 1 + (item.currentChapterPercent || 0)) / item.chapterCount) * 100));
        }
        if (hasCloudUpdate) {
          statusBadgeHtml = `<span class="library-cloud-badge is-update">+${pendingEp}</span>`;
          actionRowHtml = `
            <div class="library-card-action-row">
              <button class="btn btn-sm btn-secondary library-dl-btn ${isDownloading ? 'is-downloading' : ''}" type="button" data-dl-book="${escapeHtml(book.bookKey)}">
                ${isDownloading ? escapeHtml(dlMsg) : `${iconSvg('import', 'ui-ico-sm')}<span>補載 +${pendingEp}</span>`}
              </button>
            </div>
          `;
        }
      } else {
        const cloudHint = book.cloudEpisodeHint || pendingCount;
        countLabel = cloudHint > 0 ? `共 ${cloudHint} 話` : '雲端';
        const sizeLabel = book.totalPendingBytes > 0 ? ` · ${formatBytes(book.totalPendingBytes)}` : '';
        metaText = book.isOffloaded ? `已移除本機下載${sizeLabel}` : `尚未下載${sizeLabel}`;
        statusBadgeHtml = '<span class="library-cloud-badge">雲端</span>';
        const canDownload = pendingCount > 0 || book.cloudFiles.length > 0;
        const canRefreshAndDownload =
          !canDownload &&
          cloudHint > 0 &&
          Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token) &&
          (!cloudCatalog?.scannedAt || !(cloudCatalog?.files?.length));
        actionRowHtml = canDownload
          ? `
            <div class="library-card-action-row">
              <button class="btn btn-sm btn-primary library-dl-btn ${isDownloading ? 'is-downloading' : ''}" type="button" data-dl-book="${escapeHtml(book.bookKey)}">
                ${isDownloading ? escapeHtml(dlMsg) : `${iconSvg('import', 'ui-ico-sm')}<span>下載整本</span>`}
              </button>
            </div>
          `
          : canRefreshAndDownload
            ? `
              <div class="library-card-action-row">
                <button class="btn btn-sm btn-primary library-dl-btn" type="button" data-dl-book="${escapeHtml(book.bookKey)}">
                  ${iconSvg('cloudSync', 'ui-ico-sm')}<span>刷新並下載</span>
                </button>
              </div>
            `
            : `
              <div class="library-card-action-row">
                <span class="hint" style="font-size:11.5px;width:100%;text-align:center;">尚無雲端譯檔</span>
              </div>
            `;
      }

      card.innerHTML = `
        <div class="library-cover">
          <span class="library-count-badge">${escapeHtml(countLabel)}</span>
          ${wfBadgeHtml}
          ${statusBadgeHtml}
          ${buildCoverMarkup(coverItem, resolvedBookCover)}
        </div>
        <div class="library-card-body">
          <div class="library-card-title">${escapeHtml(book.title)}</div>
          <div class="library-card-meta">${escapeHtml(metaText)}</div>
          ${isDownloaded ? `<div class="library-progress-bar"><div class="library-progress-fill" style="width:${progRatio}%"></div></div>` : ''}
          ${actionRowHtml}
        </div>
      `;

      const refreshAndDownloadBook = async () => {
        if (cloudSyncRunning) {
          showToast('正在刷新雲端書架，請稍候再點一次');
          return;
        }
        const ok = await refreshCloudCatalogAction({ force: false, silent: false });
        if (!ok) return;
        const refreshedBooks = getUnifiedBooks();
        const targetNormTitle = ReaderDB.normalizeTitle(book.title);
        const refreshedBook =
          refreshedBooks.find((b) => b.bookKey === book.bookKey) ||
          refreshedBooks.find(
            (b) =>
              b.mediaType === book.mediaType &&
              ((book.novelId && b.novelId === book.novelId) ||
                (targetNormTitle && ReaderDB.normalizeTitle(b.title) === targetNormTitle))
          ) ||
          null;
        if (refreshedBook && (refreshedBook.pendingFiles.length > 0 || refreshedBook.cloudFiles.length > 0)) {
          await downloadCloudBookAction(refreshedBook);
        } else {
          showToast('刷新後仍未找到對應的雲端章節檔案');
        }
      };

      const dlBtn = card.querySelector('[data-dl-book]');
      dlBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isDownloaded && pendingCount === 0 && (book.cloudEpisodeHint || 0) > 0) {
          refreshAndDownloadBook();
        } else {
          downloadCloudBookAction(book);
        }
      });

      attachBookLongPress(card, book);

      const onCardActivate = async () => {
        if (Date.now() < (card._suppressClickUntil || 0)) return;
        if (!isDownloaded) {
          if (pendingCount > 0 || book.cloudFiles.length > 0) {
            downloadCloudBookAction(book);
          } else if ((book.cloudEpisodeHint || 0) > 0 && cloudSyncSettings.gasUrl && cloudSyncSettings.token) {
            await refreshAndDownloadBook();
          } else {
            showToast('這部作品尚未在雲端找到可下載的章節檔案');
          }
          return;
        }
        await saveCurrentScrollNow();
        await loadNovelContext(book.novelId);
        switchTab('reader', { immersive: true, skipPaginationRecalc: true });
        if (activeChapter) restoreScrollForChapter(activeChapter.key);
      };
      card.addEventListener('click', onCardActivate);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onCardActivate();
        }
      });

      el.libraryGrid.appendChild(card);
    };

    const appendSectionHeading = (label, count) => {
      const h = document.createElement('div');
      h.className = 'library-section-heading';
      h.innerHTML = `<span>${escapeHtml(label)}</span><span class="library-section-count">${count} 部</span>`;
      el.libraryGrid.appendChild(h);
    };

    if (libraryFilter === 'all') {
      const novelItems = list.filter((it) => it.mediaType !== 'webtoon');
      const webtoonItems = list.filter((it) => it.mediaType === 'webtoon');
      if (novelItems.length > 0 && webtoonItems.length > 0) {
        appendSectionHeading('小說', novelItems.length);
        novelItems.forEach(appendLibraryCard);
        appendSectionHeading('條漫', webtoonItems.length);
        webtoonItems.forEach(appendLibraryCard);
        return;
      }
    }

    list.forEach(appendLibraryCard);
  }

  function renderSidebar() {
    const canMerge = novels.length >= 2 && Boolean(activeNovel);
    el.btnSidebarMergeNovel?.classList.toggle('hidden', !canMerge);
    el.btnSidebarOffloadNovel?.classList.toggle('hidden', !(activeNovel && chaptersMeta.length > 0));
    el.btnSidebarDeleteNovel?.classList.toggle('hidden', !activeNovel);
    if (el.sidebarCurrentBookTitle) {
      el.sidebarCurrentBookTitle.textContent = activeNovel ? activeNovel.title : '尚未選擇作品';
    }
    if (el.sidebarCurrentBookBadge) {
      if (activeNovel) {
        const isWebtoon = isWebtoonContext();
        el.sidebarCurrentBookBadge.textContent = isWebtoon ? '條漫' : '小說';
        el.sidebarCurrentBookBadge.classList.remove('hidden');
      } else {
        el.sidebarCurrentBookBadge.classList.add('hidden');
      }
    }

    el.chapterList.innerHTML = '';
    el.chapterCount.textContent = String(chaptersMeta.length);

    if (!activeNovel || !chaptersMeta.length) {
      el.chapterList.innerHTML = '<li class="muted" style="padding:8px;">尚無章節</li>';
    } else {
      const q = (el.chapterSearch.value || '').trim().toLowerCase();
      let list = chaptersMeta.filter((ch) => !q || ch.title.toLowerCase().includes(q));
      if (uiSettings.sortDesc) list = [...list].reverse();

      if (!list.length) {
        el.chapterList.innerHTML = '<li class="muted" style="padding:8px;">找不到符合的章節</li>';
      } else {
        list.forEach((ch) => {
          const li = document.createElement('li');
          const isCurrent = activeChapter && ch.key === activeChapter.key;
          const pct = activeProgress?.scrollMap?.[ch.key]?.percent || 0;
          const pctLabel = pct > 0.02 ? `${Math.round(pct * 100)}%` : '';
          li.className = `list-item ${isCurrent ? 'active' : ''}`;
          li.innerHTML = `
            <span class="list-item-title">${escapeHtml(ch.title)}</span>
            ${pctLabel ? `<span class="list-item-sub">${pctLabel}</span>` : ''}
            <button class="item-del-btn" title="刪除此章" aria-label="刪除此章">${iconSvg('close', 'ui-ico-sm')}</button>
          `;
          li.addEventListener('click', (e) => {
            if (e.target.closest('.item-del-btn')) return;
            openChapterByKey(ch.key, { immersive: true });
          });
          li.querySelector('.item-del-btn').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!confirm(`確定要刪除「${ch.title}」嗎？`)) return;
            await ReaderDB.deleteChapter(ch.key);
            const nextKey = activeChapter && activeChapter.key === ch.key ? null : activeChapter?.key;
            await loadNovelContext(activeNovel.id, nextKey);
            showToast('已刪除章節');
          });
          el.chapterList.appendChild(li);
        });
      }
    }

    // Bookmarks list
    const bookmarks = activeProgress?.bookmarks || [];
    el.bookmarkCount.textContent = String(bookmarks.length);
    el.bookmarkList.innerHTML = '';
    if (!bookmarks.length) {
      el.bookmarkList.innerHTML = '<li class="muted" style="padding:8px;">尚無書籤，閱讀時點下方「書籤」即可記錄段落位置</li>';
    } else {
      bookmarks.forEach((bm) => {
        const li = document.createElement('li');
        li.className = 'list-item bookmark-item';
        li.innerHTML = `
          <div class="bookmark-head">
            <span class="list-item-title icon-label">${iconSvg('bookmark', 'ui-ico-sm')}<span>${escapeHtml(bm.chapterTitle || '章節')}</span></span>
            <button class="item-del-btn" title="移除書籤" aria-label="移除書籤">${iconSvg('close', 'ui-ico-sm')}</button>
          </div>
          <div class="bookmark-snippet">${escapeHtml(bm.snippet || `進度 ${Math.round((bm.scrollPercent || 0) * 100)}%`)}</div>
        `;
        li.addEventListener('click', async (e) => {
          if (e.target.closest('.item-del-btn')) return;
          await saveCurrentScrollNow();
          activeChapter = await ReaderDB.getChapter(bm.chapterKey);
          renderAll();
          switchTab('reader', { immersive: true, skipPaginationRecalc: true });
          if (isMobileViewport()) closeDrawer();
          requestAnimationFrame(() => {
            const paraEl = el.readerContent.querySelector(`.para-block[data-idx="${bm.paragraphIdx}"]`);
            if (isPagedMode()) {
              recalcPagination({ targetPage: 'first', animate: false });
              if (paraEl && pageState.stride > 0) {
                const cRect = el.readerContent.getBoundingClientRect();
                const pRect = paraEl.getBoundingClientRect();
                const targetPg = Math.max(0, Math.floor((pRect.left - cRect.left + 2) / pageState.stride));
                goToPage(targetPg, { animate: false, save: true });
              } else {
                const fallbackPg = Math.round((bm.scrollPercent || 0) * Math.max(0, pageState.totalPages - 1));
                goToPage(fallbackPg, { animate: false, save: true });
              }
              return;
            }
            if (paraEl) {
              paraEl.scrollIntoView({ block: 'center' });
            } else {
              const scroller = el.tabReader;
              const maxScroll = scroller.scrollHeight - scroller.clientHeight;
              scroller.scrollTop = Math.round(maxScroll * (bm.scrollPercent || 0));
            }
          });
        });
        li.querySelector('.item-del-btn').addEventListener('click', async (e) => {
          e.stopPropagation();
          await ReaderDB.removeBookmark(activeNovel.id, bm.id);
          activeProgress = await ReaderDB.getProgress(activeNovel.id);
          renderSidebar();
          showToast('已移除書籤');
        });
        el.bookmarkList.appendChild(li);
      });
    }
  }

  function renderTopMeta() {
    if (currentTab !== 'reader') {
      el.activeNovelTitle.textContent = '私人閱讀器';
      if (currentTab === 'tracker') {
        el.activeChapterSubtitle.textContent = '追更進度與等待免費倒數';
      } else {
        el.activeChapterSubtitle.textContent = buildLibrarySummaryText();
      }
      return;
    }
    el.activeNovelTitle.textContent = activeNovel ? activeNovel.title : '空白書庫';
    const idx = activeChapter ? chaptersMeta.findIndex((c) => c.key === activeChapter.key) : -1;
    const progressPart = idx >= 0 ? ` · ${idx + 1} / ${chaptersMeta.length}` : '';
    el.activeChapterSubtitle.textContent = activeChapter
      ? `${activeChapter.title}${progressPart}`
      : activeNovel
        ? '請選擇或匯入章節'
        : '請先從書庫選擇作品或匯入 JSON';
  }

  function renderReader() {
    applyPagedModeClass();
    if (!activeNovel || !activeChapter) {
      el.readerContent.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${iconSvg('book', 'ui-ico-xl')}</div>
          <h2>${activeNovel ? `「${escapeHtml(activeNovel.title)}」尚無章節` : '歡迎使用離線私人小說閱讀器'}</h2>
          <p>這是一個<strong>純空殼 PWA</strong>，不包含任何預載小說資料。所有章節、詞彙表與閱讀進度都安全儲存在你手機本機的 IndexedDB 中。</p>
          <div class="empty-actions">
            <button id="btn-empty-import-dyn" class="btn btn-primary btn-lg">${iconSvg('import')}<span>匯入 JSON 檔（支援增量合併）</span></button>
            <button id="btn-empty-go-lib-dyn" class="btn btn-secondary">${iconSvg('library', 'ui-ico-sm')}<span>返回書庫</span></button>
          </div>
          <div class="empty-guide">
            <p class="hint"><strong>離線使用說明：</strong>支援匯入電腦版完整備份 JSON 或增量更新包；在 iPhone Safari 點「分享 → 加入主畫面」後，斷網也能直接開啟並接續上次閱讀進度。</p>
          </div>
        </div>
      `;
      el.readerContent.querySelector('#btn-empty-import-dyn')?.addEventListener('click', () => {
        el.inputImportLibrary.click();
      });
      el.readerContent.querySelector('#btn-empty-go-lib-dyn')?.addEventListener('click', () => {
        exitReaderTo('library');
      });
      el.readerFooterNav.classList.add('hidden');
      el.mobPrevChapter.disabled = true;
      el.mobNextChapter.disabled = true;
      return;
    }

    const webtoon = isWebtoonContext();
    const paged = isPagedMode();
    const mode = uiSettings.readingMode;
    const dateStr = activeChapter.createdAt ? new Date(activeChapter.createdAt).toLocaleDateString('zh-TW') : '';
    const sourceLink = activeChapter.sourceUrl
      ? `<a href="${escapeHtml(activeChapter.sourceUrl)}" target="_blank" rel="noopener" style="color:var(--primary-text);text-decoration:none;">原網頁 ↗</a>`
      : '';

    if (webtoon) {
      const stripBlocks = (activeChapter.paragraphs || []).filter((p) => p && p.type === 'image' && isSafeImageSrc(p.src));
      const receivedCount = Array.isArray(activeChapter.receivedParts) ? activeChapter.receivedParts.length : null;
      const totalParts = Number.isInteger(activeChapter.partCount) ? activeChapter.partCount : null;
      const isPartial = totalParts && totalParts > 1 && receivedCount !== null && receivedCount < totalParts;

      let wHtml = `
        <header class="webtoon-header">
          <h1 class="webtoon-header-title">${escapeHtml(activeChapter.title)}</h1>
        </header>
      `;
      if (isPartial) {
        wHtml += `<div class="webtoon-partial-banner">本話尚未同步完整（已收到 ${receivedCount} / ${totalParts} 分片），請再按一次「掃描雲端更新」或補匯入其餘分片。</div>`;
      }
      if (!stripBlocks.length) {
        wHtml += `<div class="empty-state"><p class="hint">本話尚無條漫圖片資料。</p></div>`;
      } else {
        wHtml += `<div class="webtoon-canvas">${stripBlocks
          .map(
            (blk, i) =>
              `<img class="webtoon-strip" src="${escapeHtml(blk.src)}" alt="${escapeHtml(blk.alt || `${activeChapter.title} 第 ${i + 1} 條`)}" decoding="async" />`
          )
          .join('')}</div>`;
      }
      el.readerContent.innerHTML = wHtml;

      const idxW = chaptersMeta.findIndex((c) => c.key === activeChapter.key);
      const hasPrevW = idxW > 0;
      const hasNextW = idxW >= 0 && idxW < chaptersMeta.length - 1;
      el.readerFooterNav.classList.remove('hidden');
      el.btnPrevChapter.disabled = !hasPrevW;
      el.btnNextChapter.disabled = !hasNextW;
      el.mobPrevChapter.disabled = !hasPrevW;
      el.mobNextChapter.disabled = !hasNextW;
      el.readerProgress.textContent = idxW >= 0 ? `第 ${idxW + 1} / ${chaptersMeta.length} 話` : '';
      return;
    }

    const paras = Array.isArray(activeChapter.paragraphs) ? activeChapter.paragraphs : [];
    const skipIndices = new Set();
    const firstNonBlankIdx = paras.findIndex((p) => p && p.type !== 'blank');
    if (firstNonBlankIdx >= 0 && isRedundantOpeningTitleBlock(paras[firstNonBlankIdx], activeNovel, activeChapter)) {
      for (let i = 0; i <= firstNonBlankIdx; i++) {
        skipIndices.add(i);
      }
      for (let i = firstNonBlankIdx + 1; i < paras.length; i++) {
        if (!paras[i] || paras[i].type === 'blank') {
          skipIndices.add(i);
        } else {
          break;
        }
      }
    }

    const visibleBlocks = paras.filter((p, idx) => p && p.type !== 'blank' && !skipIndices.has(idx)).length;

    let html = `
      <h1 class="chapter-heading">${escapeHtml(activeChapter.title)}</h1>
    `;

    if (activeChapter.summary) {
      html += `<div class="chapter-summary-box"><strong>本章摘要：</strong>${escapeHtml(activeChapter.summary)}</div>`;
    }

    paras.forEach((p, idx) => {
      if (skipIndices.has(idx)) return;
      const bType = p.type || 'paragraph';
      if (bType === 'blank') {
        html += '<div class="para-block block-blank" aria-hidden="true"></div>';
        return;
      }

      const showKo = mode === 'bilingual';
      const hasKoTap = mode === 'tap' && p.ko;
      const inlineKoBtn =
        paged && hasKoTap
          ? `<button class="para-ko-btn" type="button" aria-label="展開韓文原文" title="展開／收合韓文原文">${iconSvg('translate', 'ui-ico-sm')}</button>`
          : '';

      if (bType === 'image' && isSafeImageSrc(p.src)) {
        const captionText = p.caption || p.zh || '';
        const imgClasses = ['para-block', 'block-image'];
        if (hasKoTap) imgClasses.push(paged ? 'has-ko' : 'tappable');
        html += `
          <div class="${imgClasses.join(' ')}" data-idx="${idx}">
            <div class="chapter-img-frame" data-img-idx="${idx}">
              <img class="chapter-img" src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt || captionText || '章節插圖')}" loading="eager" decoding="async" />
              <span class="chapter-img-zoom-hint">點擊放大</span>
            </div>
            ${captionText ? `<div class="chapter-img-caption">${renderRichText(captionText)}${inlineKoBtn}</div>` : (inlineKoBtn ? `<div class="chapter-img-caption">${inlineKoBtn}</div>` : '')}
            ${p.ko && mode !== 'zh-only' ? `<div class="para-ko ${showKo ? '' : 'hidden'}">${renderRichText(p.ko)}</div>` : ''}
          </div>
        `;
        return;
      }

      const classes = ['para-block'];
      if (hasKoTap) {
        classes.push(paged ? 'has-ko' : 'tappable');
      }
      if (bType === 'box') classes.push('block-box');
      if (bType === 'divider') classes.push('block-divider');
      if (p.align === 'right') classes.push('align-right');
      if (p.align === 'center') classes.push('align-center');
      if (p.italic) classes.push('is-italic');
      if (p.bold) classes.push('is-bold');

      const blockNotes = Array.isArray(p.notes) ? p.notes : [];
      const blockNotesBtnHtml = blockNotes
        .filter((nt) => nt && nt.text)
        .map(
          (nt) =>
            `<button class="rt-note-btn" type="button" data-note-term="${escapeHtml(nt.term || '')}" data-note-text="${escapeHtml(nt.text)}" aria-label="查看翻譯註解">註</button>`
        )
        .join('');

      html += `
        <div class="${classes.join(' ')}" data-idx="${idx}">
          <div class="para-zh">${renderRichText(p.zh || p.ko)}${blockNotesBtnHtml}${inlineKoBtn}</div>
          ${p.ko && mode !== 'zh-only' ? `<div class="para-ko ${showKo ? '' : 'hidden'}">${renderRichText(p.ko)}</div>` : ''}
        </div>
      `;
    });

    const chapterNotes = Array.isArray(activeChapter.notes) ? activeChapter.notes.filter((nt) => nt && nt.text) : [];
    if (chapterNotes.length > 0) {
      html += `
        <aside class="chapter-notes-card" aria-label="本章翻譯註解">
          <div class="chapter-notes-title">翻譯註解</div>
          <ul class="chapter-notes-list">
            ${chapterNotes
              .map((nt) => `<li>${nt.term ? `<strong>${escapeHtml(nt.term)}：</strong>` : ''}${escapeHtml(nt.text)}</li>`)
              .join('')}
          </ul>
        </aside>
      `;
    }

    if (paged) {
      html += '<span id="reader-end-sentinel" aria-hidden="true"></span>';
    }

    el.readerContent.innerHTML = html;

    el.readerContent.querySelectorAll('.rt-note-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openNotePopover(btn.dataset.noteTerm || '', btn.dataset.noteText || '');
      });
    });

    el.readerContent.querySelectorAll('.chapter-img-frame').forEach((frame) => {
      frame.addEventListener('click', (e) => {
        e.stopPropagation();
        const bIdx = Number(frame.dataset.imgIdx);
        const blk = activeChapter?.paragraphs?.[bIdx];
        if (blk) openImageLightbox(blk);
      });
    });

    if (paged) {
      el.readerContent.querySelectorAll('.chapter-img').forEach((imgEl) => {
        if (!imgEl.complete) {
          imgEl.addEventListener('load', () => {
            recalcPagination({ preserveRatio: true, animate: false });
          }, { once: true });
        }
      });
    }

    if (mode === 'tap') {
      if (paged) {
        el.readerContent.querySelectorAll('.para-ko-btn').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const block = btn.closest('.para-block');
            const koEl = block?.querySelector('.para-ko');
            if (koEl) {
              const hiddenNow = koEl.classList.toggle('hidden');
              btn.classList.toggle('active', !hiddenNow);
              recalcPagination({ preserveRatio: true, animate: false });
            }
          });
        });
      } else {
        el.readerContent.querySelectorAll('.para-block.tappable').forEach((block) => {
          block.addEventListener('click', (e) => {
            e.stopPropagation();
            const koEl = block.querySelector('.para-ko');
            if (koEl) koEl.classList.toggle('hidden');
          });
        });
      }
    }

    const idx = chaptersMeta.findIndex((c) => c.key === activeChapter.key);
    const hasPrev = idx > 0;
    const hasNext = idx >= 0 && idx < chaptersMeta.length - 1;

    el.readerFooterNav.classList.toggle('hidden', paged);
    el.btnPrevChapter.disabled = !hasPrev;
    el.btnNextChapter.disabled = !hasNext;
    el.mobPrevChapter.disabled = !hasPrev;
    el.mobNextChapter.disabled = !hasNext;
    el.readerProgress.textContent = idx >= 0 ? `第 ${idx + 1} / ${chaptersMeta.length} 話` : '';
  }

  async function refreshStorageStatus() {
    const st = await ReaderDB.getStorageStatus();
    if (st.persisted === true) {
      el.storageStatusPill.textContent = '持久儲存';
      el.storageStatusPill.classList.add('ready');
    } else if (st.persisted === false) {
      el.storageStatusPill.textContent = '標準儲存';
      el.storageStatusPill.classList.remove('ready');
    } else {
      el.storageStatusPill.textContent = 'IndexedDB';
      el.storageStatusPill.classList.remove('ready');
    }
    const downloadedCount = libraryOverview.length
      ? libraryOverview.filter((it) => (it.chapterCount || 0) > 0).length
      : novels.filter((n) => !n.offloaded).length;
    el.storageUsageText.textContent = `${downloadedCount ? `已下載 ${downloadedCount} 部` : '空白書庫'} · ${formatBytes(st.usageBytes)}`;
  }

  function setCloudEditorExpanded(expanded) {
    if (!el.cloudSyncEditor) return;
    el.cloudSyncEditor.classList.toggle('hidden', !expanded);
    if (el.btnToggleCloudEdit) {
      el.btnToggleCloudEdit.textContent = expanded ? '收合' : '編輯';
      el.btnToggleCloudEdit.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    }
  }

  function renderHiddenBooksSettings() {
    if (!el.hiddenBooksSection) return;
    const hasHidden = hiddenBooks.length > 0;
    el.hiddenBooksSection.classList.toggle('hidden', !hasHidden);
    if (el.hiddenBooksCount) el.hiddenBooksCount.textContent = String(hiddenBooks.length);
    if (!el.hiddenBooksList) return;
    if (!hasHidden) {
      el.hiddenBooksList.innerHTML = '';
      el.hiddenBooksPanel?.classList.add('hidden');
      if (el.btnToggleHiddenBooks) {
        el.btnToggleHiddenBooks.textContent = '管理';
        el.btnToggleHiddenBooks.setAttribute('aria-expanded', 'false');
      }
      el.hiddenBooksFooter?.classList.add('hidden');
      return;
    }
    el.hiddenBooksList.innerHTML = hiddenBooks
      .map(
        (entry) => `
        <li class="hidden-book-item">
          <span class="hidden-book-title">${escapeHtml(entry.title)}</span>
          <span class="media-pill ${entry.mediaType === 'webtoon' ? 'is-webtoon' : ''}">${entry.mediaType === 'webtoon' ? '條漫' : '小說'}</span>
          <button class="btn btn-sm btn-secondary" type="button" data-unhide-id="${escapeHtml(entry.id)}">恢復顯示</button>
        </li>
      `
      )
      .join('');
    el.hiddenBooksList.querySelectorAll('[data-unhide-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        unhideBookById(btn.dataset.unhideId);
      });
    });
    el.hiddenBooksFooter?.classList.toggle('hidden', hiddenBooks.length < 2);
  }

  function openMergeNovelModal() {
    if (!activeNovel && novels.length > 0) {
      activeNovel = novels[0];
    }
    if (!activeNovel || novels.length < 2) {
      showToast('書庫至少需要 2 部作品才能合併');
      return;
    }
    el.mergeSourceTitle.textContent = activeNovel.title;
    el.mergeTargetSelect.innerHTML = '';
    novels
      .filter((n) => n.id !== activeNovel.id)
      .forEach((n) => {
        const opt = document.createElement('option');
        opt.value = n.id;
        opt.textContent = n.title;
        el.mergeTargetSelect.appendChild(opt);
      });
    el.mergeNovelModal.classList.remove('hidden');
  }

  async function openSettingsModal() {
    el.settingGasUrl.value = cloudSyncSettings.gasUrl || '';
    if (el.settingGasToken) el.settingGasToken.value = cloudSyncSettings.token || '';
    const isConfigured = Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token);
    setCloudEditorExpanded(!isConfigured);
    el.hiddenBooksPanel?.classList.add('hidden');
    if (el.btnToggleHiddenBooks) {
      el.btnToggleHiddenBooks.textContent = '管理';
      el.btnToggleHiddenBooks.setAttribute('aria-expanded', 'false');
    }
    renderHiddenBooksSettings();
    const [, manifestList] = await Promise.all([refreshStorageStatus(), ReaderDB.listSyncManifest()]);
    if (el.cloudSyncMetaText) {
      el.cloudSyncMetaText.textContent = `已記錄 ${manifestList.length} 檔`;
    }
    el.settingsModal.classList.remove('hidden');
  }

  function copyToClipboard(text, successMsg) {
    const value = String(text || '');
    if (!value) return;
    const msg = successMsg || `已複製：${value}`;
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(msg);
      } catch {
        showToast('複製失敗，請手動選取文字');
      }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(() => showToast(msg)).catch(fallback);
    } else {
      fallback();
    }
  }

  function matchesTrackerFilter(n, filter, wfOverrides = null) {
    if (filter === 'free') return Boolean(ReaderSync.resolveWaitfreeState(n, wfOverrides).isReady);
    if (filter === 'update') return Boolean(n.hasUpdate);
    if (filter === 'missing') return (n.missingCount || 0) > 0;
    if (filter === 'untranslated') return (n.untranslatedCount || 0) > 0;
    return true;
  }

  function buildMissingDetailHtml(n) {
    const unit = escapeHtml(n.unit || '話');
    const isVol = n.numberingMode === 'volume_episode';
    const blocks = [];

    if (isVol && n.volumeSummary && Array.isArray(n.volumeSummary.volumes)) {
      const volsWithMissing = n.volumeSummary.volumes.filter((v) => (v.missingCount || 0) > 0);
      volsWithMissing.forEach((v) => {
        const ranges = Array.isArray(v.missingRanges) ? v.missingRanges : [];
        const chips = [];
        const useIndividual = (v.missingCount || 0) <= 60;
        ranges.forEach((r) => {
          if (useIndividual) {
            for (let i = r.start; i <= r.end; i++) {
              chips.push(`<span class="tracker-missing-chip">${i}${unit}</span>`);
            }
          } else {
            const label = r.start === r.end ? `${r.start}${unit}` : `${r.start}–${r.end}${unit}`;
            chips.push(`<span class="tracker-missing-chip">${label}</span>`);
          }
        });
        blocks.push(`
          <div class="tracker-missing-group">
            <div class="tracker-missing-group-title">第 ${v.volume} 卷缺 ${v.missingCount} ${unit}（${escapeHtml(v.missingText || '')}）</div>
            <div class="tracker-missing-chips">${chips.join('')}</div>
          </div>
        `);
      });
    } else {
      const ranges = Array.isArray(n.missingRanges) ? n.missingRanges : [];
      const chips = [];
      const useIndividual = (n.missingCount || 0) <= 80;
      ranges.forEach((r) => {
        if (useIndividual) {
          for (let i = r.start; i <= r.end; i++) {
            chips.push(`<span class="tracker-missing-chip">${i}</span>`);
          }
        } else {
          const label = r.start === r.end ? `${r.start}${unit}` : `${r.start}–${r.end}${unit}`;
          chips.push(`<span class="tracker-missing-chip">${label}</span>`);
        }
      });
      if (chips.length) {
        blocks.push(`
          <div class="tracker-missing-group">
            <div class="tracker-missing-group-title">缺漏區間明細（共 ${n.missingCount} ${unit}）</div>
            <div class="tracker-missing-chips">${chips.join('')}</div>
          </div>
        `);
      }
    }

    return `
      <div class="tracker-missing-detail hidden">
        ${blocks.join('') || `<div class="hint">${escapeHtml(n.missingText || '')}</div>`}
        <div class="tracker-missing-detail-foot">
          <button class="btn btn-sm btn-secondary" type="button" data-copy-text="${escapeHtml(n.missingText || '')}">
            ${iconSvg('copy', 'ui-ico-sm')}
            <span>複製完整缺話範圍</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderTrackerTab() {
    if (!el.trackerNovelList || !el.trackerMetaText) return;

    const data = ReaderSync.loadTrackerStatus();
    if (!data || !Array.isArray(data.novels)) {
      if (el.trackerFilters) {
        el.trackerFilters.classList.add('hidden');
        el.trackerFilters.innerHTML = '';
      }
      el.trackerMetaText.textContent =
        '尚未同步本機掃描結果。請先於設定中填入雲端同步（GAS）資訊，並在電腦產生狀態檔後點右上角「同步追更狀態」。';
      el.trackerNovelList.innerHTML = `
        <div class="card tracker-empty-card">
          <div class="empty-icon">${iconSvg('chart', 'ui-ico-xl')}</div>
          <p class="hint" style="margin-top: 8px;">目前本機沒有追更狀態快取。點擊上方「同步追更狀態」即可快速讀取最新掃描結果。</p>
        </div>
      `;
      return;
    }

    const s = data.summary || {};
    const allNovels = data.novels;
    const wfOverrides = ReaderSync.loadWaitfreeOverrides();
    const freeReadyCount = allNovels.filter((n) => ReaderSync.resolveWaitfreeState(n, wfOverrides).isReady).length;
    const hasAnyWaitfree = allNovels.some((n) => ReaderSync.resolveWaitfreeState(n, wfOverrides).supported);
    const updateWorkCount = allNovels.filter((n) => n.hasUpdate).length;
    const missingWorkCount = allNovels.filter((n) => (n.missingCount || 0) > 0).length;
    const untransWorkCount = allNovels.filter((n) => (n.untranslatedCount || 0) > 0).length;
    const modeNote = data.webChecked ? '已核對線上最新' : '離線掃描模式';
    const cdpNote = data.cdpChecked ? '・已含個人等待免費倒數' : '';
    el.trackerMetaText.textContent = `最後掃描：${data.generatedAtLabel || '未知'}（${modeNote}${cdpNote}）`;

    if (el.trackerFilters) {
      el.trackerFilters.classList.remove('hidden');
      const filterDefs = [
        { id: 'all', label: '全部', count: allNovels.length, tone: '', dot: '' },
        ...(hasAnyWaitfree
          ? [{
              id: 'free',
              label: '可免費',
              count: freeReadyCount,
              tone: freeReadyCount > 0 ? 'is-ok' : '',
              dot: freeReadyCount > 0 ? 'is-ok' : ''
            }]
          : []),
        {
          id: 'update',
          label: '有新話',
          count: s.totalNewEpisodes ? `+${Number(s.totalNewEpisodes)}` : updateWorkCount,
          tone: updateWorkCount > 0 ? 'is-primary' : '',
          dot: updateWorkCount > 0 ? 'is-primary' : ''
        },
        {
          id: 'missing',
          label: '有缺話',
          count: s.totalMissing ? Number(s.totalMissing) : missingWorkCount,
          tone: missingWorkCount > 0 ? 'is-danger' : '',
          dot: missingWorkCount > 0 ? 'is-danger' : ''
        },
        {
          id: 'untranslated',
          label: '待翻譯',
          count: s.totalUntranslated ? Number(s.totalUntranslated) : untransWorkCount,
          tone: untransWorkCount > 0 ? 'is-warn' : '',
          dot: untransWorkCount > 0 ? 'is-warn' : ''
        }
      ];
      el.trackerFilters.innerHTML = filterDefs
        .map(
          (f) => `
          <button class="tracker-filter-btn ${trackerFilter === f.id ? 'active' : ''} ${f.tone}" type="button" data-tracker-filter="${f.id}">
            ${f.dot ? `<span class="status-dot ${f.dot}"></span>` : ''}
            <span>${f.label}</span>
            <span class="tracker-filter-count">${f.count}</span>
          </button>
        `
        )
        .join('');
      el.trackerFilters.querySelectorAll('[data-tracker-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          trackerFilter = btn.dataset.trackerFilter || 'all';
          renderTrackerTab();
        });
      });
    }

    const filtered = allNovels.filter((n) => matchesTrackerFilter(n, trackerFilter, wfOverrides));
    el.trackerNovelList.innerHTML = '';

    if (!filtered.length) {
      el.trackerNovelList.innerHTML = `
        <div class="card tracker-empty-card">
          <p class="hint">目前篩選條件下沒有符合的作品。</p>
        </div>
      `;
      return;
    }

    filtered.forEach((n) => {
      const card = document.createElement('article');
      card.className = 'card tracker-novel-card';
      const isVol = n.numberingMode === 'volume_episode';
      const unit = String(n.unit || '話');
      const remote = n.remote || {};

      const badgesHtml = (Array.isArray(n.badges) ? n.badges : [])
        .map((b) => `<span class="tracker-badge ${escapeHtml(b.type || 'ok')}">${escapeHtml(b.text || '')}</span>`)
        .join('');

      const subParts = [];
      if (n.koTitle) subParts.push(escapeHtml(n.koTitle));
      if (Array.isArray(n.folders) && n.folders.length) {
        subParts.push(`資料夾：${n.folders.map((f) => escapeHtml(f)).join(' / ')}`);
      }

      const remoteParts = [];
      if (remote.latestLabel) remoteParts.push(String(remote.latestLabel));
      if (remote.onIssue) remoteParts.push(String(remote.onIssue));
      const remoteDisplay = remoteParts.length
        ? `${remoteParts.join(' · ')}${remote.cached ? '（快取）' : ''}`
        : remote.error
          ? '未取得'
          : '—';

      const maxCapDisplay = n.maxCapturedLabel || `第 ${Number(n.maxCaptured || 0)} ${unit}`;
      const jsonDisplay = isVol
        ? `${Number(n.jsonCount || 0)} ${unit}${n.maxJsonLabel ? `（至 ${n.maxJsonLabel}）` : ''}`
        : `${Number(n.jsonCount || 0)} ${unit}（最高 ${Number(n.maxJson || 0)}）`;
      const pdfDisplay = isVol
        ? `${Number(n.pdfCount || 0)} 份${n.maxPdfLabel ? `（至 ${n.maxPdfLabel}）` : ''}`
        : `${Number(n.pdfCount || 0)} 份（最高 ${Number(n.maxPdf || 0)}）`;

      const alerts = [];
      if (n.hasUpdate && typeof remote.latestEpisode === 'number') {
        const startNew = Number(n.maxCaptured || 0) + 1;
        const endNew = remote.latestEpisode;
        const rangeStr = startNew === endNew ? `${startNew}` : `${startNew}-${endNew}`;
        alerts.push(`
          <div class="tracker-alert update">
            <div class="tracker-alert-main">
              <strong>有新話更新：</strong>線上最新第 ${endNew} ${escapeHtml(unit)}（未抓 ${Number(n.newEpisodesCount || 0)} ${escapeHtml(unit)}：${startNew}–${endNew}）
            </div>
            <div class="tracker-alert-actions">
              <button class="btn btn-sm btn-secondary" type="button" data-copy-text="${escapeHtml(rangeStr)}">
                ${iconSvg('copy', 'ui-ico-sm')}
                <span>複製新話</span>
              </button>
            </div>
          </div>
        `);
      }

      if ((n.missingCount || 0) > 0) {
        alerts.push(`
          <div class="tracker-alert missing tracker-alert-missing">
            <div class="tracker-alert-row">
              <div class="tracker-alert-main">
                <strong>中間缺話（共 ${Number(n.missingCount)} ${escapeHtml(unit)}）：</strong>${escapeHtml(n.missingText || '')}
              </div>
              <div class="tracker-alert-actions">
                <button class="btn btn-sm btn-secondary" type="button" data-copy-text="${escapeHtml(n.missingText || '')}">
                  ${iconSvg('copy', 'ui-ico-sm')}
                  <span>複製缺話</span>
                </button>
                <button class="btn btn-sm btn-secondary" type="button" data-toggle-missing aria-expanded="false">
                  ${iconSvg('chevronDown', 'ui-ico-sm tracker-chevron')}
                  <span>缺話詳情</span>
                </button>
              </div>
            </div>
            ${buildMissingDetailHtml(n)}
          </div>
        `);
      }

      if ((n.untranslatedCount || 0) > 0) {
        alerts.push(`
          <div class="tracker-alert untranslated">
            <div class="tracker-alert-main">
              <strong>已抓 PDF 待翻譯（共 ${Number(n.untranslatedCount)} ${escapeHtml(unit)}）：</strong>${escapeHtml(n.untranslatedText || '')}
            </div>
          </div>
        `);
      }

      if (isVol && remote.totalVolumes) {
        alerts.push(`
          <div class="tracker-alert info">
            <div class="tracker-alert-main">
              <strong>單行本分卷進度：</strong>本機至「${escapeHtml(maxCapDisplay)}」（共 ${Number(n.capturedCount || 0)} ${escapeHtml(unit)}）· 線上${escapeHtml(remote.latestLabel || `共 ${remote.totalVolumes} 卷`)}
            </div>
          </div>
        `);
      }

      if (Array.isArray(n.smallPdfs) && n.smallPdfs.length > 0) {
        const listTxt = n.smallPdfs.map((sp) => `${escapeHtml(sp.label)}${escapeHtml(unit)} (${sp.sizeKB} KB)`).join('、');
        alerts.push(`
          <div class="tracker-alert info">
            <div class="tracker-alert-main">
              <strong>過小 PDF 提醒：</strong>${listTxt}
            </div>
          </div>
        `);
      }

      if (n.hasSplitFolders && Array.isArray(n.folders) && n.folders.length > 1) {
        alerts.push(`
          <div class="tracker-alert info">
            <div class="tracker-alert-main">
              <strong>資料夾合併掃描：</strong>${n.folders.map((f) => escapeHtml(f)).join(' ＋ ')}
            </div>
          </div>
        `);
      }

      if (n.note) {
        alerts.push(`<div class="tracker-alert info"><div class="tracker-alert-main">${escapeHtml(n.note)}</div></div>`);
      }

      const safeUrl = typeof remote.url === 'string' && /^https?:\/\//i.test(remote.url) ? remote.url : '';
      const footMeta = [`最近異動：${n.lastFileModified || '—'}`];
      if (remote.lastUpdated) footMeta.push(`線上更新：${remote.lastUpdated}`);

      const wf = ReaderSync.resolveWaitfreeState(n, wfOverrides);
      let waitfreeBarHtml = '';
      if (wf.supported) {
        const barCls = wf.isReady ? 'is-ready' : wf.hasTimer ? 'is-counting' : 'is-idle';
        const chips = [];
        if (wf.periodLabel) chips.push(`<span class="tracker-waitfree-chip">${escapeHtml(wf.periodLabel)}</span>`);
        if (wf.ownTickets > 0) chips.push(`<span class="tracker-waitfree-chip">自有券 ${wf.ownTickets} 張</span>`);
        if (wf.rentalTickets > 0) chips.push(`<span class="tracker-waitfree-chip">租借券 ${wf.rentalTickets} 張</span>`);
        if (wf.isManualOverride) chips.push('<span class="tracker-waitfree-chip">手動</span>');
        else if (wf.isCached) chips.push('<span class="tracker-waitfree-chip">快取</span>');

        const mainTxt = wf.isReady
          ? '<span class="status-dot is-ok"></span><strong>可免費閱讀</strong>'
          : wf.hasTimer
            ? `<span class="status-dot is-muted"></span><strong>${escapeHtml(wf.countdownText)}</strong>${wf.nextFreeTimeLabel ? `（預計 ${escapeHtml(wf.nextFreeTimeLabel)}）` : ''}`
            : `等待免費（${escapeHtml(wf.periodLabel)}）· 點右側開始倒數`;

        waitfreeBarHtml = `
          <div class="tracker-waitfree-bar ${barCls}" data-wf-role="bar" data-wf-novel-id="${escapeHtml(n.id)}">
            <div class="tracker-waitfree-main">
              <span data-wf-role="text">${mainTxt}</span>
              ${chips.join('')}
            </div>
            <div class="tracker-waitfree-actions">
              <button class="btn btn-sm btn-secondary" type="button" data-reset-waitfree="${escapeHtml(n.id)}" data-period="${wf.periodMinutes || 1440}">剛用完免費券</button>
              ${wf.isManualOverride ? `<button class="btn btn-sm btn-ghost" type="button" data-clear-waitfree="${escapeHtml(n.id)}">恢復雲端</button>` : ''}
            </div>
          </div>
        `;
      }

      const matchingLibItem = (libraryOverview || []).find((item) => findMatchingTrackerNovel(item, [n]) && item.chapterCount > 0) || null;
      const trackerCover = resolveOfficialCover(n) || n.cover || '';
      const coverThumbHtml =
        trackerCover && isSafeImageSrc(trackerCover)
          ? `<img class="tracker-card-cover" src="${escapeHtml(trackerCover)}" alt="${escapeHtml(n.title || '')}" loading="lazy" decoding="async" />`
          : '';

      card.innerHTML = `
        <div class="tracker-card-top">
          <div class="tracker-card-lead">
            ${coverThumbHtml}
            <div class="tracker-card-head">
              <h3 class="tracker-card-title">${n.mediaType === 'webtoon' ? '<span class="media-pill is-webtoon" style="margin-right:6px;vertical-align:middle;">條漫</span>' : ''}${escapeHtml(n.title || '')}</h3>
              ${subParts.length ? `<div class="tracker-card-sub">${subParts.join(' · ')}</div>` : ''}
            </div>
          </div>
        </div>

        ${waitfreeBarHtml}

        <div class="tracker-metrics">
          <div class="tracker-metric">
            <div class="tracker-metric-k">最高已抓到</div>
            <div class="tracker-metric-v">${escapeHtml(maxCapDisplay)}</div>
          </div>
          <div class="tracker-metric">
            <div class="tracker-metric-k">已翻 JSON</div>
            <div class="tracker-metric-v">${escapeHtml(jsonDisplay)}</div>
          </div>
          <div class="tracker-metric">
            <div class="tracker-metric-k">本機 PDF</div>
            <div class="tracker-metric-v">${escapeHtml(pdfDisplay)}</div>
          </div>
          <div class="tracker-metric">
            <div class="tracker-metric-k">${isVol ? '線上單行本' : '線上最新'}</div>
            <div class="tracker-metric-v">${escapeHtml(remoteDisplay)}</div>
          </div>
        </div>

        ${alerts.length ? `<div class="tracker-alerts">${alerts.join('')}</div>` : ''}

        <div class="tracker-card-foot">
          <span class="tracker-foot-meta">${escapeHtml(footMeta.join(' · '))}</span>
          <div class="tracker-card-actions-inline">
            ${
              matchingLibItem
                ? `<button class="btn btn-sm btn-primary" type="button" data-open-lib-novel="${escapeHtml(matchingLibItem.novel.id)}">${iconSvg('book', 'ui-ico-sm')}<span>開啟閱讀</span></button>`
                : ''
            }
            ${
              safeUrl
                ? `<a class="btn btn-sm btn-secondary tracker-ext-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${iconSvg('externalLink', 'ui-ico-sm')}<span>前往作品頁</span></a>`
                : ''
            }
          </div>
        </div>
      `;

      card.querySelectorAll('[data-open-lib-novel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await saveCurrentScrollNow();
          await loadNovelContext(btn.dataset.openLibNovel);
          switchTab('reader', { immersive: true, skipPaginationRecalc: true });
          if (activeChapter) restoreScrollForChapter(activeChapter.key);
        });
      });

      card.querySelectorAll('[data-reset-waitfree]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nid = btn.dataset.resetWaitfree;
          const period = Number(btn.dataset.period) || 1440;
          ReaderSync.saveWaitfreeOverride(nid, period);
          const lbl = period % 60 === 0 ? `${period / 60} 小時` : `${period} 分鐘`;
          renderTrackerTab();
          renderLibraryTab();
          showToast(`已重設倒數（${lbl}後免費）`);
        });
      });

      card.querySelectorAll('[data-clear-waitfree]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nid = btn.dataset.clearWaitfree;
          ReaderSync.clearWaitfreeOverride(nid);
          renderTrackerTab();
          renderLibraryTab();
          showToast('已恢復雲端倒數狀態');
        });
      });

      card.querySelectorAll('[data-copy-text]').forEach((btn) => {
        btn.addEventListener('click', () => {
          copyToClipboard(btn.dataset.copyText, `已複製：${btn.dataset.copyText}`);
        });
      });

      card.querySelectorAll('[data-toggle-missing]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const box = btn.closest('.tracker-alert-missing');
          const detail = box?.querySelector('.tracker-missing-detail');
          if (!detail) return;
          const isHidden = detail.classList.toggle('hidden');
          btn.setAttribute('aria-expanded', String(!isHidden));
          btn.classList.toggle('is-open', !isHidden);
          const lbl = btn.querySelector('span');
          if (lbl) lbl.textContent = isHidden ? '缺話詳情' : '收合詳情';
        });
      });

      el.trackerNovelList.appendChild(card);
    });
  }

  function setSyncBanner(visible, text = '') {
    if (!el.cloudSyncBanner) return;
    el.cloudSyncBanner.classList.toggle('hidden', !visible);
    if (text && el.cloudSyncBannerText) {
      el.cloudSyncBannerText.textContent = text;
    }
  }

  async function syncTrackerOnlyAction() {
    if (trackerSyncRunning || cloudSyncRunning) return;
    const gasUrl = String(cloudSyncSettings.gasUrl || '').trim();
    const token = String(cloudSyncSettings.token || '').trim();
    if (!gasUrl || !token) {
      showToast('請先設定 GAS Web App 網址與存取密鑰（Token）');
      await openSettingsModal();
      if (!gasUrl) el.settingGasUrl.focus();
      else el.settingGasToken?.focus();
      return;
    }

    trackerSyncRunning = true;
    const btn = el.btnSyncTracker;
    if (btn) btn.disabled = true;
    setSyncBanner(true, '正在同步追更狀態…');

    try {
      await ReaderSync.fetchTrackerStatusOnly({ gasUrl, token });
      renderTrackerTab();
      renderLibraryTab();
      showToast('已更新追更儀表板狀態');
    } catch (err) {
      showToast(`同步追更失敗：${err.message}`, 4500);
    } finally {
      trackerSyncRunning = false;
      if (btn) btn.disabled = false;
      if (!cloudSyncRunning) setSyncBanner(false);
    }
  }

  function setCloudSyncBusy(busy, bannerText = '') {
    cloudSyncRunning = busy;
    if (el.btnCloudSync) {
      el.btnCloudSync.disabled = busy;
      el.btnCloudSync.classList.toggle('is-syncing', busy);
    }
    if (el.btnForceCloudSync) {
      el.btnForceCloudSync.disabled = busy;
    }
    setSyncBanner(busy, bannerText);
  }

  async function refreshCloudCatalogAction({ force = false, silent = false } = {}) {
    if (cloudSyncRunning) return false;
    const gasUrl = String(cloudSyncSettings.gasUrl || '').trim();
    const token = String(cloudSyncSettings.token || '').trim();
    if (!gasUrl || !token) {
      if (!silent) {
        showToast('請先設定 GAS Web App 網址與存取密鑰（Token）');
        await openSettingsModal();
        if (!gasUrl) el.settingGasUrl.focus();
        else el.settingGasToken?.focus();
      }
      return false;
    }

    setCloudSyncBusy(true, force ? '強制刷新雲端書架中…' : '正在刷新雲端書架…');
    try {
      const res = await ReaderSync.refreshCloudCatalog({
        gasUrl,
        token,
        force,
        db: ReaderDB,
        onProgress: (prog) => {
          if (el.cloudSyncBannerText && prog?.message) {
            el.cloudSyncBannerText.textContent = prog.message;
          }
        }
      });
      cloudCatalog = res.catalog || { scannedAt: Date.now(), files: [] };
      await reconcileLocalNovelTitlesWithOfficial();
      await refreshLibraryOverview();
      renderTrackerTab();

      if (!el.settingsModal.classList.contains('hidden') && el.cloudSyncMetaText) {
        el.cloudSyncMetaText.textContent = `已記錄 ${localManifestCache.length} 檔`;
      }

      if (!silent) {
        const books = getUnifiedBooks();
        const cloudNewCount = books.filter((b) => !b.isDownloaded && b.pendingFiles.length > 0).length;
        const updateCount = books.filter((b) => b.isDownloaded && b.pendingFiles.length > 0).length;
        const parts = ['已刷新書架'];
        if (res.trackerUpdated) parts.push('已更新封面與追更');
        if (cloudNewCount) parts.push(`雲端未載 ${cloudNewCount} 部`);
        if (updateCount) parts.push(`${updateCount} 部有新話`);
        showToast(parts.join('・'), 3600);
      }
      return true;
    } catch (err) {
      if (!silent) {
        showToast(`刷新書架失敗：${err.message}`, 4500);
      }
      return false;
    } finally {
      setCloudSyncBusy(false);
    }
  }

  async function downloadCloudBookAction(book) {
    if (!book || !book.bookKey) return;
    if (downloadingBookKeys.has(book.bookKey)) return;

    const gasUrl = String(cloudSyncSettings.gasUrl || '').trim();
    const token = String(cloudSyncSettings.token || '').trim();
    if (!gasUrl || !token) {
      showToast('請先設定 GAS Web App 網址與存取密鑰（Token）');
      await openSettingsModal();
      return;
    }

    const files = Array.isArray(book.pendingFiles) && book.pendingFiles.length ? book.pendingFiles : book.cloudFiles;
    if (!files || !files.length) {
      showToast('目前沒有可下載的雲端檔案');
      return;
    }

    downloadingBookKeys.add(book.bookKey);
    downloadingProgress.set(book.bookKey, `準備下載…`);
    setSyncBanner(true, `準備下載《${book.title}》…`);
    renderLibraryTab();

    try {
      await saveCurrentScrollNow();
      const res = await ReaderSync.downloadCloudBook({
        gasUrl,
        token,
        files,
        force: !book.isDownloaded,
        db: ReaderDB,
        bookHint: {
          bookKey: book.bookKey,
          novelId: book.isLocal ? book.novelId : book.trackerNovel?.id || null,
          title: book.title,
          aliases: book.aliases,
          mediaType: book.mediaType,
          cover: resolveOfficialCover(book) || book.cover || ''
        },
        onProgress: (prog) => {
          const msg = prog?.message || '下載中…';
          downloadingProgress.set(book.bookKey, msg);
          if (el.cloudSyncBannerText) {
            el.cloudSyncBannerText.textContent = `《${book.title}》${msg}`;
          }
          const escKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(book.bookKey) : book.bookKey.replace(/"/g, '\\"');
          const btn = el.libraryGrid?.querySelector(`[data-dl-book="${escKey}"]`);
          if (btn) btn.textContent = msg;
        }
      });

      const keepActiveId = activeNovel?.id || res.primaryNovelId;
      await reconcileLocalNovelTitlesWithOfficial();
      await loadNovelContext(keepActiveId, activeNovel?.id === keepActiveId ? activeChapter?.key || null : null);
      renderTrackerTab();

      const delta = (res.addedChapters || 0) + (res.updatedChapters || 0);
      if (res.failedCount > 0) {
        showToast(`《${book.title}》已下載部分內容（+${delta} 話，${res.failedCount} 檔失敗可再點續傳）`, 4500);
      } else if (delta > 0) {
        showToast(`《${book.title}》下載完成（+${delta} 話）`, 3500);
      } else {
        showToast(`《${book.title}》已是最新版本`, 3000);
      }
    } catch (err) {
      showToast(`下載《${book.title}》失敗：${err.message}`, 4500);
    } finally {
      downloadingBookKeys.delete(book.bookKey);
      downloadingProgress.delete(book.bookKey);
      if (downloadingBookKeys.size === 0 && !cloudSyncRunning && !trackerSyncRunning) {
        setSyncBanner(false);
      }
      renderLibraryTab();
    }
  }

  async function runCloudSyncAction({ force = false } = {}) {
    return refreshCloudCatalogAction({ force });
  }

  function showImportSummary(stats) {
    el.importSummaryBody.innerHTML = `
      <div class="summary-stat">
        <div class="summary-stat-val">+${stats.addedChapters}</div>
        <div class="summary-stat-lbl">新增章節（話）</div>
      </div>
      <div class="summary-stat">
        <div class="summary-stat-val">${stats.updatedChapters}</div>
        <div class="summary-stat-lbl">更新章節（話）</div>
      </div>
      <div class="summary-stat">
        <div class="summary-stat-val">${stats.skippedChapters}</div>
        <div class="summary-stat-lbl">未變動略過（話）</div>
      </div>
      <div class="summary-stat">
        <div class="summary-stat-val">+${stats.addedTerms} / ↻${stats.updatedTerms}</div>
        <div class="summary-stat-lbl">詞彙新增／更新（筆）</div>
      </div>
    `;
    el.importSummaryModal.classList.remove('hidden');
  }

  function downloadJsonFile(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function goRelativeChapter(delta) {
    if (!activeNovel || !activeChapter || !chaptersMeta.length) return;
    const idx = chaptersMeta.findIndex((c) => c.key === activeChapter.key);
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= chaptersMeta.length) return;
    await openChapterByKey(chaptersMeta[targetIdx].key);
  }

  async function addCurrentBookmark() {
    if (!activeNovel || !activeChapter) {
      showToast('請先開啟要標記的章節');
      return;
    }
    const blocks = Array.from(el.readerContent.querySelectorAll('.para-block[data-idx]'));
    let chosenIdx = 0;
    let snippet = '';

    if (isPagedMode()) {
      const trackRect = el.readerPagerTrack.getBoundingClientRect();
      for (const block of blocks) {
        const rect = block.getBoundingClientRect();
        if (rect.right > trackRect.left + 8 && rect.left < trackRect.right - 8 && rect.bottom > trackRect.top + 8) {
          chosenIdx = Number(block.dataset.idx) || 0;
          snippet = (block.querySelector('.para-zh')?.textContent || '').trim();
          break;
        }
      }
    } else {
      const scrollerTop = el.tabReader.getBoundingClientRect().top;
      for (const block of blocks) {
        const rect = block.getBoundingClientRect();
        if (rect.bottom >= scrollerTop + 20) {
          chosenIdx = Number(block.dataset.idx) || 0;
          snippet = (block.querySelector('.para-zh')?.textContent || '').trim();
          break;
        }
      }
    }

    const percent = computeCurrentScrollPercent();
    if (isWebtoonContext()) {
      snippet = `條漫進度 ${Math.round(percent * 100)}%`;
    }
    await ReaderDB.addBookmark(activeNovel.id, {
      chapterKey: activeChapter.key,
      chapterTitle: activeChapter.title,
      paragraphIdx: chosenIdx,
      scrollPercent: percent,
      snippet: snippet || activeChapter.title
    });
    activeProgress = await ReaderDB.getProgress(activeNovel.id);
    renderSidebar();
    showToast('已加入書籤！可在「目錄 → 書籤」查看');
  }

  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('.drawer-subtab').forEach((btn) => {
      btn.addEventListener('click', () => switchDrawerTab(btn.dataset.drawerTab));
    });

    document.getElementById('btn-toggle-sidebar').addEventListener('click', toggleDrawer);
    el.drawerBackdrop.addEventListener('click', closeDrawer);
    document.getElementById('mob-open-drawer').addEventListener('click', openDrawer);

    el.btnReaderBackLibrary?.addEventListener('click', () => {
      exitReaderTo('library');
    });
    el.btnTopbarSettings?.addEventListener('click', openSettingsModal);
    el.btnSidebarGoLibrary?.addEventListener('click', () => {
      exitReaderTo('library');
    });
    el.btnSidebarOffloadNovel?.addEventListener('click', async () => {
      if (!activeNovel) return;
      if (!confirm(`確定要移除「${activeNovel.title}」的本機下載內容嗎？\n\n閱讀進度與書籤都會完整保留，之後隨時可以從雲端書架重新下載。`)) return;
      const targetBook = getUnifiedBooks().find((b) => b.novelId === activeNovel.id) || {
        novelId: activeNovel.id,
        title: activeNovel.title,
        isDownloaded: chaptersMeta.length > 0
      };
      await offloadBookAction(targetBook);
    });
    el.btnSidebarDeleteNovel?.addEventListener('click', async () => {
      if (!activeNovel) return;
      const targetBook = getUnifiedBooks().find((b) => b.novelId === activeNovel.id) || {
        novelId: activeNovel.id,
        title: activeNovel.title,
        mediaType: activeNovel.mediaType === 'webtoon' ? 'webtoon' : 'novel',
        aliases: Array.isArray(activeNovel.aliases) ? activeNovel.aliases : [],
        isLocal: true,
        isDownloaded: chaptersMeta.length > 0,
        cloudFiles: [],
        trackerNovel: null,
        cloudEpisodeHint: 0
      };
      await removeBookAction(targetBook);
    });
    el.librarySearch?.addEventListener('input', renderLibraryTab);
    el.librarySort?.addEventListener('change', () => {
      librarySort = el.librarySort.value || 'recent';
      renderLibraryTab();
    });
    el.btnLibraryMerge?.addEventListener('click', openMergeNovelModal);
    el.btnLibraryImport?.addEventListener('click', () => el.inputImportLibrary.click());

    el.chapterSearch.addEventListener('input', renderSidebar);
    el.btnSortChapters.addEventListener('click', async () => {
      uiSettings.sortDesc = !uiSettings.sortDesc;
      await persistUiSettings();
      renderSidebar();
    });

    // Scroll memory (when in scroll mode)
    el.tabReader.addEventListener('scroll', () => {
      if (!isPagedMode()) scheduleSaveScroll();
    }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveCurrentScrollNow().catch(() => {});
    });
    window.addEventListener('pagehide', () => {
      saveCurrentScrollNow().catch(() => {});
    });

    window.addEventListener('popstate', (e) => {
      clearTimeout(backFallbackTimer);
      if (currentTab === 'reader') {
        saveCurrentScrollNow().catch(() => {});
        const target = pendingBackTarget || (e.state?.tab === 'tracker' ? 'tracker' : 'library');
        pendingBackTarget = null;
        switchTab(target, { historyAction: 'none' });
        if (target !== 'library' && e.state?.tab !== target) {
          syncHistoryState('replace', target);
        }
      } else if (e.state?.kkpApp && e.state?.tab === 'reader' && activeNovel && activeChapter) {
        switchTab('reader', { historyAction: 'none', immersive: true, skipPaginationRecalc: true });
        if (activeChapter) restoreScrollForChapter(activeChapter.key);
      } else if (e.state?.kkpApp && (e.state?.tab === 'library' || e.state?.tab === 'tracker')) {
        switchTab(e.state.tab, { historyAction: 'none' });
      }
    });

    // Paged Mode: Touch swipe, long-press Korean reveal, and tap zones (left 30% / center 40% / right 30%)
    const EDGE_SWIPE_GUARD_PX = 28;
    const gesture = {
      active: false,
      startX: 0,
      startY: 0,
      startTime: 0,
      dx: 0,
      dragging: false,
      longPressTimer: null,
      suppressClickUntil: 0
    };

    const clearLongPress = () => {
      if (gesture.longPressTimer) {
        clearTimeout(gesture.longPressTimer);
        gesture.longPressTimer = null;
      }
    };

    el.readerViewport.addEventListener(
      'touchstart',
      (e) => {
        if (!isPagedMode() || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (t.clientX <= EDGE_SWIPE_GUARD_PX || t.clientX >= window.innerWidth - EDGE_SWIPE_GUARD_PX) return;
        gesture.active = true;
        gesture.startX = t.clientX;
        gesture.startY = t.clientY;
        gesture.startTime = Date.now();
        gesture.dx = 0;
        gesture.dragging = false;
        clearLongPress();

        if (uiSettings.readingMode === 'tap' && !e.target.closest('.para-ko-btn, .rt-note-btn, .chapter-img-frame, a, button')) {
          const koBlock = e.target.closest('.para-block.has-ko');
          if (koBlock) {
            gesture.longPressTimer = setTimeout(() => {
              const koEl = koBlock.querySelector('.para-ko');
              if (koEl) {
                const hiddenNow = koEl.classList.toggle('hidden');
                const btn = koBlock.querySelector('.para-ko-btn');
                if (btn) btn.classList.toggle('active', !hiddenNow);
                gesture.suppressClickUntil = Date.now() + 500;
                gesture.active = false;
                if (navigator.vibrate) navigator.vibrate(12);
                recalcPagination({ preserveRatio: true, animate: false });
              }
            }, 450);
          }
        }
      },
      { passive: true }
    );

    el.readerViewport.addEventListener(
      'touchmove',
      (e) => {
        if (!gesture.active || !isPagedMode() || e.touches.length !== 1) return;
        const t = e.touches[0];
        const dx = t.clientX - gesture.startX;
        const dy = t.clientY - gesture.startY;
        gesture.dx = dx;

        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
          clearLongPress();
        }

        if (!gesture.dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          gesture.dragging = true;
          el.readerContent.classList.add('dragging');
        }

        if (gesture.dragging) {
          e.preventDefault();
          const atEdge =
            (pageState.currentPage === 0 && dx > 0) ||
            (pageState.currentPage >= pageState.totalPages - 1 && dx < 0);
          const offset = atEdge ? dx * 0.3 : dx;
          el.readerContent.style.transform = `translate3d(${-pageState.currentPage * pageState.stride + offset}px, 0, 0)`;
        }
      },
      { passive: false }
    );

    const finishSwipe = () => {
      clearLongPress();
      if (!gesture.active) return;
      gesture.active = false;
      if (!gesture.dragging) return;
      gesture.dragging = false;
      el.readerContent.classList.remove('dragging');
      gesture.suppressClickUntil = Date.now() + 350;

      const elapsed = Date.now() - gesture.startTime;
      const dx = gesture.dx;
      const threshold = Math.min(72, Math.max(36, pageState.colWidth * 0.14));
      if (dx < -threshold || (dx < -22 && elapsed < 260)) {
        nextPage();
      } else if (dx > threshold || (dx > 22 && elapsed < 260)) {
        prevPage();
      } else {
        goToPage(pageState.currentPage, { animate: true, save: false });
      }
    };

    el.readerViewport.addEventListener('touchend', finishSwipe, { passive: true });
    el.readerViewport.addEventListener('touchcancel', finishSwipe, { passive: true });

    // Non-paged modes (Webtoon & Scroll): inner horizontal swipe-back to Library
    const backSwipe = {
      armed: false,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      startTime: 0
    };

    el.readerViewport.addEventListener(
      'touchstart',
      (e) => {
        backSwipe.armed = false;
        if (currentTab !== 'reader' || isPagedMode() || e.touches.length !== 1) return;
        if (el.imageLightbox && !el.imageLightbox.classList.contains('hidden')) return;
        if (el.sidebar && el.sidebar.classList.contains('open')) return;
        if (el.typoBackdrop && !el.typoBackdrop.classList.contains('hidden')) return;
        if ((window.visualViewport?.scale || 1) > 1.05) return;
        const t = e.touches[0];
        if (t.clientX <= EDGE_SWIPE_GUARD_PX || t.clientX >= window.innerWidth - EDGE_SWIPE_GUARD_PX) return;
        backSwipe.armed = true;
        backSwipe.startX = t.clientX;
        backSwipe.startY = t.clientY;
        backSwipe.lastX = t.clientX;
        backSwipe.lastY = t.clientY;
        backSwipe.startTime = Date.now();
      },
      { passive: true }
    );

    el.readerViewport.addEventListener(
      'touchmove',
      (e) => {
        if (!backSwipe.armed) return;
        if (e.touches.length !== 1) {
          backSwipe.armed = false;
          return;
        }
        const t = e.touches[0];
        backSwipe.lastX = t.clientX;
        backSwipe.lastY = t.clientY;
        if (Math.abs(t.clientY - backSwipe.startY) > 48) {
          backSwipe.armed = false;
        }
      },
      { passive: true }
    );

    const finishBackSwipe = () => {
      if (!backSwipe.armed) return;
      backSwipe.armed = false;
      const elapsed = Date.now() - backSwipe.startTime;
      const dx = backSwipe.lastX - backSwipe.startX;
      const dy = backSwipe.lastY - backSwipe.startY;
      if (elapsed <= 520 && Math.abs(dx) >= 88 && Math.abs(dy) <= 44 && Math.abs(dx) > Math.abs(dy) * 2.2) {
        gesture.suppressClickUntil = Date.now() + 350;
        exitReaderTo('library');
      }
    };

    el.readerViewport.addEventListener('touchend', finishBackSwipe, { passive: true });
    el.readerViewport.addEventListener('touchcancel', () => {
      backSwipe.armed = false;
    }, { passive: true });

    el.btnCloseNotePopover?.addEventListener('click', closeNotePopover);
    el.notePopoverBackdrop?.addEventListener('click', (e) => {
      if (e.target === el.notePopoverBackdrop) closeNotePopover();
    });

    // Quick-jump page scrubber
    if (el.readerPageScrubber && el.readerPageRange) {
      ['touchstart', 'touchmove', 'touchend', 'click'].forEach((ev) => {
        el.readerPageScrubber.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      });
      el.readerPageRange.addEventListener('input', () => {
        if (!isPagedMode()) return;
        const target = Math.max(0, (Number(el.readerPageRange.value) || 1) - 1);
        goToPage(target, { animate: false, save: false });
      });
      el.readerPageRange.addEventListener('change', () => {
        if (!isPagedMode()) return;
        saveCurrentScrollNow().catch(() => {});
      });
    }

    el.btnCloseLightbox?.addEventListener('click', closeImageLightbox);
    el.imageLightbox?.addEventListener('click', (e) => {
      if (e.target === el.imageLightbox || e.target.classList.contains('lightbox-stage')) {
        closeImageLightbox();
      }
    });
    el.btnLightboxToggleKo?.addEventListener('click', () => {
      if (!el.lightboxCaptionKo) return;
      const hiddenNow = el.lightboxCaptionKo.classList.toggle('hidden');
      el.btnLightboxToggleKo.textContent = hiddenNow ? '顯示圖片韓文原文' : '隱藏圖片韓文原文';
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.bookActionBackdrop && !el.bookActionBackdrop.classList.contains('hidden')) {
          closeBookActionSheet();
        } else if (el.notePopoverBackdrop && !el.notePopoverBackdrop.classList.contains('hidden')) {
          closeNotePopover();
        } else if (el.imageLightbox && !el.imageLightbox.classList.contains('hidden')) {
          closeImageLightbox();
        } else if (el.settingsModal && !el.settingsModal.classList.contains('hidden')) {
          el.settingsModal.classList.add('hidden');
        }
      }
    });

    el.readerViewport.addEventListener('click', (e) => {
      if (!activeChapter) return;
      if (Date.now() < gesture.suppressClickUntil) return;
      if (e.target.closest('a, button, .para-ko-btn, .rt-note-btn, .chapter-img-frame')) return;

      if (!isPagedMode()) {
        if (!isMobileViewport() || (!isWebtoonContext() && e.target.closest('.para-block.tappable'))) return;
        setImmersive(!immersiveMode);
        return;
      }

      const rect = el.readerViewport.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX <= 0.30) {
        prevPage();
      } else if (relX >= 0.70) {
        nextPage();
      } else {
        setImmersive(!immersiveMode);
      }
    });

    // Keyboard pagination on desktop
    window.addEventListener('keydown', (e) => {
      if (!isPagedMode() || !el.tabReader.classList.contains('active')) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        nextPage();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prevPage();
      }
    });

    // Reading Layout Toggle (Paged vs Scroll)
    const setReadingLayout = async (layout) => {
      const next = layout === 'scroll' ? 'scroll' : 'paged';
      if (uiSettings.readingLayout === next) return;
      await saveCurrentScrollNow();
      uiSettings.readingLayout = next;
      if (next === 'scroll') setImmersive(false);
      await persistUiSettings();
      renderReader();
      if (activeChapter) {
        restoreScrollForChapter(activeChapter.key);
      }
      showToast(next === 'paged' ? '已切換為左右翻頁模式' : '已切換為上下捲動模式');
    };
    el.btnLayoutPaged?.addEventListener('click', () => setReadingLayout('paged'));
    el.btnLayoutScroll?.addEventListener('click', () => setReadingLayout('scroll'));

    const setFontFamily = async (font) => {
      const next = font === 'serif' ? 'serif' : 'sans';
      if (uiSettings.fontFamily === next) return;
      uiSettings.fontFamily = next;
      await persistUiSettings();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready
            .then(() => {
              if (isPagedMode() && uiSettings.fontFamily === next) {
                recalcPagination({ preserveRatio: true, animate: false });
              }
            })
            .catch(() => {});
        }
      }
      showToast(next === 'serif' ? '已切換為思源宋體' : '已切換為系統黑體');
    };
    el.btnFontSans?.addEventListener('click', () => setFontFamily('sans'));
    el.btnFontSerif?.addEventListener('click', () => setFontFamily('serif'));

    // Theme & reading controls (light -> sepia -> dark -> light, plus auto in sheet)
    const cycleTheme = async () => {
      const current = resolveEffectiveTheme(uiSettings.theme);
      uiSettings.theme = current === 'light' ? 'sepia' : current === 'sepia' ? 'dark' : 'light';
      await persistUiSettings();
    };
    const setThemePref = async (pref) => {
      uiSettings.theme = pref;
      await persistUiSettings();
    };
    el.btnThemeToggle.addEventListener('click', cycleTheme);
    el.btnThemeAuto?.addEventListener('click', () => setThemePref('auto'));
    el.btnThemeLight?.addEventListener('click', () => setThemePref('light'));
    el.btnThemeSepia?.addEventListener('click', () => setThemePref('sepia'));
    el.btnThemeDark?.addEventListener('click', () => setThemePref('dark'));
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', () => {
          if (uiSettings.theme === 'auto') applySettingsToUI();
        });
      }
    }

    const onModeChange = async (val) => {
      uiSettings.readingMode = val;
      await persistUiSettings();
      renderReader();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
    };
    el.readingMode.addEventListener('change', () => onModeChange(el.readingMode.value));
    el.sheetReadingMode.addEventListener('change', () => onModeChange(el.sheetReadingMode.value));

    const adjustFont = async (nextSize) => {
      uiSettings.fontSize = Math.max(14, Math.min(28, Number(nextSize)));
      await persistUiSettings();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
    };
    document.getElementById('btn-font-dec').addEventListener('click', () => adjustFont(uiSettings.fontSize - 1));
    document.getElementById('btn-font-inc').addEventListener('click', () => adjustFont(uiSettings.fontSize + 1));
    document.getElementById('sheet-font-dec').addEventListener('click', () => adjustFont(uiSettings.fontSize - 1));
    document.getElementById('sheet-font-inc').addEventListener('click', () => adjustFont(uiSettings.fontSize + 1));
    el.sheetFontRange.addEventListener('input', (e) => adjustFont(e.target.value));

    el.sheetLhRange.addEventListener('input', async (e) => {
      uiSettings.lineHeight = Number(e.target.value);
      await persistUiSettings();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
    });
    el.sheetPadRange.addEventListener('input', async (e) => {
      uiSettings.padX = Number(e.target.value);
      await persistUiSettings();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
    });
    el.sheetPadYRange?.addEventListener('input', async (e) => {
      uiSettings.padY = Number(e.target.value);
      await persistUiSettings();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
    });

    document.getElementById('sheet-reset-typo').addEventListener('click', async () => {
      uiSettings.fontFamily = DEFAULT_UI.fontFamily;
      uiSettings.fontSize = DEFAULT_UI.fontSize;
      uiSettings.lineHeight = DEFAULT_UI.lineHeight;
      uiSettings.padX = DEFAULT_UI.padX;
      uiSettings.padY = DEFAULT_UI.padY;
      uiSettings.readingMode = DEFAULT_UI.readingMode;
      uiSettings.readingLayout = DEFAULT_UI.readingLayout;
      await persistUiSettings();
      renderReader();
      if (isPagedMode()) {
        requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
      }
      showToast('已恢復預設排版');
    });

    // Typography bottom sheet open/close
    const openTypo = () => el.typoBackdrop.classList.remove('hidden');
    const closeTypo = () => el.typoBackdrop.classList.add('hidden');
    document.getElementById('btn-open-typo').addEventListener('click', openTypo);
    document.getElementById('mob-open-typo').addEventListener('click', openTypo);
    document.getElementById('btn-close-typo').addEventListener('click', closeTypo);
    el.typoBackdrop.addEventListener('click', (e) => {
      if (e.target === el.typoBackdrop) closeTypo();
    });

    // Prev / Next Chapter & Bookmark
    el.btnPrevChapter.addEventListener('click', () => goRelativeChapter(-1));
    el.btnNextChapter.addEventListener('click', () => goRelativeChapter(1));
    el.mobPrevChapter.addEventListener('click', () => goRelativeChapter(-1));
    el.mobNextChapter.addEventListener('click', () => goRelativeChapter(1));
    document.getElementById('btn-add-bookmark').addEventListener('click', addCurrentBookmark);
    document.getElementById('mob-add-bookmark').addEventListener('click', addCurrentBookmark);

    // Import triggers (Library JSON Merge)
    const triggerLibraryImport = () => el.inputImportLibrary.click();
    document.getElementById('btn-empty-import-json')?.addEventListener('click', triggerLibraryImport);

    // Book Long-Press Action Sheet
    el.btnCloseBookAction?.addEventListener('click', closeBookActionSheet);
    el.btnBookActionCancel?.addEventListener('click', closeBookActionSheet);
    el.bookActionBackdrop?.addEventListener('click', (e) => {
      if (e.target === el.bookActionBackdrop) closeBookActionSheet();
    });
    el.btnBookActionOffload?.addEventListener('click', async () => {
      const target = activeBookActionTarget;
      if (!target) return;
      await offloadBookAction(target);
    });
    el.btnBookActionRemove?.addEventListener('click', async () => {
      const target = activeBookActionTarget;
      if (!target) return;
      await removeBookAction(target);
    });

    el.inputImportLibrary.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      try {
        showToast('正在解析並合併資料...');
        const totalStats = {
          addedNovels: 0,
          matchedNovels: 0,
          addedChapters: 0,
          updatedChapters: 0,
          skippedChapters: 0,
          addedTerms: 0,
          updatedTerms: 0,
          skippedTerms: 0,
          primaryNovelId: activeNovel?.id || null
        };
        let targetNovelId = activeNovel?.id || null;
        let targetNovelTitle = activeNovel?.title || '';
        let progressRestored = 0;

        for (const file of files) {
          const rawText = await file.text();
          const cleaned = rawText
            .replace(/^\uFEFF/, '')
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/, '')
            .trim();
          const payload = JSON.parse(cleaned);

          if (payload && payload.format === 'kkp-reader-progress-v1') {
            const pRes = await ReaderDB.importProgressAndSettings(payload);
            progressRestored += pRes.mergedCount || 0;
            continue;
          }

          if (payload && typeof payload === 'object') {
            const cls = ReaderSync.classifyCloudPayload(payload);
            if (cls.kind === 'tracker-status') {
              ReaderSync.saveTrackerStatus(payload);
              renderTrackerTab();
              continue;
            }
            if (cls.kind === 'ignored') {
              continue;
            }
          }

          const isWebtoonFile = Boolean(payload && (payload.format === 'kkp-webtoon-chapter-v1' || payload.mediaType === 'webtoon'));
          const stats = await ReaderDB.mergeLibraryPayload(payload, {
            activeNovelId: isWebtoonFile ? undefined : targetNovelId,
            activeNovelTitle: isWebtoonFile ? undefined : targetNovelTitle,
            fileName: file.name
          });

          totalStats.addedNovels += stats.addedNovels;
          totalStats.matchedNovels += stats.matchedNovels;
          totalStats.addedChapters += stats.addedChapters;
          totalStats.updatedChapters += stats.updatedChapters;
          totalStats.skippedChapters += stats.skippedChapters;
          totalStats.addedTerms += stats.addedTerms;
          totalStats.updatedTerms += stats.updatedTerms;
          totalStats.skippedTerms += stats.skippedTerms;
          if (stats.primaryNovelId) {
            totalStats.primaryNovelId = stats.primaryNovelId;
            const importedNovel = await ReaderDB.getNovel(stats.primaryNovelId);
            await unhideMatchingNovelRecord(importedNovel);
            if (!targetNovelId && !isWebtoonFile) {
              targetNovelId = stats.primaryNovelId;
              targetNovelTitle = importedNovel?.title || targetNovelTitle;
            }
          }
        }

        el.settingsModal.classList.add('hidden');
        const loadedUi = await ReaderDB.getSetting('ui', {});
        uiSettings = { ...DEFAULT_UI, ...loadedUi };
        applySettingsToUI();

        const keepChapterKey =
          activeNovel && totalStats.primaryNovelId === activeNovel.id ? activeChapter?.key || null : null;
        await loadNovelContext(totalStats.primaryNovelId || activeNovel?.id, keepChapterKey);

        if (
          progressRestored > 0 &&
          totalStats.addedChapters === 0 &&
          totalStats.updatedChapters === 0 &&
          totalStats.addedTerms === 0
        ) {
          showToast(`已還原 ${progressRestored} 部小說的閱讀進度與設定`);
        } else {
          showImportSummary(totalStats);
        }
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
      e.target.value = '';
    });

    document.getElementById('btn-close-import-summary').addEventListener('click', () => {
      el.importSummaryModal.classList.add('hidden');
    });
    document.getElementById('btn-done-import-summary').addEventListener('click', () => {
      el.importSummaryModal.classList.add('hidden');
      if (activeNovel && activeChapter) switchTab('reader');
      else switchTab('library');
      if (isMobileViewport()) closeDrawer();
    });

    el.btnSidebarMergeNovel?.addEventListener('click', openMergeNovelModal);
    const closeMergeModal = () => el.mergeNovelModal?.classList.add('hidden');
    document.getElementById('btn-close-merge-novel')?.addEventListener('click', closeMergeModal);
    document.getElementById('btn-cancel-merge')?.addEventListener('click', closeMergeModal);
    el.btnConfirmMerge?.addEventListener('click', async () => {
      if (!activeNovel) return;
      const targetId = el.mergeTargetSelect?.value;
      if (!targetId || targetId === activeNovel.id) {
        showToast('請選擇目標小說');
        return;
      }
      el.btnConfirmMerge.disabled = true;
      try {
        await saveCurrentScrollNow();
        const summary = await ReaderDB.mergeNovels(activeNovel.id, targetId);
        closeMergeModal();
        await loadNovelContext(targetId);
        const delta = (summary.addedChapters || 0) + (summary.updatedChapters || 0);
        const deltaText = delta > 0 ? `（+${delta} 話）` : '（已完成整併）';
        showToast(`已將《${summary.sourceTitle}》合併至《${summary.targetTitle}》${deltaText}`, 4500);
      } catch (err) {
        showToast(`合併失敗：${err.message}`, 4000);
      } finally {
        el.btnConfirmMerge.disabled = false;
      }
    });

    // Settings Modal
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      el.settingsModal.classList.add('hidden');
    });
    el.settingsModal?.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
    });
    el.btnToggleCloudEdit?.addEventListener('click', () => {
      const isHidden = el.cloudSyncEditor?.classList.contains('hidden');
      setCloudEditorExpanded(Boolean(isHidden));
    });
    el.btnToggleHiddenBooks?.addEventListener('click', () => {
      if (!el.hiddenBooksPanel) return;
      const expanded = el.hiddenBooksPanel.classList.toggle('hidden') === false;
      el.btnToggleHiddenBooks.textContent = expanded ? '收合' : '管理';
      el.btnToggleHiddenBooks.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    });
    el.btnRestoreAllHidden?.addEventListener('click', unhideAllBooks);
    document.getElementById('btn-save-settings').addEventListener('click', async () => {
      cloudSyncSettings = ReaderSync.saveConfig({
        gasUrl: el.settingGasUrl.value,
        token: el.settingGasToken ? el.settingGasToken.value : ''
      });
      applySettingsToUI();
      if (cloudSyncSettings.gasUrl && cloudSyncSettings.token) {
        setCloudEditorExpanded(false);
      }
      showToast('已儲存雲端連線設定');
    });

    el.btnCloudSync?.addEventListener('click', () => {
      runCloudSyncAction({ force: false });
    });

    el.btnSyncTracker?.addEventListener('click', () => {
      syncTrackerOnlyAction();
    });

    el.btnForceCloudSync?.addEventListener('click', async () => {
      cloudSyncSettings = ReaderSync.saveConfig({
        gasUrl: el.settingGasUrl.value,
        token: el.settingGasToken ? el.settingGasToken.value : ''
      });
      applySettingsToUI();
      if (!cloudSyncSettings.gasUrl || !cloudSyncSettings.token) {
        showToast('請先填入 GAS Web App 網址與存取密鑰（Token）');
        return;
      }
      el.settingsModal.classList.add('hidden');
      await runCloudSyncAction({ force: true });
    });

    // Secondary Confirmation for Clear Library
    document.getElementById('btn-open-clear-confirm').addEventListener('click', () => {
      el.clearConfirmInput.value = '';
      el.btnConfirmClear.disabled = true;
      el.clearConfirmModal.classList.remove('hidden');
      el.clearConfirmInput.focus();
    });
    el.clearConfirmInput.addEventListener('input', () => {
      el.btnConfirmClear.disabled = el.clearConfirmInput.value.trim() !== '清空';
    });
    const closeClearConfirm = () => el.clearConfirmModal.classList.add('hidden');
    document.getElementById('btn-close-clear-confirm').addEventListener('click', closeClearConfirm);
    document.getElementById('btn-cancel-clear').addEventListener('click', closeClearConfirm);
    el.btnConfirmClear.addEventListener('click', async () => {
      if (el.clearConfirmInput.value.trim() !== '清空') return;
      await ReaderDB.clearLocalLibrary();
      closeClearConfirm();
      el.settingsModal.classList.add('hidden');
      await loadNovelContext(null);
      showToast('已清空本機書庫');
    });

    window.addEventListener('resize', () => {
      applySettingsToUI();
      if (isPagedMode()) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          recalcPagination({ preserveRatio: true, animate: false });
        }, 120);
      }
    });

    if (typeof ResizeObserver === 'function' && el.readerPagerTrack) {
      let trackResizeRaf = 0;
      const pagerResizeObserver = new ResizeObserver(() => {
        if (!isPagedMode() || !el.tabReader.classList.contains('active')) return;
        const W = Math.max(200, Math.floor(el.readerPagerTrack.clientWidth));
        const H = Math.max(200, Math.floor(el.readerPagerTrack.clientHeight));
        if (Math.abs(W - pageState.colWidth) >= 1 || Math.abs(H - pageState.colHeight) >= 1) {
          if (trackResizeRaf) cancelAnimationFrame(trackResizeRaf);
          trackResizeRaf = requestAnimationFrame(() => {
            trackResizeRaf = 0;
            recalcPagination({ preserveRatio: true, animate: false });
          });
        }
      });
      pagerResizeObserver.observe(el.readerPagerTrack);
    }

    if (document.fonts && typeof document.fonts.addEventListener === 'function') {
      document.fonts.addEventListener('loadingdone', () => {
        if (isPagedMode() && uiSettings.fontFamily === 'serif') {
          recalcPagination({ preserveRatio: true, animate: false });
        }
      });
    }

    document.getElementById('btn-force-app-update')?.addEventListener('click', async () => {
      showToast('正在檢查並更新至最新版...');
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update().catch(() => {})));
          await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith('kkp-reader-shell-'))
              .map((k) => caches.delete(k).catch(() => {}))
          );
        }
      } catch {
        // Proceed with reload even if cache/SW cleanup fails
      }
      window.location.reload();
    });

    bindPullToRefresh();
    bindTabSwipeNavigation();
  }

  function bindTabSwipeNavigation() {
    const EDGE_SWIPE_GUARD_PX = 28;
    const MAX_PREVIEW_PX = 56;
    let suppressTabClickUntil = 0;

    const hasHorizontalScrollAncestor = (startEl, boundaryEl) => {
      let node = startEl;
      while (node && node !== boundaryEl && node !== document.body) {
        if (node.scrollWidth > node.clientWidth + 2) {
          const ox = window.getComputedStyle(node).overflowX;
          if (ox === 'auto' || ox === 'scroll') return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const attachSwipe = (panel, tabKey) => {
      if (!panel) return;
      const swipe = {
        armed: false,
        locked: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        startTime: 0
      };

      const resetPanelTransform = (animate = false) => {
        if (animate && panel.style.transform) {
          panel.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
          panel.style.transform = '';
          setTimeout(() => {
            if (!panel.style.transform) panel.style.transition = '';
          }, 200);
        } else {
          panel.style.transition = '';
          panel.style.transform = '';
        }
      };

      const canSwitchForDx = (dx) =>
        (tabKey === 'library' && dx < 0) || (tabKey === 'tracker' && dx > 0);

      panel.addEventListener(
        'click',
        (e) => {
          if (Date.now() < suppressTabClickUntil) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );

      panel.addEventListener(
        'touchstart',
        (e) => {
          swipe.armed = false;
          swipe.locked = null;
          if (currentTab !== tabKey || e.touches.length !== 1) return;
          if (isAnyOverlayOpen()) return;
          if ((window.visualViewport?.scale || 1) > 1.05) return;
          const tag = (e.target?.tagName || '').toLowerCase();
          if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
          const t = e.touches[0];
          if (t.clientX <= EDGE_SWIPE_GUARD_PX || t.clientX >= window.innerWidth - EDGE_SWIPE_GUARD_PX) return;
          if (hasHorizontalScrollAncestor(e.target, panel)) return;

          swipe.armed = true;
          swipe.startX = t.clientX;
          swipe.startY = t.clientY;
          swipe.lastX = t.clientX;
          swipe.lastY = t.clientY;
          swipe.startTime = Date.now();
        },
        { passive: true }
      );

      panel.addEventListener(
        'touchmove',
        (e) => {
          if (!swipe.armed) return;
          if (e.touches.length !== 1 || currentTab !== tabKey || isAnyOverlayOpen()) {
            swipe.armed = false;
            resetPanelTransform(true);
            return;
          }
          const t = e.touches[0];
          const dx = t.clientX - swipe.startX;
          const dy = t.clientY - swipe.startY;
          swipe.lastX = t.clientX;
          swipe.lastY = t.clientY;

          if (swipe.locked === null) {
            if (Math.abs(dy) > 12) {
              swipe.locked = 'vertical';
              swipe.armed = false;
              return;
            }
            if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35 && canSwitchForDx(dx)) {
              swipe.locked = 'horizontal';
              panel.style.transition = 'none';
            }
          }

          if (swipe.locked === 'horizontal') {
            if (!canSwitchForDx(dx)) {
              resetPanelTransform(false);
              return;
            }
            e.preventDefault();
            const damped = Math.sign(dx) * Math.min(MAX_PREVIEW_PX, Math.abs(dx) * 0.35);
            panel.style.transform = `translate3d(${damped}px, 0, 0)`;
          }
        },
        { passive: false }
      );

      const finishSwipe = () => {
        if (!swipe.armed) {
          if (swipe.locked === 'horizontal') resetPanelTransform(true);
          return;
        }
        const wasHorizontal = swipe.locked === 'horizontal';
        swipe.armed = false;
        swipe.locked = null;
        const dx = swipe.lastX - swipe.startX;
        const dy = swipe.lastY - swipe.startY;
        const elapsed = Date.now() - swipe.startTime;

        const validDir = canSwitchForDx(dx);
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        const triggered =
          validDir &&
          ((absDx >= 64 && absDx > absDy * 1.35) ||
            (absDx >= 34 && elapsed <= 260 && absDx > absDy * 1.8));

        if (wasHorizontal || triggered) {
          suppressTabClickUntil = Date.now() + 350;
        }

        if (triggered) {
          panel.style.transition = '';
          panel.style.transform = '';
          if (navigator.vibrate) navigator.vibrate(8);
          if (tabKey === 'library') {
            switchTab('tracker', { slideFrom: 'right' });
          } else {
            switchTab('library', { slideFrom: 'left' });
          }
        } else {
          resetPanelTransform(true);
        }
      };

      panel.addEventListener('touchend', finishSwipe, { passive: true });
      panel.addEventListener('touchcancel', () => {
        swipe.armed = false;
        swipe.locked = null;
        resetPanelTransform(true);
      }, { passive: true });
    };

    attachSwipe(el.tabLibrary, 'library');
    attachSwipe(el.tabTracker, 'tracker');
  }

  function bindPullToRefresh() {
    const indicator = el.ptrIndicator;
    const labelEl = el.ptrLabel;
    const icoEl = indicator?.querySelector('.ptr-ico');
    if (!indicator || !labelEl) return;

    const PTR_THRESHOLD = 56;
    let refreshing = false;

    const setIndicator = ({ y = -48, opacity = 0, scale = 0.92, rot = 0, ready = false, busy = false, animate = false, text = '' } = {}) => {
      indicator.classList.toggle('is-animating', animate);
      indicator.classList.toggle('is-ready', ready);
      indicator.classList.toggle('is-refreshing', busy);
      indicator.style.transform = `translate3d(-50%, ${y}px, 0) scale(${scale})`;
      indicator.style.opacity = String(opacity);
      if (icoEl) {
        icoEl.style.transform = busy ? '' : `rotate(${rot}deg)`;
      }
      if (text) labelEl.textContent = text;
    };

    const attachPanel = (panel, tabKey) => {
      if (!panel) return;
      let armed = false;
      let startX = 0;
      let startY = 0;
      let pull = 0;
      let crossed = false;

      const idleLabel = tabKey === 'tracker' ? '下拉同步追更狀態' : '下拉刷新雲端更新';

      panel.addEventListener(
        'touchstart',
        (e) => {
          armed = false;
          pull = 0;
          crossed = false;
          if (refreshing || cloudSyncRunning || trackerSyncRunning) return;
          if (currentTab !== tabKey || panel.scrollTop > 0) return;
          if (e.touches.length !== 1 || isAnyOverlayOpen()) return;
          const tag = (e.target?.tagName || '').toLowerCase();
          if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
          armed = true;
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
        },
        { passive: true }
      );

      panel.addEventListener(
        'touchmove',
        (e) => {
          if (!armed || refreshing) return;
          if (e.touches.length !== 1 || panel.scrollTop > 0) {
            armed = false;
            setIndicator({ animate: true });
            return;
          }
          const dx = e.touches[0].clientX - startX;
          const dy = e.touches[0].clientY - startY;
          if (dy <= 0 || Math.abs(dx) > dy * 0.9) {
            if (pull > 0) {
              pull = 0;
              crossed = false;
              setIndicator({ animate: true });
            }
            if (Math.abs(dx) > 12) armed = false;
            return;
          }
          if (dy > 10) {
            e.preventDefault();
            pull = Math.min(88, dy * 0.48);
            const isReady = pull >= PTR_THRESHOLD;
            if (isReady && !crossed) {
              crossed = true;
              if (navigator.vibrate) navigator.vibrate(10);
            } else if (!isReady && crossed) {
              crossed = false;
            }
            const progress = Math.min(1, pull / PTR_THRESHOLD);
            indicator.style.top = `${el.topbar ? el.topbar.offsetHeight + 8 : 64}px`;
            setIndicator({
              y: -36 + pull,
              opacity: Math.min(1, progress * 1.15),
              scale: 0.92 + progress * 0.08,
              rot: Math.round(pull * 4),
              ready: isReady,
              busy: false,
              animate: false,
              text: isReady ? '放開立即更新' : idleLabel
            });
          }
        },
        { passive: false }
      );

      const finish = async () => {
        if (!armed) return;
        armed = false;
        const shouldRefresh = crossed && !refreshing;
        pull = 0;
        crossed = false;
        if (!shouldRefresh) {
          setIndicator({ animate: true });
          return;
        }
        // Hide the pull-down pill immediately so only the single #cloud-sync-banner shows progress
        setIndicator({ animate: true });
        refreshing = true;
        try {
          const hasGas = Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token);
          if (tabKey === 'tracker') {
            if (hasGas) {
              await syncTrackerOnlyAction();
            } else {
              renderTrackerTab();
              showToast('已重新整理追更狀態');
            }
          } else {
            if (hasGas) {
              await runCloudSyncAction({ force: false });
            } else {
              await ReaderDB.repairMixedMediaLibrary().catch(() => null);
              await refreshLibraryOverview();
              renderTrackerTab();
              showToast('已重新整理書庫');
            }
          }
        } finally {
          refreshing = false;
          setIndicator({ animate: true });
        }
      };

      panel.addEventListener('touchend', finish, { passive: true });
      panel.addEventListener('touchcancel', () => {
        armed = false;
        pull = 0;
        crossed = false;
        if (!refreshing) setIndicator({ animate: true });
      }, { passive: true });
    };

    attachPanel(el.tabLibrary, 'library');
    attachPanel(el.tabTracker, 'tracker');
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  }

  async function init() {
    const versionEl = document.getElementById('app-version-label');
    if (versionEl) versionEl.textContent = APP_VERSION;
    registerServiceWorker();
    const savedUi = (await ReaderDB.getSetting('ui', {})) || {};
    let uiMigrated = false;
    const mergedUi = { ...DEFAULT_UI, ...savedUi };
    if (!savedUi._v160ZhDefaultApplied) {
      if (!savedUi.readingMode || savedUi.readingMode === 'tap') {
        mergedUi.readingMode = 'zh-only';
      }
      mergedUi._v160ZhDefaultApplied = true;
      uiMigrated = true;
    }
    uiSettings = mergedUi;
    if (uiMigrated) {
      await ReaderDB.setSetting('ui', uiSettings);
    }
    cloudSyncSettings = ReaderSync.loadConfig();

    applySettingsToUI();
    bindEvents();

    // Hydrate tracker status (migrating legacy localStorage), cloud catalog, hidden books & official high-res covers
    const [, loadedCatalog, loadedHiddenBooks] = await Promise.all([
      ReaderSync.hydrateTrackerStatus(ReaderDB),
      ReaderSync.loadCloudCatalog(ReaderDB),
      ReaderDB.getSetting('hiddenBooks', []),
      loadOfficialCovers()
    ]);
    cloudCatalog = loadedCatalog || { scannedAt: 0, files: [] };
    hiddenBooks = normalizeHiddenList(loadedHiddenBooks);

    // One-time v3 metadata/body split migration for low mobile RAM
    await ReaderDB.migrateChapterBodiesIfNeeded().catch((err) => {
      console.warn('Chapter body migration failed:', err);
      return null;
    });

    await ReaderDB.repairMixedMediaLibrary().catch((err) => {
      console.warn('Init repair failed:', err);
      return null;
    });
    await reconcileLocalNovelTitlesWithOfficial();
    await loadNovelContext(uiSettings.activeNovelId);
    await refreshLibraryOverview();
    switchTab('library', { historyAction: 'none' });
    syncHistoryState('replace', 'library');
    renderTrackerTab();

    // Auto-refresh lightweight cloud catalog on startup when empty (never downloads chapter bodies)
    if (
      cloudSyncSettings.gasUrl &&
      cloudSyncSettings.token &&
      (!Array.isArray(cloudCatalog?.files) || cloudCatalog.files.length === 0)
    ) {
      refreshCloudCatalogAction({ force: false, silent: true }).catch(() => {});
    }

    // Update waitfree countdowns in place every 30s without collapsing open details
    setInterval(() => {
      if (document.hidden) return;
      if (currentTab === 'tracker' || currentTab === 'library') {
        refreshWaitfreeCountdownsInPlace();
      }
    }, 30000);
  }

  init().catch((err) => {
    console.error('Reader init failed:', err);
    showToast(`初始化失敗：${err.message}`);
  });
})();
