// KKP Private Novel Reader PWA (v1.0 Empty Shell + IndexedDB + Incremental Merge + Mobile UX)
(function () {
  'use strict';

  const APP_VERSION = 'v1.5.1';
  const DEFAULT_STYLE = '台灣繁體中文小說文筆，語句自然流暢、符合台灣用語習慣，忠實保留韓文語氣、稱謂與敬語層次。';

  const DEFAULT_UI = {
    theme: 'light',
    fontFamily: 'sans',
    fontSize: 18,
    lineHeight: 1.95,
    padX: 18,
    readingMode: 'tap',
    readingLayout: 'paged',
    sortDesc: false,
    activeNovelId: null
  };

  let novels = [];
  let chaptersMeta = [];
  let activeNovel = null;
  let activeChapter = null;
  let activeGlossary = [];
  let activeProgress = null;

  let uiSettings = { ...DEFAULT_UI };
  let aiSettings = { apiKey: '', model: 'gemini-2.5-flash' };
  let cloudSyncSettings = { gasUrl: '', token: '' };
  let cloudSyncRunning = false;
  let trackerSyncRunning = false;
  let trackerFilter = 'all';

  let libraryOverview = [];
  let libraryFilter = 'all';
  let librarySort = 'recent';
  let currentTab = 'library';

  let pendingMedia = [];
  let pendingNewTerms = [];
  let currentDrawerTab = 'chapters';
  let immersiveMode = false;
  let scrollSaveTimer = null;
  let resizeTimer = null;
  let pageState = {
    currentPage: 0,
    totalPages: 1,
    colWidth: 0,
    colGap: 24,
    stride: 0
  };

  const el = {
    sidebar: document.getElementById('sidebar'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    btnSidebarGoLibrary: document.getElementById('btn-sidebar-go-library'),
    sidebarCurrentBookTitle: document.getElementById('sidebar-current-book-title'),
    sidebarCurrentBookBadge: document.getElementById('sidebar-current-book-badge'),
    libraryStatsText: document.getElementById('library-stats-text'),
    librarySearch: document.getElementById('library-search'),
    librarySort: document.getElementById('library-sort'),
    libraryFilters: document.getElementById('library-filters'),
    libraryContinueWrap: document.getElementById('library-continue-wrap'),
    libraryGrid: document.getElementById('library-grid'),
    btnLibraryMerge: document.getElementById('btn-library-merge'),
    btnLibraryImport: document.getElementById('btn-library-import'),
    btnLibraryNew: document.getElementById('btn-library-new'),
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
    tabReader: document.getElementById('tab-reader'),
    readerViewport: document.getElementById('reader-viewport'),
    readerPagerTrack: document.getElementById('reader-pager-track'),
    readerContent: document.getElementById('reader-content'),
    readerPageStatus: document.getElementById('reader-page-status'),
    readerFooterNav: document.getElementById('reader-footer-nav'),
    btnLayoutPaged: document.getElementById('btn-layout-paged'),
    btnLayoutScroll: document.getElementById('btn-layout-scroll'),
    btnFontSans: document.getElementById('btn-font-sans'),
    btnFontSerif: document.getElementById('btn-font-serif'),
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
    sheetReadingMode: document.getElementById('sheet-reading-mode'),
    importNovelSelect: document.getElementById('import-novel-select'),
    importChapterTitle: document.getElementById('import-chapter-title'),
    importKoText: document.getElementById('import-ko-text'),
    importZhText: document.getElementById('import-zh-text'),
    importStats: document.getElementById('import-stats'),
    imageDropzone: document.getElementById('image-dropzone'),
    inputImageFiles: document.getElementById('input-image-files'),
    imagePreviewGrid: document.getElementById('image-preview-grid'),
    btnClearImages: document.getElementById('btn-clear-images'),
    apiStatusPill: document.getElementById('api-status-pill'),
    translateProgress: document.getElementById('translate-progress'),
    newTermsBox: document.getElementById('new-terms-box'),
    newTermsList: document.getElementById('new-terms-list'),
    metaTitle: document.getElementById('meta-title'),
    metaGenre: document.getElementById('meta-genre'),
    metaSummary: document.getElementById('meta-summary'),
    glossarySearch: document.getElementById('glossary-search'),
    glossaryTbody: document.getElementById('glossary-tbody'),
    termKo: document.getElementById('term-ko'),
    termZh: document.getElementById('term-zh'),
    termNote: document.getElementById('term-note'),
    settingsModal: document.getElementById('settings-modal'),
    storageStatusPill: document.getElementById('storage-status-pill'),
    storageUsageText: document.getElementById('storage-usage-text'),
    btnCloudSync: document.getElementById('btn-cloud-sync'),
    cloudSyncBanner: document.getElementById('cloud-sync-banner'),
    cloudSyncBannerText: document.getElementById('cloud-sync-banner-text'),
    cloudSyncStatusPill: document.getElementById('cloud-sync-status-pill'),
    cloudSyncMetaText: document.getElementById('cloud-sync-meta-text'),
    settingGasUrl: document.getElementById('setting-gas-url'),
    settingGasToken: document.getElementById('setting-gas-token'),
    btnForceCloudSync: document.getElementById('btn-force-cloud-sync'),
    settingApiKey: document.getElementById('setting-api-key'),
    settingModel: document.getElementById('setting-model'),
    clearConfirmModal: document.getElementById('clear-confirm-modal'),
    clearConfirmInput: document.getElementById('clear-confirm-input'),
    btnConfirmClear: document.getElementById('btn-confirm-clear'),
    importSummaryModal: document.getElementById('import-summary-modal'),
    importSummaryBody: document.getElementById('import-summary-body'),
    quickTermModal: document.getElementById('quick-term-modal'),
    qtKo: document.getElementById('qt-ko'),
    qtZh: document.getElementById('qt-zh'),
    qtNote: document.getElementById('qt-note'),
    btnSidebarMergeNovel: document.getElementById('btn-sidebar-merge-novel'),
    btnMergeNovel: document.getElementById('btn-merge-novel'),
    mergeNovelModal: document.getElementById('merge-novel-modal'),
    mergeSourceTitle: document.getElementById('merge-source-title'),
    mergeTargetSelect: document.getElementById('merge-target-select'),
    btnConfirmMerge: document.getElementById('btn-confirm-merge'),
    inputImportLibrary: document.getElementById('input-import-library'),
    inputImportProgress: document.getElementById('input-import-progress'),
    btnSyncTracker: document.getElementById('btn-sync-tracker'),
    trackerMetaText: document.getElementById('tracker-meta-text'),
    trackerSummary: document.getElementById('tracker-summary'),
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

  // Safely render whitelisted inline formatting tags (<alert>, <red>, <i>, <b>, <s>) & newlines
  function renderRichText(str) {
    let safe = escapeHtml(str || '');
    safe = safe
      .replace(/&lt;alert&gt;([\s\S]*?)&lt;\/alert&gt;/gi, '<span class="rt-alert">$1</span>')
      .replace(/&lt;red&gt;([\s\S]*?)&lt;\/red&gt;/gi, '<span class="rt-red">$1</span>')
      .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, '<em>$1</em>')
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<strong>$1</strong>')
      .replace(/&lt;s&gt;([\s\S]*?)&lt;\/s&gt;/gi, '<s>$1</s>')
      .replace(/\n/g, '<br>');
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

  function applySettingsToUI() {
    document.body.dataset.theme = uiSettings.theme;
    el.btnThemeToggle.innerHTML = uiSettings.theme === 'dark' ? iconSvg('sun') : iconSvg('moon');
    const sheetThemeBtn = document.getElementById('sheet-theme-toggle');
    if (sheetThemeBtn) {
      sheetThemeBtn.innerHTML = `${iconSvg(uiSettings.theme === 'dark' ? 'sun' : 'moon', 'ui-ico-sm')}<span>切換深淺色</span>`;
    }
    const rootStyle = document.documentElement.style;
    const fontKey = uiSettings.fontFamily === 'serif' ? 'serif' : 'sans';
    rootStyle.setProperty('--reader-font-family', fontKey === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)');
    rootStyle.setProperty('--reader-font-size', `${uiSettings.fontSize}px`);
    rootStyle.setProperty('--reader-line-height', String(uiSettings.lineHeight));
    const desktopPad = isMobileViewport() ? uiSettings.padX : Math.max(28, uiSettings.padX + 24);
    rootStyle.setProperty('--reader-pad-x', `${desktopPad}px`);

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
    el.sheetReadingMode.value = uiSettings.readingMode;
    el.btnSortChapters.innerHTML = `${iconSvg('sort', 'ui-ico-sm')}<span>${uiSettings.sortDesc ? '倒序' : '正序'}</span>`;
    applyPagedModeClass();

    if (aiSettings.apiKey && aiSettings.apiKey.trim()) {
      el.apiStatusPill.textContent = `已設定 API Key（${aiSettings.model}）`;
      el.apiStatusPill.classList.add('ready');
    } else {
      el.apiStatusPill.textContent = '未設定 API Key（可使用方式 B）';
      el.apiStatusPill.classList.remove('ready');
    }

    if (el.cloudSyncStatusPill) {
      const ready = Boolean(cloudSyncSettings.gasUrl && cloudSyncSettings.token);
      el.cloudSyncStatusPill.textContent = ready ? '已設定' : '未設定';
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
    return Boolean(activeNovel?.mediaType === 'webtoon' || activeChapter?.mediaType === 'webtoon');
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
    const pgPart = `第 ${pageState.currentPage + 1} / ${pageState.totalPages} 頁`;
    el.readerPageStatus.textContent = chPart ? `${chPart} · ${pgPart}` : pgPart;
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

    // Measure populated columns accurately without trailing phantom column
    const contentRect = el.readerContent.getBoundingClientRect();
    const byScroll = Math.max(1, Math.round((el.readerContent.scrollWidth + G) / stride));
    const visibleBlocks = el.readerContent.querySelectorAll('.para-block:not(.block-blank)');
    const lastBlock = visibleBlocks.length ? visibleBlocks[visibleBlocks.length - 1] : null;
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
    if (isPagedMode()) {
      requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
    }
  }

  function switchTab(tabName, { preserveImmersive = false, skipPaginationRecalc = false } = {}) {
    currentTab = tabName;
    document.body.classList.toggle('on-reader-tab', tabName === 'reader');
    if (tabName !== 'reader' || !preserveImmersive) {
      setImmersive(false);
    }
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    if (tabName === 'library') {
      refreshLibraryOverview().catch(() => renderLibraryTab());
    } else if (tabName === 'reader' && isPagedMode() && !skipPaginationRecalc) {
      requestAnimationFrame(() => recalcPagination({ preserveRatio: true, animate: false }));
    } else if (tabName === 'tracker') {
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
    activeNovel = novels.find((n) => n.id === novelId) || novels[0] || null;

    if (!activeNovel) {
      chaptersMeta = [];
      activeChapter = null;
      activeGlossary = [];
      activeProgress = null;
      uiSettings.activeNovelId = null;
      await persistUiSettings();
      renderAll();
      return;
    }

    uiSettings.activeNovelId = activeNovel.id;
    await ReaderDB.setSetting('ui', uiSettings);

    const [meta, glossary, progress] = await Promise.all([
      ReaderDB.listChaptersMeta(activeNovel.id),
      ReaderDB.listGlossary(activeNovel.id),
      ReaderDB.getProgress(activeNovel.id)
    ]);

    chaptersMeta = meta;
    activeGlossary = glossary;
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
      skipPaginationRecalc: true
    });
    if (isMobileViewport()) closeDrawer();
    if (activeChapter) restoreScrollForChapter(activeChapter.key, options);
  }

  function renderAll() {
    renderSidebar();
    renderTopMeta();
    renderReader();
    renderLibraryTab();
    renderImportSelect();
    renderGlossaryTab();
    renderMediaPreviews();
    updateImportStats();
  }

  function coverPaletteIndex(str) {
    let hash = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    }
    return hash % 6;
  }

  function buildCoverMarkup(item) {
    const isWebtoon = item.mediaType === 'webtoon';
    const safeCover = item.cover && isSafeImageSrc(item.cover) ? item.cover : '';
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
      libraryOverview = await ReaderDB.getLibraryOverview();
    } catch {
      libraryOverview = [];
    }
    renderLibraryTab();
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

    const itemNames = new Set(
      [libraryItem.novel.title, ...(Array.isArray(libraryItem.novel.aliases) ? libraryItem.novel.aliases : [])]
        .map((s) => ReaderDB.normalizeTitle(s))
        .filter(Boolean)
    );
    if (!itemNames.size) return null;

    return (
      pool.find((tn) => {
        const tNames = [tn.title, tn.shortTitle, tn.koTitle].map((s) => ReaderDB.normalizeTitle(s)).filter(Boolean);
        return tNames.some((name) => itemNames.has(name));
      }) || null
    );
  }

  function renderLibraryTab() {
    if (!el.libraryGrid || !el.libraryFilters || !el.libraryStatsText) return;

    const allItems = Array.isArray(libraryOverview) ? libraryOverview : [];
    const novelCount = allItems.filter((it) => it.mediaType !== 'webtoon').length;
    const webtoonCount = allItems.filter((it) => it.mediaType === 'webtoon').length;

    if (el.btnLibraryMerge) {
      el.btnLibraryMerge.classList.toggle('hidden', allItems.length < 2);
    }

    if (!allItems.length) {
      el.libraryStatsText.textContent = '尚無作品・匯入 JSON 或點右上角掃描雲端更新';
    } else {
      const parts = [`共 ${allItems.length} 部`];
      if (novelCount) parts.push(`小說 ${novelCount}`);
      if (webtoonCount) parts.push(`條漫 ${webtoonCount}`);
      el.libraryStatsText.textContent = parts.join('・');
    }

    const filterDefs = [
      { id: 'all', label: '全部', count: allItems.length },
      { id: 'novel', label: '小說', count: novelCount },
      { id: 'webtoon', label: '條漫', count: webtoonCount }
    ];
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

    // Continue Reading hero card
    const withChapters = allItems.filter((it) => it.chapterCount > 0);
    const continueItem =
      withChapters
        .filter((it) => it.lastReadAt > 0)
        .sort((a, b) => b.lastReadAt - a.lastReadAt)[0] ||
      withChapters.find((it) => activeNovel && it.novel.id === activeNovel.id) ||
      null;

    if (el.libraryContinueWrap) {
      if (continueItem) {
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
        el.libraryContinueWrap.innerHTML = `
          <div class="card library-continue-card" data-open-novel="${escapeHtml(continueItem.novel.id)}" role="button" tabindex="0">
            <div class="library-continue-thumb">${buildCoverMarkup(continueItem)}</div>
            <div class="library-continue-info">
              <div class="library-continue-eyebrow">
                <span>繼續閱讀</span>
                <span class="media-pill ${isWebtoon ? 'is-webtoon' : ''}">${isWebtoon ? '條漫' : '小說'}</span>
              </div>
              <div class="library-continue-title">${escapeHtml(continueItem.novel.title)}</div>
              <div class="library-continue-meta">${escapeHtml(metaParts.join(' · '))}</div>
              <div class="library-progress-bar"><div class="library-progress-fill" style="width:${progRatio}%"></div></div>
            </div>
            <button class="btn btn-primary library-continue-cta" type="button">閱讀</button>
          </div>
        `;
        el.libraryContinueWrap.querySelector('[data-open-novel]')?.addEventListener('click', async () => {
          await saveCurrentScrollNow();
          await loadNovelContext(continueItem.novel.id);
          switchTab('reader');
        });
      } else {
        el.libraryContinueWrap.classList.add('hidden');
        el.libraryContinueWrap.innerHTML = '';
      }
    }

    // Filter + Search + Sort
    const q = (el.librarySearch?.value || '').trim().toLowerCase();
    let list = allItems.filter((it) => {
      if (libraryFilter === 'webtoon' && it.mediaType !== 'webtoon') return false;
      if (libraryFilter === 'novel' && it.mediaType === 'webtoon') return false;
      if (!q) return true;
      const hay = [it.novel.title, ...(Array.isArray(it.novel.aliases) ? it.novel.aliases : [])]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (librarySort === 'updated') {
      list = [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } else if (librarySort === 'title') {
      list = [...list].sort((a, b) => String(a.novel.title || '').localeCompare(String(b.novel.title || ''), 'zh-Hant'));
    } else {
      list = [...list].sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    el.libraryGrid.innerHTML = '';
    if (!allItems.length) {
      el.libraryGrid.innerHTML = `
        <div class="card library-empty-card">
          <div class="empty-icon">${iconSvg('library', 'ui-ico-xl')}</div>
          <h2>書庫目前是空的</h2>
          <p class="hint" style="margin:8px auto 16px;max-width:420px;">
            點右上角「掃描雲端更新」同步小說與條漫，或手動匯入本機 JSON 檔案。
          </p>
          <div class="inline-row wrap-row" style="justify-content:center;">
            <button id="btn-lib-empty-import" class="btn btn-primary" type="button">${iconSvg('import', 'ui-ico-sm')}<span>匯入 JSON 檔</span></button>
            <button id="btn-lib-empty-sync" class="btn btn-secondary" type="button">${iconSvg('cloudSync', 'ui-ico-sm')}<span>掃描雲端更新</span></button>
          </div>
        </div>
      `;
      el.libraryGrid.querySelector('#btn-lib-empty-import')?.addEventListener('click', () => el.inputImportLibrary.click());
      el.libraryGrid.querySelector('#btn-lib-empty-sync')?.addEventListener('click', () => runCloudSyncAction({ force: false }));
      return;
    }

    if (!list.length) {
      el.libraryGrid.innerHTML = `
        <div class="card library-empty-card">
          <p class="hint">目前篩選或搜尋條件下沒有符合的作品。</p>
        </div>
      `;
      return;
    }

    const trackerData = ReaderSync.loadTrackerStatus();
    const trackerNovels = trackerData && Array.isArray(trackerData.novels) ? trackerData.novels : [];
    const wfOverrides = ReaderSync.loadWaitfreeOverrides();

    list.forEach((item) => {
      const isWebtoon = item.mediaType === 'webtoon';
      const isActive = Boolean(activeNovel && item.novel.id === activeNovel.id);
      const card = document.createElement('article');
      card.className = `library-card ${isActive ? 'is-active' : ''}`;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const matchedTracker = findMatchingTrackerNovel(item, trackerNovels);
      const wf = matchedTracker ? ReaderSync.resolveWaitfreeState(matchedTracker, wfOverrides) : null;
      const wfBadgeHtml =
        wf && wf.supported && wf.shortBadgeText
          ? `<span class="library-waitfree-badge ${wf.isReady ? 'is-ready' : ''}">${escapeHtml(wf.shortBadgeText)}</span>`
          : '';

      const countLabel = `${item.chapterCount} 話`;
      let metaText = item.chapterCount ? `最新：${item.latestChapterTitle || ''}` : '尚無章節';
      let progRatio = 0;
      if (item.chapterCount > 0 && item.lastReadAt > 0 && item.progress?.lastChapterTitle) {
        const chIdx = item.currentChapterIndex >= 0 ? item.currentChapterIndex + 1 : 1;
        const pct = Math.round((item.currentChapterPercent || 0) * 100);
        metaText = `讀到 ${item.progress.lastChapterTitle}${pct > 2 ? ` (${pct}%)` : ''}`;
        progRatio = Math.min(100, Math.round(((chIdx - 1 + (item.currentChapterPercent || 0)) / item.chapterCount) * 100));
      }

      card.innerHTML = `
        <div class="library-cover">
          <span class="library-type-badge ${isWebtoon ? 'is-webtoon' : ''}">${isWebtoon ? '條漫' : '小說'}</span>
          <span class="library-count-badge">${escapeHtml(countLabel)}</span>
          ${wfBadgeHtml}
          ${buildCoverMarkup(item)}
        </div>
        <div class="library-card-body">
          <div class="library-card-title">${escapeHtml(item.novel.title)}</div>
          <div class="library-card-meta">${escapeHtml(metaText)}</div>
          <div class="library-progress-bar"><div class="library-progress-fill" style="width:${progRatio}%"></div></div>
        </div>
      `;

      const openBook = async () => {
        await saveCurrentScrollNow();
        await loadNovelContext(item.novel.id);
        switchTab('reader');
      };
      card.addEventListener('click', openBook);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openBook();
        }
      });

      el.libraryGrid.appendChild(card);
    });
  }

  function renderSidebar() {
    const canMerge = novels.length >= 2 && Boolean(activeNovel);
    el.btnSidebarMergeNovel?.classList.toggle('hidden', !canMerge);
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
            openChapterByKey(ch.key);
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
          switchTab('reader');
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
    el.activeNovelTitle.textContent = activeNovel ? activeNovel.title : '空白書庫';
    const idx = activeChapter ? chaptersMeta.findIndex((c) => c.key === activeChapter.key) : -1;
    const progressPart = idx >= 0 ? ` · ${idx + 1} / ${chaptersMeta.length}` : '';
    el.activeChapterSubtitle.textContent = activeChapter
      ? `${activeChapter.title}${progressPart}`
      : activeNovel
        ? `詞彙表 ${activeGlossary.length} 筆・請匯入或選擇章節`
        : '純空殼閱讀器・請先匯入本機 JSON 檔';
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
            <button id="btn-empty-import-dyn" class="btn btn-primary btn-lg">${iconSvg('import')}<span>匯入小說 JSON 檔（支援增量合併）</span></button>
            <button id="btn-empty-go-import-dyn" class="btn btn-secondary">${iconSvg('translate', 'ui-ico-sm')}<span>手動匯入／翻譯單話</span></button>
          </div>
          <div class="empty-guide">
            <p class="hint"><strong>離線使用說明：</strong>支援匯入電腦版完整備份 JSON 或增量更新包；在 iPhone Safari 點「分享 → 加入主畫面」後，斷網也能直接開啟並接續上次閱讀進度。</p>
          </div>
        </div>
      `;
      el.readerContent.querySelector('#btn-empty-import-dyn')?.addEventListener('click', () => {
        el.inputImportLibrary.click();
      });
      el.readerContent.querySelector('#btn-empty-go-import-dyn')?.addEventListener('click', () => {
        switchTab('import');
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
          <div class="webtoon-header-meta">
            <span class="media-pill is-webtoon">條漫</span>
            <span>${escapeHtml(activeNovel.title)}</span>
            ${stripBlocks.length ? `<span>· ${stripBlocks.length} 條</span>` : ''}
          </div>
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
              `<img class="webtoon-strip" src="${escapeHtml(blk.src)}" alt="${escapeHtml(blk.alt || `${activeChapter.title} 第 ${i + 1} 條`)}" loading="lazy" decoding="async" />`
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

    const visibleBlocks = activeChapter.paragraphs.filter((p) => p && p.type !== 'blank').length;

    let html = `
      <h1 class="chapter-heading">${escapeHtml(activeChapter.title)}</h1>
      <div class="chapter-meta-bar">
        <span>${escapeHtml(activeNovel.title)}・共 ${visibleBlocks} 段${dateStr ? `・${dateStr}` : ''}</span>
        <span>${sourceLink}</span>
      </div>
    `;

    if (activeChapter.summary) {
      html += `<div class="chapter-summary-box"><strong>本章摘要：</strong>${escapeHtml(activeChapter.summary)}</div>`;
    }

    activeChapter.paragraphs.forEach((p, idx) => {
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

      html += `
        <div class="${classes.join(' ')}" data-idx="${idx}">
          <div class="para-zh">${renderRichText(p.zh || p.ko)}${inlineKoBtn}</div>
          ${p.ko && mode !== 'zh-only' ? `<div class="para-ko ${showKo ? '' : 'hidden'}">${renderRichText(p.ko)}</div>` : ''}
        </div>
      `;
    });

    if (paged) {
      html += '<span id="reader-end-sentinel" aria-hidden="true"></span>';
    }

    el.readerContent.innerHTML = html;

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

  function renderImportSelect() {
    el.importNovelSelect.innerHTML = '';
    if (!novels.length) {
      el.importNovelSelect.innerHTML = '<option value="">（請先點右側新建）</option>';
      return;
    }
    novels.forEach((n) => {
      const opt = document.createElement('option');
      opt.value = n.id;
      opt.textContent = n.title;
      if (activeNovel && n.id === activeNovel.id) opt.selected = true;
      el.importNovelSelect.appendChild(opt);
    });
  }

  function renderMediaPreviews() {
    if (!pendingMedia.length) {
      el.imagePreviewGrid.classList.add('hidden');
      el.btnClearImages.classList.add('hidden');
      el.imagePreviewGrid.innerHTML = '';
      return;
    }

    el.imagePreviewGrid.classList.remove('hidden');
    el.btnClearImages.classList.remove('hidden');
    el.imagePreviewGrid.innerHTML = '';

    pendingMedia.forEach((item, idx) => {
      const card = document.createElement('div');
      if (item.mimeType === 'application/pdf') {
        card.className = 'image-thumb pdf-thumb';
        card.innerHTML = `
          <span class="pdf-thumb-icon">${iconSvg('file', 'ui-ico-lg')}</span>
          <span class="pdf-thumb-name">${escapeHtml(item.name || 'PDF 檔案')}</span>
          <button class="image-thumb-del" title="移除此檔" aria-label="移除此檔">${iconSvg('close', 'ui-ico-sm')}</button>
        `;
      } else {
        card.className = 'image-thumb';
        card.innerHTML = `
          <img src="${item.dataUrl}" alt="截圖 ${idx + 1}" />
          <span class="image-thumb-order">第 ${idx + 1} 張</span>
          <button class="image-thumb-del" title="移除這張" aria-label="移除這張">${iconSvg('close', 'ui-ico-sm')}</button>
        `;
      }
      card.querySelector('.image-thumb-del').addEventListener('click', () => {
        pendingMedia.splice(idx, 1);
        renderMediaPreviews();
        updateImportStats();
      });
      el.imagePreviewGrid.appendChild(card);
    });
  }

  function renderGlossaryTab() {
    const canMerge = novels.length >= 2 && Boolean(activeNovel);
    el.btnMergeNovel?.classList.toggle('hidden', !canMerge);
    if (!activeNovel) {
      el.metaTitle.value = '';
      el.metaGenre.value = '';
      el.metaSummary.value = '';
      el.glossaryTbody.innerHTML = '<tr><td colspan="4" class="muted">請先匯入或新增一部小說</td></tr>';
      return;
    }

    el.metaTitle.value = activeNovel.title;
    el.metaGenre.value = activeNovel.style || DEFAULT_STYLE;
    el.metaSummary.value = activeNovel.summary || '';

    const q = (el.glossarySearch.value || '').trim().toLowerCase();
    const filtered = activeGlossary.filter(
      (g) =>
        !q ||
        g.ko.toLowerCase().includes(q) ||
        g.zh.toLowerCase().includes(q) ||
        (g.note || '').toLowerCase().includes(q)
    );

    if (!filtered.length) {
      el.glossaryTbody.innerHTML = '<tr><td colspan="4" class="muted">目前沒有符合的詞彙。</td></tr>';
      return;
    }

    el.glossaryTbody.innerHTML = '';
    filtered.forEach((item) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${escapeHtml(item.ko)}</strong></td>
        <td>${escapeHtml(item.zh)}</td>
        <td class="muted">${escapeHtml(item.note || '')}</td>
        <td><button class="btn btn-sm btn-danger-ghost">刪除</button></td>
      `;
      tr.querySelector('button').addEventListener('click', async () => {
        await ReaderDB.deleteTerm(item.key);
        activeGlossary = await ReaderDB.listGlossary(activeNovel.id);
        renderGlossaryTab();
        renderTopMeta();
        showToast('已刪除詞彙');
      });
      el.glossaryTbody.appendChild(tr);
    });
  }

  function updateImportStats() {
    const pdfCount = pendingMedia.filter((m) => m.mimeType === 'application/pdf').length;
    const imgCount = pendingMedia.length - pdfCount;
    const paras = splitParagraphs(el.importKoText.value);
    const parts = [];
    if (pdfCount) parts.push(`${pdfCount} 份 PDF`);
    if (imgCount) parts.push(`${imgCount} 張截圖`);
    if (paras.length || !parts.length) parts.push(`${paras.length} 段文字`);
    el.importStats.textContent = parts.join('・');
  }

  async function createNovel(title) {
    const clean = (title || '').trim();
    if (!clean) return null;
    const novel = {
      id: ReaderDB.uid('novel'),
      title: clean,
      style: DEFAULT_STYLE,
      summary: '',
      createdAt: Date.now()
    };
    await ReaderDB.saveNovel(novel);
    await loadNovelContext(novel.id);
    return novel;
  }

  function formatGlossary(glossaryList) {
    return glossaryList && glossaryList.length
      ? glossaryList.map((g) => `- ${g.ko} → ${g.zh}${g.note ? `（${g.note}）` : ''}`).join('\n')
      : '（目前無既有詞彙）';
  }

  function buildLayoutRules() {
    return `【嚴格保留原版排版規則】
1. 一般敘述／對話：type="paragraph"，align="left"。
2. 靠右對齊的詩句／低語／特殊聲音：type="paragraph"，align="right"（多行用 \\n 連接）。
3. 置中標題或置中句：type="paragraph"，align="center"。
4. 黑框系統通知／警示盒／規則框：type="box"，框內多行以 \\n 分隔。
5. 明顯留白／停頓空行：插入一筆 type="blank"（ko 與 zh 皆為空字串）。
6. 場景分隔線（如 * * *）：type="divider"。
7. 斜體或粗體強調：設 italic=true 或 bold=true。
8. 行內特殊標記：<alert>螢光警示</alert>、<red>紅字</red>、<s>刪除線</s>、<i>斜體</i>、<b>粗體</b>。`;
  }

  function buildTextPrompt(novel, glossaryList, paragraphs, forManualCopy = false) {
    const glossaryLines = formatGlossary(glossaryList);
    const styleRule = novel?.style || DEFAULT_STYLE;
    const prevSummary = novel?.summary ? `\n【前情提要】\n${novel.summary}\n` : '';
    const numberedText = paragraphs.map((p, i) => `[${i + 1}] ${p}`).join('\n');

    if (forManualCopy) {
      return `你是一位專業的韓文小說台灣繁體中文文學譯者。請將以下韓文小說章節翻譯成自然流暢的台灣繁體中文。

【文風與格式要求】
1. ${styleRule}
2. 嚴格遵守下方詞彙表的固定譯名與稱謂。
3. 維持與原文相同的段落編號（[1]、[2]...），一段對一段翻譯。
4. 翻譯完成後，在最下方列出「新出現的人名／專有名詞建議」。
${prevSummary}
【既有詞彙表】
${glossaryLines}

【本章韓文原文】
${numberedText}`;
    }

    return `你是一位專業的韓文小說台灣繁體中文文學譯者。請將下方編號的韓文小說段落完整翻譯為自然流暢的台灣繁體中文。

【文風與翻譯原則】
- ${styleRule}
- 嚴格遵守既有詞彙表中的固定譯名與稱謂設定。
- translated_paragraphs 陣列長度必須與輸入段落數完全一致（共 ${paragraphs.length} 段）。
- chapter_summary 用 2～3 句繁體中文總結本章核心劇情。
- new_terms 列出本章新出現的重要人名、地名、稱謂或專有名詞（最多 12 筆）。
${prevSummary}
【既有詞彙表】
${glossaryLines}

【本章韓文原文（共 ${paragraphs.length} 段）】
${numberedText}`;
  }

  function buildMediaPrompt(novel, glossaryList, mediaList, forManualCopy = false) {
    const glossaryLines = formatGlossary(glossaryList);
    const styleRule = novel?.style || DEFAULT_STYLE;
    const prevSummary = novel?.summary ? `\n【前情提要】\n${novel.summary}\n` : '';
    const hasPdf = mediaList.some((m) => m.mimeType === 'application/pdf');
    const mediaDesc = hasPdf ? '列印的整話韓文小說 PDF' : `${mediaList.length || 1} 張韓文小說截圖`;
    const ignoreRule = '忽略頁尾亂碼浮水印、網頁按鈕與頁碼；若有多張截圖重疊請自動去重。';

    if (forManualCopy) {
      return `你是一位專業的韓文小說台灣繁體中文文學譯者。我會附上${mediaDesc}，請完整閱讀正文、翻譯成台灣繁體中文，並以單一 JSON 程式碼區塊輸出。

【重要規則】
1. ${styleRule}
2. ${ignoreRule}
3. 嚴格遵守下方詞彙表的固定譯名與稱謂。
${buildLayoutRules()}

請輸出單一 JSON 程式碼區塊：
{
  "blocks": [
    { "type": "paragraph", "align": "left", "italic": false, "bold": false, "ko": "韓文", "zh": "繁體中文" }
  ],
  "chapter_summary": "2~3句本章摘要",
  "new_terms": [ { "ko": "韓文", "zh": "中文", "note": "備註" } ]
}
${prevSummary}
【既有詞彙表】
${glossaryLines}`;
    }

    return `你是一位專業的韓文小說台灣繁體中文文學譯者。以下附上${mediaDesc}。請辨識韓文正文，翻譯為自然流暢的台灣繁體中文，並保留原版視覺排版。

【重要規則】
- ${styleRule}
- ${ignoreRule}
- 嚴格遵守既有詞彙表中的固定譯名與稱謂。
${buildLayoutRules()}
- chapter_summary 用 2～3 句繁體中文總結本章劇情。
- new_terms 列出本章新出現的重要詞彙（最多 12 筆）。
${prevSummary}
【既有詞彙表】
${glossaryLines}`;
  }

  function parseManualTranslation(zhRaw, koParas) {
    const trimmed = (zhRaw || '').trim();
    if (!trimmed) return { blocks: null, summary: '', newTerms: [] };

    try {
      const cleaned = trimmed.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      const obj = JSON.parse(cleaned);
      if (Array.isArray(obj.blocks)) {
        return {
          blocks: obj.blocks.map(ReaderDB.normalizeParagraphBlock),
          summary: obj.chapter_summary || '',
          newTerms: Array.isArray(obj.new_terms) ? obj.new_terms : []
        };
      }
      if (Array.isArray(obj.translated_paragraphs)) {
        return {
          blocks: obj.translated_paragraphs.map((zh, i) => ({
            type: 'paragraph',
            align: 'left',
            italic: false,
            bold: false,
            ko: koParas[i] || '',
            zh
          })),
          summary: obj.chapter_summary || '',
          newTerms: Array.isArray(obj.new_terms) ? obj.new_terms : []
        };
      }
    } catch {
      // Plain text fallback
    }

    const lines = splitParagraphs(trimmed).map((line) => line.replace(/^\[\d+\]\s*/, '').trim());
    const maxLen = Math.max(koParas.length, lines.length);
    const blocks = [];
    for (let i = 0; i < maxLen; i++) {
      blocks.push({ type: 'paragraph', align: 'left', italic: false, bold: false, ko: koParas[i] || '', zh: lines[i] || '' });
    }
    return { blocks, summary: '', newTerms: [] };
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('檔案讀取失敗'));
      reader.readAsDataURL(file);
    });
  }

  function parseDataUrl(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
    if (!match) return null;
    return { mimeType: match[1], data: match[2] };
  }

  async function addMediaFiles(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type === 'application/pdf' || f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.pdf')
    );
    if (!files.length) return;

    for (const file of files) {
      const dataUrl = await fileToDataUrl(file);
      const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
      pendingMedia.push({ name: file.name, mimeType, dataUrl });
      if (mimeType === 'application/pdf' && !el.importChapterTitle.value.trim()) {
        el.importChapterTitle.value = file.name.replace(/\.pdf$/i, '');
      }
    }
    renderMediaPreviews();
    updateImportStats();
    showToast(`已加入 ${files.length} 個檔案`);
  }

  async function runGeminiTranslation() {
    const apiKey = (aiSettings.apiKey || '').trim();
    if (!apiKey) {
      showToast('請先在「設定」填入 Gemini API Key，或使用方式 B 免費模式。');
      await openSettingsModal();
      return;
    }

    const useMedia = pendingMedia.length > 0;
    const koParas = splitParagraphs(el.importKoText.value);
    if (!useMedia && !koParas.length) {
      showToast('請先放入 PDF、截圖，或貼上韓文原文');
      return;
    }

    let novel = novels.find((n) => n.id === el.importNovelSelect.value);
    if (!novel) {
      const name = prompt('請先輸入這部小說的名稱：', '我的韓文小說');
      if (!name || !name.trim()) return;
      novel = await createNovel(name.trim());
    }

    const targetGlossary = novel.id === activeNovel?.id ? activeGlossary : await ReaderDB.listGlossary(novel.id);
    const existingMeta = novel.id === activeNovel?.id ? chaptersMeta : await ReaderDB.listChaptersMeta(novel.id);
    const chapterTitle = el.importChapterTitle.value.trim() || `第 ${existingMeta.length + 1} 話`;

    const btn = document.getElementById('btn-auto-translate');
    btn.disabled = true;
    el.translateProgress.classList.remove('hidden');
    el.newTermsBox.classList.add('hidden');

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(aiSettings.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts = [];
      let schemaProperties = {};
      let requiredFields = ['translated_paragraphs'];

      if (useMedia) {
        el.translateProgress.textContent = `正在透過 ${aiSettings.model} 讀取原版排版並精翻...`;
        parts.push({ text: buildMediaPrompt(novel, targetGlossary, pendingMedia, false) });
        for (const item of pendingMedia) {
          const parsedMedia = parseDataUrl(item.dataUrl);
          if (parsedMedia) {
            parts.push({ inlineData: { mimeType: parsedMedia.mimeType, data: parsedMedia.data } });
          }
        }
        schemaProperties = {
          blocks: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                type: { type: 'STRING' },
                align: { type: 'STRING' },
                italic: { type: 'BOOLEAN' },
                bold: { type: 'BOOLEAN' },
                ko: { type: 'STRING' },
                zh: { type: 'STRING' }
              },
              required: ['type', 'ko', 'zh']
            }
          },
          chapter_summary: { type: 'STRING' },
          new_terms: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { ko: { type: 'STRING' }, zh: { type: 'STRING' }, note: { type: 'STRING' } },
              required: ['ko', 'zh']
            }
          }
        };
        requiredFields = ['blocks'];
      } else {
        el.translateProgress.textContent = `正在透過 ${aiSettings.model} 精翻 ${koParas.length} 個段落...`;
        parts.push({ text: buildTextPrompt(novel, targetGlossary, koParas, false) });
        schemaProperties = {
          translated_paragraphs: { type: 'ARRAY', items: { type: 'STRING' } },
          chapter_summary: { type: 'STRING' },
          new_terms: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { ko: { type: 'STRING' }, zh: { type: 'STRING' }, note: { type: 'STRING' } },
              required: ['ko', 'zh']
            }
          }
        };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
            responseSchema: { type: 'OBJECT', properties: schemaProperties, required: requiredFields }
          }
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `HTTP ${response.status}`);
      }

      const data = await response.json();
      const rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJsonText) throw new Error('模型未回傳翻譯內容');

      const parsed = JSON.parse(rawJsonText);
      let aligned = [];
      if (useMedia && Array.isArray(parsed.blocks)) {
        aligned = parsed.blocks.map(ReaderDB.normalizeParagraphBlock);
      } else {
        const zhParas = parsed.translated_paragraphs || [];
        const maxLen = Math.max(koParas.length, zhParas.length);
        for (let i = 0; i < maxLen; i++) {
          aligned.push({ type: 'paragraph', align: 'left', italic: false, bold: false, ko: koParas[i] || '', zh: zhParas[i] || '' });
        }
      }

      const savedCh = await ReaderDB.saveChapter(novel.id, {
        title: chapterTitle,
        summary: parsed.chapter_summary || '',
        paragraphs: aligned
      });
      if (parsed.chapter_summary) {
        await ReaderDB.saveNovel({ ...novel, summary: parsed.chapter_summary });
      }

      pendingMedia = [];
      el.importKoText.value = '';
      await loadNovelContext(novel.id, savedCh.key);

      const existingKo = new Set(targetGlossary.map((g) => g.ko.trim().toLowerCase()));
      pendingNewTerms = (parsed.new_terms || []).filter(
        (t) => t.ko && t.zh && !existingKo.has(t.ko.trim().toLowerCase())
      );

      if (pendingNewTerms.length > 0) {
        el.translateProgress.innerHTML = `<span class="inline-status-msg">${iconSvg('check', 'ui-ico-sm')}<span>精翻完成！下方有 ${pendingNewTerms.length} 個新詞彙建議。</span></span>`;
        renderNewTermsBox();
      } else {
        el.translateProgress.classList.add('hidden');
        showToast('精翻完成！已切換至閱讀器');
        switchTab('reader');
      }
    } catch (err) {
      el.translateProgress.innerHTML = `<span class="inline-status-msg">${iconSvg('alert', 'ui-ico-sm')}<span>翻譯失敗：${escapeHtml(err.message)}</span></span>`;
    } finally {
      btn.disabled = false;
    }
  }

  function renderNewTermsBox() {
    el.newTermsBox.classList.remove('hidden');
    el.newTermsList.innerHTML = '';
    pendingNewTerms.forEach((t, idx) => {
      const label = document.createElement('label');
      label.className = 'term-chip';
      label.innerHTML = `
        <input type="checkbox" checked data-term-idx="${idx}" />
        <strong>${escapeHtml(t.ko)}</strong>
        <span>→ ${escapeHtml(t.zh)}</span>
        ${t.note ? `<span class="muted">(${escapeHtml(t.note)})</span>` : ''}
      `;
      el.newTermsList.appendChild(label);
    });
  }

  async function refreshStorageStatus() {
    const st = await ReaderDB.getStorageStatus();
    if (st.persisted === true) {
      el.storageStatusPill.textContent = '已啟用持久儲存';
      el.storageStatusPill.classList.add('ready');
    } else if (st.persisted === false) {
      el.storageStatusPill.textContent = '標準儲存（建議加入主畫面）';
      el.storageStatusPill.classList.remove('ready');
    } else {
      el.storageStatusPill.textContent = 'IndexedDB';
    }
    const totalChapters = novels.length ? `${novels.length} 部小說` : '空白書庫';
    el.storageUsageText.textContent = `目前本機狀態：${totalChapters}・已用空間 ${formatBytes(st.usageBytes)}`;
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
    el.settingApiKey.value = aiSettings.apiKey || '';
    el.settingModel.value = aiSettings.model || 'gemini-2.5-flash';
    el.settingGasUrl.value = cloudSyncSettings.gasUrl || '';
    if (el.settingGasToken) el.settingGasToken.value = cloudSyncSettings.token || '';
    const [, manifestList] = await Promise.all([refreshStorageStatus(), ReaderDB.listSyncManifest()]);
    if (el.cloudSyncMetaText) {
      el.cloudSyncMetaText.textContent = `本機同步紀錄：${manifestList.length} 個檔案`;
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
    if (!el.trackerNovelList || !el.trackerMetaText || !el.trackerSummary) return;

    const data = ReaderSync.loadTrackerStatus();
    if (!data || !Array.isArray(data.novels)) {
      el.trackerSummary.classList.add('hidden');
      el.trackerSummary.innerHTML = '';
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
    const modeNote = data.webChecked ? '已核對線上最新' : '離線掃描模式';
    const cdpNote = data.cdpChecked ? '・已含個人等待免費倒數' : '';
    el.trackerMetaText.textContent = `最後掃描：${data.generatedAtLabel || '未知'}（${modeNote}${cdpNote}）`;

    el.trackerSummary.classList.remove('hidden');
    el.trackerSummary.innerHTML = `
      <div class="tracker-stat-card">
        <div class="tracker-stat-lbl">追蹤作品數</div>
        <div class="tracker-stat-val">${Number(s.novelCount || allNovels.length)}</div>
      </div>
      ${
        hasAnyWaitfree
          ? `<div class="tracker-stat-card">
              <div class="tracker-stat-lbl">可免費領取</div>
              <div class="tracker-stat-val ${freeReadyCount ? 'is-ok' : ''}">${freeReadyCount}</div>
            </div>`
          : ''
      }
      <div class="tracker-stat-card">
        <div class="tracker-stat-lbl">待補抓缺話</div>
        <div class="tracker-stat-val ${s.totalMissing ? 'is-danger' : ''}">${Number(s.totalMissing || 0)}</div>
      </div>
      <div class="tracker-stat-card">
        <div class="tracker-stat-lbl">待翻譯 PDF</div>
        <div class="tracker-stat-val ${s.totalUntranslated ? 'is-warn' : ''}">${Number(s.totalUntranslated || 0)}</div>
      </div>
      <div class="tracker-stat-card">
        <div class="tracker-stat-lbl">線上新更新</div>
        <div class="tracker-stat-val ${s.totalNewEpisodes ? 'is-primary' : ''}">${s.totalNewEpisodes ? '+' + Number(s.totalNewEpisodes) : '0'}</div>
      </div>
    `;

    if (el.trackerFilters) {
      el.trackerFilters.classList.remove('hidden');
      const filterDefs = [
        { id: 'all', label: '全部', count: allNovels.length },
        ...(hasAnyWaitfree ? [{ id: 'free', label: '可免費領取', count: freeReadyCount }] : []),
        { id: 'update', label: '有新話', count: allNovels.filter((n) => n.hasUpdate).length },
        { id: 'missing', label: '有缺話', count: allNovels.filter((n) => (n.missingCount || 0) > 0).length },
        { id: 'untranslated', label: '待翻譯', count: allNovels.filter((n) => (n.untranslatedCount || 0) > 0).length }
      ];
      el.trackerFilters.innerHTML = filterDefs
        .map(
          (f) => `
          <button class="tracker-filter-btn ${trackerFilter === f.id ? 'active' : ''}" type="button" data-tracker-filter="${f.id}">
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
          ? '🎁 <strong>可免費閱讀</strong>'
          : wf.hasTimer
            ? `⏳ <strong>${escapeHtml(wf.countdownText)}</strong>${wf.nextFreeTimeLabel ? `（預計 ${escapeHtml(wf.nextFreeTimeLabel)}）` : ''}`
            : `等待免費（${escapeHtml(wf.periodLabel)}）· 點右側開始倒數`;

        waitfreeBarHtml = `
          <div class="tracker-waitfree-bar ${barCls}">
            <div class="tracker-waitfree-main">
              <span>${mainTxt}</span>
              ${chips.join('')}
            </div>
            <div class="tracker-waitfree-actions">
              <button class="btn btn-sm btn-secondary" type="button" data-reset-waitfree="${escapeHtml(n.id)}" data-period="${wf.periodMinutes || 1440}">剛用完免費券</button>
              ${wf.isManualOverride ? `<button class="btn btn-sm btn-ghost" type="button" data-clear-waitfree="${escapeHtml(n.id)}">恢復雲端</button>` : ''}
            </div>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="tracker-card-top">
          <div class="tracker-card-head">
            <h3 class="tracker-card-title">${n.mediaType === 'webtoon' ? '<span class="media-pill is-webtoon" style="margin-right:6px;vertical-align:middle;">條漫</span>' : ''}${escapeHtml(n.title || '')}</h3>
            ${subParts.length ? `<div class="tracker-card-sub">${subParts.join(' · ')}</div>` : ''}
          </div>
          <div class="tracker-badges">${badgesHtml}</div>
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
          ${
            safeUrl
              ? `<a class="btn btn-sm btn-secondary tracker-ext-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${iconSvg('externalLink', 'ui-ico-sm')}<span>前往作品頁</span></a>`
              : ''
          }
        </div>
      `;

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

  async function syncTrackerOnlyAction() {
    if (trackerSyncRunning) return;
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
    const ico = btn?.querySelector('.ui-ico');
    const lbl = btn?.querySelector('span');
    if (btn) btn.disabled = true;
    if (ico) ico.classList.add('is-spinning');
    if (lbl) lbl.textContent = '同步中…';

    try {
      await ReaderSync.fetchTrackerStatusOnly({ gasUrl, token });
      renderTrackerTab();
      showToast('已更新追更儀表板狀態');
    } catch (err) {
      showToast(`同步追更失敗：${err.message}`, 4500);
    } finally {
      trackerSyncRunning = false;
      if (btn) btn.disabled = false;
      if (ico) ico.classList.remove('is-spinning');
      if (lbl) lbl.textContent = '同步追更狀態';
    }
  }

  function setCloudSyncBusy(busy, label = '掃描雲端更新') {
    cloudSyncRunning = busy;
    if (el.btnCloudSync) {
      el.btnCloudSync.disabled = busy;
      el.btnCloudSync.classList.toggle('is-syncing', busy);
      const ico = el.btnCloudSync.querySelector('.sync-ico');
      const txt = el.btnCloudSync.querySelector('.topbar-sync-label');
      if (ico) ico.classList.toggle('is-spinning', busy);
      if (txt) txt.textContent = label;
    }
    if (el.btnForceCloudSync) {
      el.btnForceCloudSync.disabled = busy;
    }
    if (el.cloudSyncBanner) {
      el.cloudSyncBanner.classList.toggle('hidden', !busy);
    }
  }

  async function runCloudSyncAction({ force = false } = {}) {
    if (cloudSyncRunning) return;
    const gasUrl = String(cloudSyncSettings.gasUrl || '').trim();
    const token = String(cloudSyncSettings.token || '').trim();
    if (!gasUrl || !token) {
      showToast('請先設定 GAS Web App 網址與存取密鑰（Token）');
      await openSettingsModal();
      if (!gasUrl) el.settingGasUrl.focus();
      else el.settingGasToken?.focus();
      return;
    }

    setCloudSyncBusy(true, force ? '強制重掃中…' : '掃描中…');
    if (el.cloudSyncBannerText) {
      el.cloudSyncBannerText.textContent = force ? '強制掃描雲端清單中…' : '掃描清單中…';
    }

    try {
      await saveCurrentScrollNow();
      const hadActiveNovel = Boolean(activeNovel);
      const prevNovelId = activeNovel?.id || null;
      const prevChapterKey = activeChapter?.key || null;

      const result = await ReaderSync.runCloudSync({
        gasUrl,
        token,
        force,
        db: ReaderDB,
        onProgress: (prog) => {
          if (el.cloudSyncBannerText && prog?.message) {
            el.cloudSyncBannerText.textContent = prog.message;
          }
          const txt = el.btnCloudSync?.querySelector('.topbar-sync-label');
          if (txt && prog?.total > 0) {
            txt.textContent = `${prog.current}/${prog.total}`;
          }
        }
      });

      const targetNovelId = hadActiveNovel ? prevNovelId : result.primaryNovelId;
      const keepChapterKey = hadActiveNovel && targetNovelId === prevNovelId ? prevChapterKey : null;
      await loadNovelContext(targetNovelId, keepChapterKey);
      renderTrackerTab();

      if (!el.settingsModal.classList.contains('hidden') && el.cloudSyncMetaText) {
        const manifestList = await ReaderDB.listSyncManifest();
        el.cloudSyncMetaText.textContent = `本機同步紀錄：${manifestList.length} 個檔案`;
      }

      showToast(result.summaryText || '雲端掃描完成', 4500);
    } catch (err) {
      showToast(`雲端同步失敗：${err.message}`, 4500);
    } finally {
      setCloudSyncBusy(false, '掃描雲端更新');
    }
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

    el.btnSidebarGoLibrary?.addEventListener('click', () => {
      if (isMobileViewport()) closeDrawer();
      switchTab('library');
    });
    el.librarySearch?.addEventListener('input', renderLibraryTab);
    el.librarySort?.addEventListener('change', () => {
      librarySort = el.librarySort.value || 'recent';
      renderLibraryTab();
    });
    el.btnLibraryMerge?.addEventListener('click', openMergeNovelModal);
    el.btnLibraryImport?.addEventListener('click', () => el.inputImportLibrary.click());
    el.btnLibraryNew?.addEventListener('click', () => {
      document.getElementById('btn-new-novel')?.click();
    });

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

    // Paged Mode: Touch swipe, long-press Korean reveal, and tap zones (left 30% / center 40% / right 30%)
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
        gesture.active = true;
        gesture.startX = t.clientX;
        gesture.startY = t.clientY;
        gesture.startTime = Date.now();
        gesture.dx = 0;
        gesture.dragging = false;
        clearLongPress();

        if (uiSettings.readingMode === 'tap' && !e.target.closest('.para-ko-btn, .chapter-img-frame, a, button')) {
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
      if (e.key === 'Escape' && el.imageLightbox && !el.imageLightbox.classList.contains('hidden')) {
        closeImageLightbox();
      }
    });

    el.readerViewport.addEventListener('click', (e) => {
      if (!activeChapter) return;
      if (Date.now() < gesture.suppressClickUntil) return;
      if (e.target.closest('a, button, .para-ko-btn, .chapter-img-frame')) return;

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

    // Theme & reading controls
    const toggleTheme = async () => {
      uiSettings.theme = uiSettings.theme === 'dark' ? 'light' : 'dark';
      await persistUiSettings();
    };
    el.btnThemeToggle.addEventListener('click', toggleTheme);
    document.getElementById('sheet-theme-toggle').addEventListener('click', toggleTheme);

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

    document.getElementById('sheet-reset-typo').addEventListener('click', async () => {
      uiSettings.fontFamily = DEFAULT_UI.fontFamily;
      uiSettings.fontSize = DEFAULT_UI.fontSize;
      uiSettings.lineHeight = DEFAULT_UI.lineHeight;
      uiSettings.padX = DEFAULT_UI.padX;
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
    document.getElementById('btn-sidebar-import').addEventListener('click', triggerLibraryImport);
    document.getElementById('btn-topbar-import').addEventListener('click', triggerLibraryImport);
    document.getElementById('btn-empty-import-json')?.addEventListener('click', triggerLibraryImport);
    document.getElementById('btn-import-library-merge').addEventListener('click', triggerLibraryImport);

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
            if (!targetNovelId && !isWebtoonFile) {
              targetNovelId = stats.primaryNovelId;
              const created = await ReaderDB.getNovel(targetNovelId);
              targetNovelTitle = created?.title || targetNovelTitle;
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
      switchTab('reader');
      if (isMobileViewport()) closeDrawer();
    });

    // Progress Export / Import (lightweight, no novel text)
    document.getElementById('btn-export-progress').addEventListener('click', async () => {
      await saveCurrentScrollNow();
      const data = await ReaderDB.exportProgressAndSettings();
      downloadJsonFile(`kkp-progress-${new Date().toISOString().slice(0, 10)}.json`, data);
      showToast('已匯出閱讀進度與設定（不含正文）');
    });

    document.getElementById('btn-import-progress').addEventListener('click', () => {
      el.inputImportProgress.click();
    });

    el.inputImportProgress.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const res = await ReaderDB.importProgressAndSettings(data);
        const loadedUi = await ReaderDB.getSetting('ui', {});
        uiSettings = { ...DEFAULT_UI, ...loadedUi };
        applySettingsToUI();
        await loadNovelContext(uiSettings.activeNovelId || activeNovel?.id);
        showToast(`已還原 ${res.mergedCount} 部小說的閱讀進度與設定`);
      } catch (err) {
        showToast(`進度匯入失敗：${err.message}`);
      }
      e.target.value = '';
    });

    // Full Library Export
    document.getElementById('btn-export-full-json').addEventListener('click', async () => {
      await saveCurrentScrollNow();
      const payload = await ReaderDB.exportFullLibrary(activeNovel?.id, activeChapter?.key);
      downloadJsonFile(`kkp-library-backup-${new Date().toISOString().slice(0, 10)}.json`, payload);
      showToast('已匯出完整書庫 JSON');
    });

    // New Novel
    const promptNewNovel = async () => {
      const title = prompt('輸入新小說的書名：');
      if (title && title.trim()) {
        await createNovel(title.trim());
        showToast(`已建立小說「${title.trim()}」`);
      }
    };
    document.getElementById('btn-new-novel').addEventListener('click', promptNewNovel);
    document.getElementById('btn-quick-new-novel').addEventListener('click', promptNewNovel);

    // Media dropzone / paste
    el.imageDropzone.addEventListener('click', () => el.inputImageFiles.click());
    el.inputImageFiles.addEventListener('change', (e) => {
      addMediaFiles(e.target.files);
      e.target.value = '';
    });
    el.imageDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.imageDropzone.classList.add('dragover');
    });
    el.imageDropzone.addEventListener('dragleave', () => el.imageDropzone.classList.remove('dragover'));
    el.imageDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.imageDropzone.classList.remove('dragover');
      addMediaFiles(e.dataTransfer.files);
    });
    el.btnClearImages.addEventListener('click', () => {
      pendingMedia = [];
      renderMediaPreviews();
      updateImportStats();
    });
    el.importKoText.addEventListener('input', updateImportStats);

    // Translation buttons
    document.getElementById('btn-auto-translate').addEventListener('click', runGeminiTranslation);

    document.getElementById('btn-save-selected-terms').addEventListener('click', async () => {
      const targetNovel = novels.find((n) => n.id === el.importNovelSelect.value) || activeNovel;
      if (!targetNovel) return;
      const checked = el.newTermsList.querySelectorAll('input[type="checkbox"]:checked');
      let added = 0;
      for (const cb of checked) {
        const t = pendingNewTerms[Number(cb.dataset.termIdx)];
        if (t) {
          await ReaderDB.upsertTerm(targetNovel.id, t);
          added++;
        }
      }
      el.newTermsBox.classList.add('hidden');
      el.translateProgress.classList.add('hidden');
      await loadNovelContext(targetNovel.id, activeChapter?.key);
      showToast(`已加入 ${added} 筆新詞彙`);
      switchTab('reader');
    });

    document.getElementById('btn-copy-prompt').addEventListener('click', async () => {
      const novel = novels.find((n) => n.id === el.importNovelSelect.value) || activeNovel;
      const targetGlossary = novel
        ? novel.id === activeNovel?.id
          ? activeGlossary
          : await ReaderDB.listGlossary(novel.id)
        : [];
      const koParas = splitParagraphs(el.importKoText.value);
      const text =
        pendingMedia.length > 0 || !koParas.length
          ? buildMediaPrompt(novel, targetGlossary, pendingMedia.length ? pendingMedia : [{ mimeType: 'application/pdf' }], true)
          : buildTextPrompt(novel, targetGlossary, koParas, true);
      await navigator.clipboard.writeText(text);
      showToast('已複製翻譯指令');
    });

    document.getElementById('btn-save-manual').addEventListener('click', async () => {
      let novel = novels.find((n) => n.id === el.importNovelSelect.value);
      if (!novel) {
        const name = prompt('請先輸入這部小說的名稱：', '我的韓文小說');
        if (!name || !name.trim()) return;
        novel = await createNovel(name.trim());
      }
      const koParas = splitParagraphs(el.importKoText.value);
      const result = parseManualTranslation(el.importZhText.value, koParas);
      if (!result.blocks || !result.blocks.length) {
        showToast('請先貼上翻譯好的中文內容或 JSON');
        return;
      }

      const existingMeta = novel.id === activeNovel?.id ? chaptersMeta : await ReaderDB.listChaptersMeta(novel.id);
      const chapterTitle = el.importChapterTitle.value.trim() || `第 ${existingMeta.length + 1} 話`;
      const savedCh = await ReaderDB.saveChapter(novel.id, {
        title: chapterTitle,
        summary: result.summary || '',
        paragraphs: result.blocks
      });
      if (result.summary) {
        await ReaderDB.saveNovel({ ...novel, summary: result.summary });
      }
      pendingMedia = [];
      el.importZhText.value = '';
      await loadNovelContext(novel.id, savedCh.key);

      if (result.newTerms && result.newTerms.length) {
        const existingKo = new Set(activeGlossary.map((g) => g.ko.trim().toLowerCase()));
        pendingNewTerms = result.newTerms.filter(
          (t) => t.ko && t.zh && !existingKo.has(t.ko.trim().toLowerCase())
        );
        if (pendingNewTerms.length) {
          renderNewTermsBox();
          showToast('已儲存章節！可順手勾選新名詞加入詞彙表');
          return;
        }
      }
      showToast('已保留原版排版並儲存章節！');
      switchTab('reader');
    });

    // Glossary & Novel Meta
    document.getElementById('btn-save-novel-meta').addEventListener('click', async () => {
      if (!activeNovel) return;
      const updated = {
        ...activeNovel,
        title: el.metaTitle.value.trim() || activeNovel.title,
        style: el.metaGenre.value.trim() || DEFAULT_STYLE,
        summary: el.metaSummary.value.trim()
      };
      await ReaderDB.saveNovel(updated);
      await loadNovelContext(activeNovel.id, activeChapter?.key);
      showToast('已儲存小說設定');
    });

    document.getElementById('btn-delete-novel').addEventListener('click', async () => {
      if (!activeNovel) return;
      if (!confirm(`確定要刪除整部小說「${activeNovel.title}」與其所有章節和詞彙表嗎？`)) return;
      await ReaderDB.deleteNovel(activeNovel.id);
      await loadNovelContext(null);
      showToast('已刪除小說');
    });

    el.btnSidebarMergeNovel?.addEventListener('click', openMergeNovelModal);
    el.btnMergeNovel?.addEventListener('click', openMergeNovelModal);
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

    document.getElementById('btn-add-term').addEventListener('click', async () => {
      if (!activeNovel) {
        showToast('請先選擇一部小說');
        return;
      }
      const ko = el.termKo.value.trim();
      const zh = el.termZh.value.trim();
      const note = el.termNote.value.trim();
      if (!ko || !zh) {
        showToast('請填入韓文原文與中文譯名');
        return;
      }
      await ReaderDB.upsertTerm(activeNovel.id, { ko, zh, note });
      el.termKo.value = '';
      el.termZh.value = '';
      el.termNote.value = '';
      activeGlossary = await ReaderDB.listGlossary(activeNovel.id);
      renderGlossaryTab();
      renderTopMeta();
      showToast(`已新增詞彙：${ko} → ${zh}`);
    });
    el.glossarySearch.addEventListener('input', renderGlossaryTab);

    // Quick term modal
    const openQuickTerm = () => {
      if (!activeNovel) {
        showToast('請先選擇一部小說');
        return;
      }
      closeTypo();
      el.qtKo.value = '';
      el.qtZh.value = '';
      el.qtNote.value = '';
      el.quickTermModal.classList.remove('hidden');
      el.qtKo.focus();
    };
    document.getElementById('btn-quick-term').addEventListener('click', openQuickTerm);
    document.getElementById('sheet-quick-term').addEventListener('click', openQuickTerm);
    document.getElementById('btn-close-quick-term').addEventListener('click', () => {
      el.quickTermModal.classList.add('hidden');
    });
    document.getElementById('btn-save-quick-term').addEventListener('click', async () => {
      if (!activeNovel) return;
      const ko = el.qtKo.value.trim();
      const zh = el.qtZh.value.trim();
      const note = el.qtNote.value.trim();
      if (!ko || !zh) {
        showToast('請填入韓文原文與中文譯名');
        return;
      }
      await ReaderDB.upsertTerm(activeNovel.id, { ko, zh, note });
      el.quickTermModal.classList.add('hidden');
      activeGlossary = await ReaderDB.listGlossary(activeNovel.id);
      renderGlossaryTab();
      renderTopMeta();
      showToast(`已加入詞彙表：${ko} → ${zh}`);
    });

    // Settings Modal
    document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      el.settingsModal.classList.add('hidden');
    });
    document.getElementById('btn-save-settings').addEventListener('click', async () => {
      aiSettings.apiKey = el.settingApiKey.value.trim();
      aiSettings.model = el.settingModel.value;
      cloudSyncSettings = ReaderSync.saveConfig({
        gasUrl: el.settingGasUrl.value,
        token: el.settingGasToken ? el.settingGasToken.value : ''
      });
      await ReaderDB.setSetting('ai', aiSettings);
      applySettingsToUI();
      el.settingsModal.classList.add('hidden');
      showToast('已儲存設定');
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
    const [savedUi, savedAi] = await Promise.all([
      ReaderDB.getSetting('ui', {}),
      ReaderDB.getSetting('ai', {})
    ]);
    uiSettings = { ...DEFAULT_UI, ...(savedUi || {}) };
    aiSettings = { ...aiSettings, ...(savedAi || {}) };
    cloudSyncSettings = ReaderSync.loadConfig();

    applySettingsToUI();
    bindEvents();
    await loadNovelContext(uiSettings.activeNovelId);
    await refreshLibraryOverview();
    switchTab('library');
    renderTrackerTab();

    // Keep waitfree countdowns live every 30s while visible
    setInterval(() => {
      if (document.hidden) return;
      if (currentTab === 'tracker') renderTrackerTab();
      else if (currentTab === 'library') renderLibraryTab();
    }, 30000);
  }

  init().catch((err) => {
    console.error('Reader init failed:', err);
    showToast(`初始化失敗：${err.message}`);
  });
})();
