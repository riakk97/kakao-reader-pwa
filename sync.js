(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./db.js'));
  } else {
    root.ReaderSync = factory(root.ReaderDB);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (ReaderDB) {
  'use strict';

  const STORAGE_KEY = 'kkp_cloud_sync_config';
  const TRACKER_STORAGE_KEY = 'kkp_tracker_status_cache';
  const WAITFREE_OVERRIDES_KEY = 'kkp_waitfree_overrides_v1';
  const TRACKER_FILE_PATTERN = /kkp_tracker_status\.json$/i;
  const PROGRESS_FILE_PATTERN = /kkp-(?:reader-)?progress/i;
  const IGNORED_FILENAME_PATTERN = /^(?:ocr_blocks|zh_blocks|manifest)\.json$/i;
  const MAX_BATCH_FILES = 15;
  const MAX_BATCH_BYTES = Math.floor(7.2 * 1024 * 1024); // ~7.2 MB (7,549,747 bytes)
  const MAX_TRUNCATION_ROUNDS = 24;

  let _trackerStatusCache = null;
  let _trackerHydrated = false;
  let _cloudCatalogCache = null;

  function loadConfig() {
    try {
      if (typeof localStorage === 'undefined') {
        return { gasUrl: '', token: '' };
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { gasUrl: '', token: '' };
      const parsed = JSON.parse(raw);
      return {
        gasUrl: typeof parsed?.gasUrl === 'string' ? parsed.gasUrl.trim() : '',
        token: typeof parsed?.token === 'string' ? parsed.token.trim() : ''
      };
    } catch {
      return { gasUrl: '', token: '' };
    }
  }

  function saveConfig(cfg) {
    const clean = {
      gasUrl: String(cfg?.gasUrl || '').trim(),
      token: String(cfg?.token || '').trim()
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      }
    } catch {
      // Ignore storage quota errors in restricted mode
    }
    return clean;
  }

  async function hydrateTrackerStatus(db = null) {
    const store = db || ReaderDB;
    if (store && typeof store.getSetting === 'function') {
      try {
        const saved = await store.getSetting('trackerStatus', null);
        if (saved && saved.format === 'kkp-tracker-status-v1') {
          _trackerStatusCache = saved;
          _trackerHydrated = true;
          try {
            if (typeof localStorage !== 'undefined') localStorage.removeItem(TRACKER_STORAGE_KEY);
          } catch {
            // ignore
          }
          return saved;
        }
      } catch {
        // Fall through to localStorage migration
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(TRACKER_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.format === 'kkp-tracker-status-v1') {
            _trackerStatusCache = parsed;
            if (store && typeof store.setSetting === 'function') {
              await store.setSetting('trackerStatus', parsed);
              localStorage.removeItem(TRACKER_STORAGE_KEY);
            }
            _trackerHydrated = true;
            return parsed;
          }
        }
      }
    } catch {
      // Ignore parse/storage errors
    }

    _trackerHydrated = true;
    return _trackerStatusCache;
  }

  function loadTrackerStatus() {
    if (_trackerStatusCache) return _trackerStatusCache;
    if (_trackerHydrated) return null;
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(TRACKER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.format === 'kkp-tracker-status-v1') {
        _trackerStatusCache = parsed;
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  function saveTrackerStatus(payload, db = null) {
    if (!payload || typeof payload !== 'object' || payload.format !== 'kkp-tracker-status-v1') return null;
    _trackerStatusCache = payload;
    _trackerHydrated = true;
    const store = db || ReaderDB;
    if (store && typeof store.setSetting === 'function') {
      Promise.resolve(store.setSetting('trackerStatus', payload)).catch(() => {});
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(TRACKER_STORAGE_KEY);
        }
      } catch {
        // ignore
      }
    } else {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(payload));
        }
      } catch {
        // Ignore storage quota errors
      }
    }
    return payload;
  }

  async function loadCloudCatalog(db = null) {
    const store = db || ReaderDB;
    if (_cloudCatalogCache) return _cloudCatalogCache;
    if (store && typeof store.getSetting === 'function') {
      try {
        const saved = await store.getSetting('cloudCatalog', null);
        if (saved && Array.isArray(saved.files)) {
          _cloudCatalogCache = saved;
          return saved;
        }
      } catch {
        // ignore
      }
    }
    return { scannedAt: 0, files: [] };
  }

  async function saveCloudCatalog(catalog, db = null) {
    const store = db || ReaderDB;
    const clean = {
      scannedAt: Number(catalog?.scannedAt) || Date.now(),
      files: Array.isArray(catalog?.files)
        ? catalog.files
            .filter((f) => f && f.id)
            .map((f) => ({
              id: String(f.id),
              name: String(f.name || '').normalize('NFC'),
              folder: String(f.folder || '').normalize('NFC'),
              size: Number(f.size) || 0,
              modifiedTime: String(f.modifiedTime || '')
            }))
        : []
    };
    _cloudCatalogCache = clean;
    if (store && typeof store.setSetting === 'function') {
      await store.setSetting('cloudCatalog', clean);
    }
    return clean;
  }

  function isWebtoonFileMeta(fileMeta) {
    if (!fileMeta || typeof fileMeta !== 'object') return false;
    const baseName = String(fileMeta.name || '').normalize('NFC').trim().split(/[\\/]/).pop() || '';
    if (/_pwa_p\d+\.json$/i.test(baseName)) return true;
    const folder = String(fileMeta.folder || '').normalize('NFC').replace(/\\/g, '/');
    return folder.includes('條漫') || /(?:^|\/)webtoon(?:s)?(?:\/|$)/i.test(folder);
  }

  function isNonNovelCloudFile(fileMeta) {
    if (!fileMeta || !fileMeta.id) return true;
    const baseName = String(fileMeta.name || '').normalize('NFC').trim().split(/[\\/]/).pop() || '';
    if (!baseName) return true;
    if (TRACKER_FILE_PATTERN.test(baseName)) return true;
    if (IGNORED_FILENAME_PATTERN.test(baseName)) return true;
    if (PROGRESS_FILE_PATTERN.test(baseName)) return true;
    return false;
  }

  function loadWaitfreeOverrides() {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(WAITFREE_OVERRIDES_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveWaitfreeOverride(novelId, periodMinutes) {
    const id = String(novelId || '').trim();
    const period = Math.max(1, Number(periodMinutes) || 1440);
    const map = loadWaitfreeOverrides();
    if (!id) return map;
    const now = Date.now();
    map[id] = {
      resetAt: new Date(now).toISOString(),
      nextFreeAt: new Date(now + period * 60000).toISOString(),
      periodMinutes: period
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WAITFREE_OVERRIDES_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore storage quota errors
    }
    return map;
  }

  function clearWaitfreeOverride(novelId) {
    const id = String(novelId || '').trim();
    const map = loadWaitfreeOverrides();
    if (!id || !(id in map)) return map;
    delete map[id];
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WAITFREE_OVERRIDES_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore storage quota errors
    }
    return map;
  }

  function formatPeriodLabel(periodMinutes) {
    const m = Number(periodMinutes || 0);
    if (!Number.isFinite(m) || m <= 0) return '等待免費';
    if (m % 60 === 0) return `${m / 60}小時免費`;
    return `${m}分鐘免費`;
  }

  function formatNextFreeTimeLabel(ms, nowMs) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    const nowD = new Date(nowMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const sameDay =
      d.getFullYear() === nowD.getFullYear() &&
      d.getMonth() === nowD.getMonth() &&
      d.getDate() === nowD.getDate();
    if (sameDay) return `${hh}:${mm}`;
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  }

  function resolveWaitfreeState(trackerNovel, overrides = null, nowMs = Date.now()) {
    const wf = trackerNovel && typeof trackerNovel.waitfree === 'object' ? trackerNovel.waitfree : null;
    const remote = trackerNovel && typeof trackerNovel.remote === 'object' ? trackerNovel.remote : null;
    const ovMap = overrides && typeof overrides === 'object' ? overrides : loadWaitfreeOverrides();
    const ov = trackerNovel && trackerNovel.id ? ovMap[trackerNovel.id] || null : null;

    const periodMinutes =
      Number(ov?.periodMinutes || wf?.periodMinutes || remote?.waitfreePeriodMinutes || 0) || null;
    const supported = Boolean(wf?.supported || remote?.isWaitfree || ov);
    if (!supported) return { supported: false };

    const ovResetMs = Date.parse(ov?.resetAt || '');
    const serverCheckedMs = Date.parse(wf?.checkedAt || '');
    const useManual =
      Boolean(ov) &&
      Number.isFinite(ovResetMs) &&
      (!Number.isFinite(serverCheckedMs) || ovResetMs > serverCheckedMs);

    const periodLabel = formatPeriodLabel(periodMinutes);
    const ownTickets = Number(wf?.ownTickets || 0) || 0;
    const rentalTickets = Number(wf?.rentalTickets || 0) || 0;

    let nextFreeMs = NaN;
    let isReady = false;
    let source = 'public';
    let isCached = false;

    if (useManual) {
      source = 'manual';
      nextFreeMs = Date.parse(ov.nextFreeAt || '');
      isReady = Number.isFinite(nextFreeMs) && nextFreeMs <= nowMs;
    } else if (wf && wf.supported && wf.source === 'cdp') {
      source = 'cdp';
      isCached = Boolean(wf.cached);
      nextFreeMs = Date.parse(wf.nextFreeAt || '');
      isReady = Boolean(wf.chargedComplete) || (Number.isFinite(nextFreeMs) && nextFreeMs <= nowMs);
    } else {
      source = 'public';
      nextFreeMs = NaN;
      isReady = false;
    }

    const remainingMs = Number.isFinite(nextFreeMs) ? Math.max(0, nextFreeMs - nowMs) : null;
    const hasTimer = Boolean(isReady || (Number.isFinite(nextFreeMs) && nextFreeMs > nowMs));

    let countdownText = `每 ${periodLabel}（尚未計時）`;
    let shortBadgeText = '';
    if (isReady) {
      countdownText = '可免費閱讀';
      shortBadgeText = '可免費';
    } else if (Number.isFinite(remainingMs) && remainingMs > 0) {
      const totalMins = Math.max(1, Math.ceil(remainingMs / 60000));
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      if (h > 0) {
        countdownText = m > 0 ? `${h} 小時 ${m} 分後免費` : `${h} 小時後免費`;
        shortBadgeText = m > 0 ? `${h}h ${m}m` : `${h}h`;
      } else {
        countdownText = `${m} 分後免費`;
        shortBadgeText = `${m}m`;
      }
    }

    return {
      supported: true,
      source,
      isManualOverride: useManual,
      isCached,
      isReady,
      hasTimer,
      periodMinutes,
      periodLabel,
      nextFreeAt: Number.isFinite(nextFreeMs) ? new Date(nextFreeMs).toISOString() : null,
      nextFreeTimeLabel: !isReady && Number.isFinite(nextFreeMs) ? formatNextFreeTimeLabel(nextFreeMs, nowMs) : '',
      remainingMs,
      countdownText,
      shortBadgeText,
      ownTickets,
      rentalTickets
    };
  }

  function normalizeFolderName(folder) {
    const raw = String(folder || '')
      .normalize('NFC')
      .trim()
      .replace(/\\/g, '/');
    if (!raw || raw === '/' || raw === '.') return '';
    const parts = raw
      .split('/')
      .map((s) => s.trim())
      .filter((s) => s && s !== '.');
    return parts.length ? parts[parts.length - 1] : '';
  }

  const SHARED_CONTAINER_FOLDERS = new Set([
    'pwa分片json',
    '條漫',
    '小說',
    '其他檔案',
    '原檔',
    'webtoon',
    'webtoons'
  ]);

  function isSharedContainerFolder(folder) {
    const leaf = normalizeFolderName(folder);
    if (!leaf) return false;
    return SHARED_CONTAINER_FOLDERS.has(ReaderDB.normalizeTitle(leaf).replace(/\s+/g, ''));
  }

  function cleanFolderForTitle(folder) {
    const base = normalizeFolderName(folder);
    if (!base) return '';
    return base
      .replace(/(?:[_\-\s]*(?:翻譯|譯本|預載|備份|export|backup|json|novels?|chapters?))+$/gi, '')
      .trim() || base;
  }

  function isRemoteNewer(remoteModTime, localModTime) {
    const r = String(remoteModTime || '').trim();
    const l = String(localModTime || '').trim();
    if (!r) return false;
    if (!l) return true;
    const rt = Date.parse(r);
    const lt = Date.parse(l);
    if (Number.isFinite(rt) && Number.isFinite(lt)) {
      return rt > lt;
    }
    return r !== l;
  }

  function diffManifest(remoteFiles, localRecords, options = {}) {
    const force = Boolean(options.force);
    const files = Array.isArray(remoteFiles) ? remoteFiles : [];
    const localMap = new Map();
    if (Array.isArray(localRecords)) {
      for (const rec of localRecords) {
        if (rec && rec.fileId) localMap.set(String(rec.fileId), rec);
      }
    } else if (localRecords instanceof Map) {
      for (const [k, v] of localRecords.entries()) {
        localMap.set(String(k), v);
      }
    }

    const toFetch = [];
    for (const f of files) {
      if (!f || !f.id) continue;
      const baseName = String(f.name || '').normalize('NFC').trim().split(/[\\/]/).pop() || '';
      if (IGNORED_FILENAME_PATTERN.test(baseName)) {
        continue;
      }
      if (force) {
        toFetch.push(f);
        continue;
      }
      const existing = localMap.get(String(f.id));
      if (!existing) {
        toFetch.push(f);
        continue;
      }
      if (existing.status === 'failed') {
        toFetch.push(f);
        continue;
      }
      if (isRemoteNewer(f.modifiedTime, existing.modifiedTime)) {
        toFetch.push(f);
      }
    }
    return toFetch;
  }

  function buildSyncBatches(files, options = {}) {
    const maxFiles = Math.max(1, Number(options.maxFiles) || MAX_BATCH_FILES);
    const maxBytes = Math.max(1024, Number(options.maxBytes) || MAX_BATCH_BYTES);
    const list = Array.isArray(files) ? files.filter((f) => f && f.id) : [];
    const batches = [];
    let current = [];
    let currentBytes = 0;

    for (const file of list) {
      const size = Math.max(0, Number(file.size) || 0);
      if (size > maxBytes) {
        if (current.length) {
          batches.push(current);
          current = [];
          currentBytes = 0;
        }
        batches.push([file]);
        continue;
      }

      if (current.length >= maxFiles || (current.length > 0 && currentBytes + size > maxBytes)) {
        batches.push(current);
        current = [];
        currentBytes = 0;
      }

      current.push(file);
      currentBytes += size;
    }

    if (current.length) {
      batches.push(current);
    }

    return batches;
  }

  function parseJsonContent(raw) {
    if (raw === null || raw === undefined) {
      throw new Error('檔案內容為空');
    }
    if (typeof raw === 'object') return raw;
    if (typeof raw !== 'string') {
      throw new Error('檔案內容非 JSON 字串');
    }
    const cleaned = raw
      .replace(/^\uFEFF/, '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    if (!cleaned) {
      throw new Error('JSON 內容為空');
    }
    return JSON.parse(cleaned);
  }

  function isValidParagraphEntry(item) {
    if (typeof item === 'string') return item.trim().length > 0;
    if (!item || typeof item !== 'object') return false;
    return (
      typeof item.zh === 'string' ||
      typeof item.ko === 'string' ||
      typeof item.type === 'string'
    );
  }

  function isValidTermEntry(item) {
    return Boolean(item && typeof item === 'object' && typeof item.ko === 'string' && typeof item.zh === 'string');
  }

  function isValidChapterEntry(ch) {
    if (!ch || typeof ch !== 'object') return false;
    return (
      Array.isArray(ch.paragraphs) ||
      Array.isArray(ch.blocks) ||
      Array.isArray(ch.translated_paragraphs) ||
      Array.isArray(ch.content) ||
      (typeof ch.content === 'string' && ch.content.trim().length > 0)
    );
  }

  function classifyCloudPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      return { kind: 'ignored', reason: 'not_object' };
    }

    if (payload.format === 'kkp-reader-progress-v1') {
      return { kind: 'ignored', reason: 'progress_backup' };
    }

    if (payload.format === 'kkp-tracker-status-v1') {
      return { kind: 'tracker-status' };
    }

    if (payload.format === 'kkp-webtoon-chapter-v1') {
      return { kind: 'single-chapter', mediaType: 'webtoon' };
    }

    if (
      typeof payload.chapter_dir === 'string' ||
      typeof payload.source_mode === 'string' ||
      Array.isArray(payload.slices)
    ) {
      return { kind: 'ignored', reason: 'webtoon_pipeline_artifact' };
    }

    if (payload.library && Array.isArray(payload.library.novels)) {
      return { kind: 'library' };
    }
    if (Array.isArray(payload.novels)) {
      return { kind: 'library' };
    }

    if (Array.isArray(payload)) {
      if (!payload.length) return { kind: 'ignored', reason: 'empty_array' };
      const first = payload[0];
      if (!first || typeof first !== 'object') {
        return { kind: 'ignored', reason: 'primitive_array' };
      }
      if (Array.isArray(first.chapters) || Array.isArray(first.glossary)) {
        return { kind: 'library' };
      }
      if (isValidChapterEntry(first)) {
        return { kind: 'chapter-list' };
      }
      if (first.ko !== undefined && first.zh !== undefined && first.type === undefined) {
        return payload.some(isValidTermEntry) ? { kind: 'glossary' } : { kind: 'ignored', reason: 'invalid_terms' };
      }
      if (first.type !== undefined || first.zh !== undefined) {
        return payload.some(isValidParagraphEntry)
          ? { kind: 'single-chapter' }
          : { kind: 'ignored', reason: 'invalid_blocks' };
      }
      return { kind: 'ignored', reason: 'unknown_array' };
    }

    if (payload.title && (Array.isArray(payload.chapters) || Array.isArray(payload.glossary))) {
      return { kind: 'novel' };
    }

    if (Array.isArray(payload.chapters)) {
      if (payload.novelTitle || payload.title) {
        return { kind: 'novel' };
      }
      return payload.chapters.some(isValidChapterEntry)
        ? { kind: 'chapter-list' }
        : { kind: 'ignored', reason: 'empty_chapters' };
    }

    const rawSingleParas = Array.isArray(payload.blocks)
      ? payload.blocks
      : Array.isArray(payload.paragraphs)
        ? payload.paragraphs
        : Array.isArray(payload.translated_paragraphs)
          ? payload.translated_paragraphs
          : Array.isArray(payload.content)
            ? payload.content
            : null;
    if (rawSingleParas) {
      if (rawSingleParas.length > 0 && rawSingleParas.some(isValidParagraphEntry)) {
        return { kind: 'single-chapter' };
      }
      return { kind: 'ignored', reason: 'empty_or_invalid_blocks' };
    }
    if (typeof payload.content === 'string' && payload.content.trim().length > 0) {
      return { kind: 'single-chapter' };
    }

    const rawTerms = Array.isArray(payload.glossary)
      ? payload.glossary
      : Array.isArray(payload.new_terms)
        ? payload.new_terms
        : Array.isArray(payload.terms)
          ? payload.terms
          : null;
    if (rawTerms && rawTerms.some(isValidTermEntry)) {
      return { kind: 'glossary' };
    }

    return { kind: 'ignored', reason: 'non_novel_json' };
  }

  function extractSequelMarkers(normText) {
    const matches = String(normText || '').match(/(?:第\s*\d+\s*[部季冊卷篇]|s\d+|\b\d+\b$)/gi);
    return matches ? matches.map((m) => m.replace(/\D+/g, '')).filter(Boolean) : [];
  }

  function bigramSimilarity(a, b) {
    const s1 = ReaderDB.normalizeTitle(a).replace(/\s+/g, '');
    const s2 = ReaderDB.normalizeTitle(b).replace(/\s+/g, '');
    if (!s1 || !s2) return 0;
    if (s1 === s2) return 1;
    if (s1.length < 2 || s2.length < 2) {
      return s1.includes(s2) || s2.includes(s1) ? 0.8 : 0;
    }

    const seq1 = extractSequelMarkers(s1);
    const seq2 = extractSequelMarkers(s2);
    if (seq1.length && seq2.length && seq1.join(',') !== seq2.join(',')) {
      return 0;
    }

    if (s1.includes(s2) || s2.includes(s1)) {
      const ratio = Math.min(s1.length, s2.length) / Math.max(s1.length, s2.length);
      if (ratio >= 0.45) return Math.max(0.75, ratio);
    }

    const bigrams = (str) => {
      const map = new Map();
      for (let i = 0; i < str.length - 1; i++) {
        const bg = str.slice(i, i + 2);
        map.set(bg, (map.get(bg) || 0) + 1);
      }
      return map;
    };

    const m1 = bigrams(s1);
    const m2 = bigrams(s2);
    let intersection = 0;
    for (const [bg, count] of m1.entries()) {
      if (m2.has(bg)) {
        intersection += Math.min(count, m2.get(bg));
      }
    }
    return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
  }

  function hasSharedBigram(s1, s2) {
    if (s1.length < 2 || s2.length < 2) return false;
    for (let i = 0; i < s1.length - 1; i++) {
      if (s2.includes(s1.slice(i, i + 2))) return true;
    }
    return false;
  }

  function isOrderedSubsequence(shortStr, longStr) {
    const s1 = ReaderDB.normalizeTitle(shortStr).replace(/\s+/g, '');
    const s2 = ReaderDB.normalizeTitle(longStr).replace(/\s+/g, '');
    if (!s1 || !s2 || s2.length < s1.length) return false;

    const seq1 = extractSequelMarkers(s1);
    const seq2 = extractSequelMarkers(s2);
    if (seq1.length && seq2.length && seq1.join(',') !== seq2.join(',')) {
      return false;
    }

    if (s1 === s2) return s1.length >= 2;
    if (s1.length < 3) return false;
    if (s1.length / s2.length < 0.25) return false;

    let i = 0;
    for (let j = 0; j < s2.length && i < s1.length; j++) {
      if (s1[i] === s2[j]) i++;
    }
    if (i !== s1.length) return false;
    if (s1.length === 3 && !hasSharedBigram(s1, s2)) return false;
    return true;
  }

  function isReverseSubsequenceMatch(existingName, candidateTitle) {
    const s1 = ReaderDB.normalizeTitle(existingName).replace(/\s+/g, '');
    const s2 = ReaderDB.normalizeTitle(candidateTitle).replace(/\s+/g, '');
    if (s1.length < 4 || s2.length < s1.length) return false;
    if (s1.length / s2.length < 1 / 3) return false;
    if (!hasSharedBigram(s1, s2)) return false;
    return isOrderedSubsequence(s1, s2);
  }

  function getNovelNames(novel) {
    if (!novel || typeof novel !== 'object') return [];
    const list = [novel.title, ...(Array.isArray(novel.aliases) ? novel.aliases : [])];
    return Array.from(new Set(list.map((s) => String(s || '').normalize('NFC').trim()).filter(Boolean)));
  }

  function findBestNovelMatch(candidateTitle, novels) {
    const clean = ReaderDB.normalizeTitle(candidateTitle);
    if (!clean || !Array.isArray(novels) || !novels.length) return null;

    const exactTitle = novels.filter((n) => ReaderDB.normalizeTitle(n.title) === clean);
    if (exactTitle.length >= 1) return exactTitle[0];

    const exactAlias = novels.filter((n) =>
      (Array.isArray(n.aliases) ? n.aliases : []).some((a) => ReaderDB.normalizeTitle(a) === clean)
    );
    if (exactAlias.length === 1) return exactAlias[0];

    const scored = novels
      .map((n) => ({
        novel: n,
        score: Math.max(0, ...getNovelNames(n).map((name) => bigramSimilarity(clean, name)))
      }))
      .filter((item) => item.score >= 0.65)
      .sort((a, b) => b.score - a.score);

    if (scored.length) {
      if (scored.length === 1 || scored[0].score - scored[1].score >= 0.12) {
        return scored[0].novel;
      }
      return null;
    }

    if (clean.replace(/\s+/g, '').length >= 2) {
      const subMatches = novels.filter((n) =>
        getNovelNames(n).some((name) => isOrderedSubsequence(clean, name))
      );
      if (subMatches.length === 1) return subMatches[0];

      if (subMatches.length === 0) {
        const revSubMatches = novels.filter((n) =>
          getNovelNames(n).some((name) => isReverseSubsequenceMatch(name, clean))
        );
        if (revSubMatches.length === 1) return revSubMatches[0];
      }
    }

    return null;
  }

  function inferTitleFromFirstBlock(payload) {
    if (!payload || typeof payload !== 'object') return '';
    const arr = Array.isArray(payload)
      ? payload
      : Array.isArray(payload.blocks)
        ? payload.blocks
        : Array.isArray(payload.paragraphs)
          ? payload.paragraphs
          : null;
    if (!arr || !arr.length) return '';

    const first = arr[0];
    const rawZh = typeof first === 'string' ? first : first && typeof first.zh === 'string' ? first.zh : '';
    if (!rawZh) return '';

    const firstLine = rawZh
      .replace(/<[^>]+>/g, '')
      .normalize('NFC')
      .trim()
      .split(/\r?\n/)[0]
      .trim();
    if (!firstLine) return '';

    const stripped = firstLine
      .replace(/(?:[_\-\s·・:：]+)?第?\s*\d+\s*[話화회章回篇](?:[\s:：\-·・（(].*)?$/i, '')
      .trim();

    if (stripped.length < 2 || stripped.length > 50) return '';
    if (/[。！？，]/.test(stripped)) return '';
    return stripped;
  }

  function inferTitleFromFileName(fileName) {
    const base = String(fileName || '')
      .normalize('NFC')
      .replace(/\.json$/i, '')
      .replace(/_pwa_p\d+$/i, '')
      .replace(/[_\-\s]*(?:繁中|翻譯|譯本|zh)$/i, '')
      .trim();
    if (!base) return '';
    const stripped = base
      .replace(/(?:[_\-\s]*(?:第?\s*\d+\s*[話화회章回篇]|ep\.?\s*\d+|chapter\s*\d+))+$/gi, '')
      .trim();
    if (!stripped || /^\d+$/.test(stripped)) return '';
    return stripped;
  }

  function resolveTargetNovelForFile(fileMeta, payload, kind, context) {
    const { novels, manifestById, folderToNovelId } = context;
    const incomingMediaType =
      payload?.format === 'kkp-webtoon-chapter-v1' || payload?.mediaType === 'webtoon' ? 'webtoon' : 'novel';
    const scopedNovels = (novels || []).filter((n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incomingMediaType);
    const novelById = new Map((novels || []).map((n) => [n.id, n]));
    const scopedNovelById = new Map(scopedNovels.map((n) => [n.id, n]));
    const folder = normalizeFolderName(fileMeta?.folder);
    const isSharedFolder = isSharedContainerFolder(folder);
    const folderTitle = isSharedFolder ? '' : cleanFolderForTitle(folder);
    const folderKey = folder && !isSharedFolder ? `${incomingMediaType}::${folder}` : '';

    const lookupFolderNovelId = (rawFolder) => {
      if (!rawFolder) return null;
      const typed = folderToNovelId.get(`${incomingMediaType}::${rawFolder}`);
      if (typed && scopedNovelById.has(typed)) return typed;
      const legacy = folderToNovelId.get(rawFolder);
      if (legacy && scopedNovelById.has(legacy)) return legacy;
      return null;
    };

    // Check if an existing folder mapping only comes from folder-created / chapter-only files
    const isFolderNovelPlaceholder = (novelId) => {
      if (!novelId) return false;
      for (const rec of manifestById.values()) {
        if (rec && rec.novelId === novelId && (rec.payloadKind === 'novel' || rec.payloadKind === 'library')) {
          return false;
        }
      }
      return true;
    };

    const bindNovelToPlaceholderIfUnique = (rawNovel) => {
      if (!rawNovel || typeof rawNovel !== 'object') return rawNovel;
      const nMedia = rawNovel.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const nPool = (novels || []).filter((n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === nMedia);
      const explicitId = rawNovel.id ? String(rawNovel.id).trim() : '';
      const explicitTitle = String(rawNovel.title || rawNovel.novelTitle || '').normalize('NFC').trim();
      if (explicitId && novelById.has(explicitId)) {
        const hit = novelById.get(explicitId);
        if ((hit.mediaType === 'webtoon' ? 'webtoon' : 'novel') === nMedia) return rawNovel;
      }

      const normExplicit = ReaderDB.normalizeTitle(explicitTitle);
      const byExactTitle = normExplicit
        ? nPool.find((n) => ReaderDB.normalizeTitle(n.title) === normExplicit)
        : null;
      if (byExactTitle) {
        return { ...rawNovel, id: byExactTitle.id, preferTitle: true };
      }

      const byExactAlias = normExplicit
        ? nPool.find((n) =>
            (Array.isArray(n.aliases) ? n.aliases : []).some((a) => ReaderDB.normalizeTitle(a) === normExplicit)
          )
        : null;
      if (byExactAlias) {
        return { ...rawNovel, id: byExactAlias.id };
      }

      if (explicitTitle) {
        const placeholders = nPool.filter((n) => isFolderNovelPlaceholder(n.id));
        const subMatched = placeholders.filter((n) => isReverseSubsequenceMatch(n.title, explicitTitle));
        if (subMatched.length === 1) {
          return { ...rawNovel, id: subMatched[0].id, preferTitle: true };
        }
      }
      return rawNovel;
    };

    if (kind === 'library') {
      let mappedPayload = payload;
      if (payload.library && Array.isArray(payload.library.novels)) {
        mappedPayload = {
          ...payload,
          library: {
            ...payload.library,
            novels: payload.library.novels.map(bindNovelToPlaceholderIfUnique)
          }
        };
      } else if (Array.isArray(payload.novels)) {
        mappedPayload = {
          ...payload,
          novels: payload.novels.map(bindNovelToPlaceholderIfUnique)
        };
      } else if (Array.isArray(payload)) {
        mappedPayload = payload.map(bindNovelToPlaceholderIfUnique);
      }
      return { payloadForMerge: mappedPayload, mergeOptions: { fileName: fileMeta?.name || '' } };
    }

    if (kind === 'novel') {
      const explicitId = payload.id ? String(payload.id).trim() : '';
      const byId = explicitId ? scopedNovelById.get(explicitId) : null;
      if (byId) {
        return { payloadForMerge: payload, mergeOptions: { fileName: fileMeta?.name || '' } };
      }

      const bound = bindNovelToPlaceholderIfUnique(payload);
      if (bound !== payload) {
        return { payloadForMerge: bound, mergeOptions: { fileName: fileMeta?.name || '' } };
      }

      if (folderKey) {
        const mappedId = lookupFolderNovelId(folder);
        const mappedNovel = mappedId ? scopedNovelById.get(mappedId) : null;
        if (mappedNovel && isFolderNovelPlaceholder(mappedId)) {
          return {
            payloadForMerge: { ...payload, id: mappedNovel.id, preferTitle: true },
            mergeOptions: { fileName: fileMeta?.name || '' }
          };
        }
      }

      return { payloadForMerge: payload, mergeOptions: { fileName: fileMeta?.name || '' } };
    }

    // Single-chapter, chapter-list, or glossary (strictly scoped by mediaType)
    const explicitId = payload.novelId ? String(payload.novelId).trim() : '';
    const explicitTitle = String(
      (kind === 'single-chapter' ? payload.novelTitle : (payload.novelTitle || payload.title)) || ''
    )
      .normalize('NFC')
      .trim();
    const payloadAliases = [
      payload.shortTitle,
      payload.koTitle,
      ...(Array.isArray(payload.aliases) ? payload.aliases : []),
      ...(isSharedFolder ? [] : [folderTitle, folder])
    ]
      .map((s) => String(s || '').normalize('NFC').trim())
      .filter(Boolean);
    const mediaMeta = {
      mediaType: incomingMediaType,
      ...(typeof payload.cover === 'string' && payload.cover.trim() ? { cover: payload.cover.trim() } : {})
    };

    if (explicitId && scopedNovelById.has(explicitId)) {
      return {
        payloadForMerge: payload,
        mergeOptions: {
          ...mediaMeta,
          activeNovelId: explicitId,
          activeNovelTitle: scopedNovelById.get(explicitId).title,
          activeNovelAliases: payloadAliases,
          fileName: fileMeta?.name || ''
        }
      };
    }

    if (incomingMediaType === 'webtoon' && explicitId) {
      return {
        payloadForMerge: payload,
        mergeOptions: {
          ...mediaMeta,
          activeNovelId: explicitId,
          activeNovelTitle: explicitTitle || folderTitle || (isSharedFolder ? '' : folder) || '未命名條漫',
          activeNovelAliases: payloadAliases,
          fileName: fileMeta?.name || ''
        }
      };
    }

    if (explicitTitle) {
      let matched =
        findBestNovelMatch(explicitTitle, scopedNovels) ||
        (payload.shortTitle ? findBestNovelMatch(payload.shortTitle, scopedNovels) : null) ||
        (payload.koTitle ? findBestNovelMatch(payload.koTitle, scopedNovels) : null);

      if (!matched && folder && !isSharedFolder) {
        const mappedId = lookupFolderNovelId(folder);
        const mappedNovel = mappedId ? scopedNovelById.get(mappedId) : null;
        if (
          mappedNovel &&
          (isFolderNovelPlaceholder(mappedId) ||
            isOrderedSubsequence(mappedNovel.title, explicitTitle) ||
            isOrderedSubsequence(explicitTitle, mappedNovel.title))
        ) {
          matched = mappedNovel;
        }
      }

      if (matched) {
        const hasWebtoonSuffix = /(?:[（(]\s*條漫\s*[)）]|\s+條漫)\s*$/.test(explicitTitle);
        const matchedNorm = ReaderDB.normalizeTitle(matched.title);
        const koMatchesPlaceholder =
          Boolean(payload.koTitle) &&
          ReaderDB.normalizeTitle(payload.koTitle) === matchedNorm &&
          /[\u4e00-\u9fff]/.test(explicitTitle);
        const shouldPromoteTitle =
          isFolderNovelPlaceholder(matched.id) &&
          ((explicitTitle.length > matched.title.length && isOrderedSubsequence(matched.title, explicitTitle)) ||
            koMatchesPlaceholder) &&
          !(incomingMediaType === 'novel' && hasWebtoonSuffix);
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelId: matched.id,
            activeNovelTitle: shouldPromoteTitle ? explicitTitle : matched.title,
            preferTitle: shouldPromoteTitle,
            activeNovelAliases: [...payloadAliases, matched.title, explicitTitle],
            fileName: fileMeta?.name || ''
          }
        };
      }

      return {
        payloadForMerge: payload,
        mergeOptions: {
          ...mediaMeta,
          activeNovelTitle: explicitTitle,
          activeNovelAliases: payloadAliases,
          fileName: fileMeta?.name || ''
        }
      };
    }

    // Step D priority: (mediaType + folder) -> novel.id mapping in sync_manifest
    if (folder && !isSharedFolder) {
      const mappedId = lookupFolderNovelId(folder);
      if (mappedId && scopedNovelById.has(mappedId)) {
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelId: mappedId,
            activeNovelTitle: scopedNovelById.get(mappedId).title,
            fileName: fileMeta?.name || ''
          }
        };
      }
    }

    // Try extracting full title from first block of a single-chapter JSON before fuzzy folder matching
    const firstBlockTitle = kind === 'single-chapter' && incomingMediaType !== 'webtoon' ? inferTitleFromFirstBlock(payload) : '';
    if (firstBlockTitle) {
      const matchedByFirstBlock = findBestNovelMatch(firstBlockTitle, scopedNovels);
      if (matchedByFirstBlock) {
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelId: matchedByFirstBlock.id,
            activeNovelTitle: matchedByFirstBlock.title,
            activeNovelAliases: payloadAliases,
            fileName: fileMeta?.name || ''
          }
        };
      }
    }

    if (folder && !isSharedFolder) {
      // Fuzzy match folder name (including unique ordered subsequence) against existing scoped novels
      const matchedByFolder = findBestNovelMatch(folderTitle || folder, scopedNovels);
      if (matchedByFolder) {
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelId: matchedByFolder.id,
            activeNovelTitle: matchedByFolder.title,
            fileName: fileMeta?.name || ''
          }
        };
      }

      // Use full title from first block when short folder name is an ordered subsequence of it
      if (kind === 'single-chapter' && firstBlockTitle && isOrderedSubsequence(folderTitle || folder, firstBlockTitle)) {
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelTitle: firstBlockTitle,
            activeNovelAliases: [folderTitle, folder].filter(Boolean),
            fileName: fileMeta?.name || ''
          }
        };
      }

      // Create novel using folder name rather than Korean episode filename
      return {
        payloadForMerge: payload,
        mergeOptions: {
          ...mediaMeta,
          activeNovelTitle: folderTitle || folder,
          activeNovelAliases: [folder].filter(Boolean),
          fileName: fileMeta?.name || ''
        }
      };
    }

    // Fallback when file is in Drive root without folder
    const filePrefix = inferTitleFromFileName(fileMeta?.name);
    if (filePrefix) {
      const matchedByFile = findBestNovelMatch(filePrefix, scopedNovels);
      if (matchedByFile) {
        return {
          payloadForMerge: payload,
          mergeOptions: {
            ...mediaMeta,
            activeNovelId: matchedByFile.id,
            activeNovelTitle: matchedByFile.title,
            fileName: fileMeta?.name || ''
          }
        };
      }
      return {
        payloadForMerge: payload,
        mergeOptions: {
          ...mediaMeta,
          activeNovelTitle: filePrefix,
          fileName: fileMeta?.name || ''
        }
      };
    }

    return {
      payloadForMerge: payload,
      mergeOptions: {
        ...mediaMeta,
        activeNovelTitle: incomingMediaType === 'webtoon' ? '雲端匯入條漫' : '雲端匯入小說',
        fileName: fileMeta?.name || ''
      }
    };
  }

  async function gasPost(fetchImpl, gasUrl, bodyObj) {
    const fn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fn) {
      throw new Error('目前環境不支援 fetch');
    }
    const res = await fn(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(bodyObj)
    });

    if (!res || !res.ok) {
      const status = res ? res.status : 0;
      const err = new Error(`雲端伺服器回應失敗（HTTP ${status || '網路錯誤'}）`);
      if (status === 401 || status === 403) err.isAuthError = true;
      throw err;
    }

    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error('GAS 回傳非有效 JSON（請確認 Web App 網址與權限設定）');
    }

    if (!data || data.ok === false) {
      const msg = String(data?.error || data?.message || '雲端同步請求失敗');
      const err = new Error(msg);
      if (/token|auth|unauthor|密鑰|權限|forbidden/i.test(msg)) {
        err.isAuthError = true;
      }
      throw err;
    }

    return data;
  }

  function formatSyncSummary(result) {
    if (!result) return '雲端掃描完成';
    const parts = [];
    const novelEntries = Object.values(result.byNovel || {});
    for (const entry of novelEntries) {
      const deltaCh = (entry.addedChapters || 0) + (entry.updatedChapters || 0);
      const deltaTerms = (entry.addedTerms || 0) + (entry.updatedTerms || 0);
      if (deltaCh > 0) {
        parts.push(`《${entry.title || '未命名小說'}》+${deltaCh} 話`);
      } else if (deltaTerms > 0) {
        parts.push(`《${entry.title || '未命名小說'}》+${deltaTerms} 詞彙`);
      }
    }

    let msg;
    if (parts.length > 0) {
      msg = `已更新 ${parts.slice(0, 3).join('、')}${parts.length > 3 ? ` 等 ${parts.length} 部` : ''}`;
    } else if ((result.fetchedCount || 0) === 0 && (result.failedCount || 0) === 0) {
      msg = '目前已是最新';
    } else if ((result.failedCount || 0) === 0) {
      msg = '目前已是最新';
    } else {
      msg = '部分檔案下載失敗，下次掃描將自動續傳';
    }

    if (parts.length > 0 && (result.failedCount || 0) > 0) {
      msg += `（另有 ${result.failedCount} 檔失敗，下次將自動續傳）`;
    }
    return msg;
  }

  async function runCloudSync(options = {}) {
    const gasUrl = String(options.gasUrl || '').trim();
    const token = String(options.token || '').trim();
    const force = Boolean(options.force);
    const fetchImpl = options.fetchImpl;
    const db = options.db || ReaderDB;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

    if (!gasUrl) throw new Error('請先設定 GAS Web App 網址');
    if (!token) throw new Error('請先設定存取密鑰（Token）');
    if (!db) throw new Error('找不到資料庫模組');

    onProgress({ phase: 'manifest', message: '掃描清單中…', current: 0, total: 0 });

    const manifestRes = await gasPost(fetchImpl, gasUrl, { token, action: 'manifest' });
    const remoteFiles = Array.isArray(manifestRes.files)
      ? manifestRes.files
      : Array.isArray(manifestRes.items)
        ? manifestRes.items
        : [];

    const [localManifest, initialNovels] = await Promise.all([db.listSyncManifest(), db.listNovels()]);
    const manifestById = new Map();
    const folderToNovelId = new Map();

    for (const rec of localManifest) {
      if (!rec || !rec.fileId) continue;
      manifestById.set(String(rec.fileId), rec);
      const normFolder = normalizeFolderName(rec.folder);
      if (normFolder && !isSharedContainerFolder(normFolder) && rec.novelId && rec.status === 'synced') {
        if (/_pwa_p\d+\.json$/i.test(String(rec.name || '')) && rec.mediaType !== 'webtoon') {
          continue;
        }
        const recMedia = rec.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        folderToNovelId.set(`${recMedia}::${normFolder}`, rec.novelId);
      }
    }

    const pendingFiles = diffManifest(remoteFiles, localManifest, { force });
    if (!pendingFiles.length) {
      const emptyRes = {
        totalRemote: remoteFiles.length,
        pendingCount: 0,
        fetchedCount: 0,
        syncedCount: 0,
        ignoredCount: 0,
        failedCount: 0,
        failedFiles: [],
        addedChapters: 0,
        updatedChapters: 0,
        addedTerms: 0,
        updatedTerms: 0,
        primaryNovelId: initialNovels[0]?.id || null,
        byNovel: {}
      };
      emptyRes.summaryText = formatSyncSummary(emptyRes);
      return emptyRes;
    }

    let currentNovels = initialNovels;
    const queue = buildSyncBatches(pendingFiles, {
      maxFiles: options.maxBatchFiles || MAX_BATCH_FILES,
      maxBytes: options.maxBatchBytes || MAX_BATCH_BYTES
    });

    const totalPending = pendingFiles.length;
    let processedCount = 0;
    let fetchedCount = 0;
    let syncedCount = 0;
    let ignoredCount = 0;
    let truncationRounds = 0;
    const failedFileMap = new Map();
    const byNovel = {};
    let primaryNovelId = null;

    let addedChapters = 0;
    let updatedChapters = 0;
    let addedTerms = 0;
    let updatedTerms = 0;
    let trackerUpdated = false;

    const accumulateByNovel = (statsObj) => {
      if (!statsObj || !statsObj.byNovel) return;
      for (const [nid, info] of Object.entries(statsObj.byNovel)) {
        if (!byNovel[nid]) {
          byNovel[nid] = {
            title: info.title || '',
            addedChapters: 0,
            updatedChapters: 0,
            addedTerms: 0,
            updatedTerms: 0
          };
        }
        if (info.title) byNovel[nid].title = info.title;
        byNovel[nid].addedChapters += info.addedChapters || 0;
        byNovel[nid].updatedChapters += info.updatedChapters || 0;
        byNovel[nid].addedTerms += info.addedTerms || 0;
        byNovel[nid].updatedTerms += info.updatedTerms || 0;
      }
    };

    let effectiveMaxBytes = options.maxBatchBytes || MAX_BATCH_BYTES;

    while (queue.length > 0) {
      const batch = queue.shift();
      const batchIds = batch.map((f) => String(f.id));
      const metaById = new Map(batch.map((f) => [String(f.id), f]));

      onProgress({
        phase: 'downloading',
        message: `下載 ${Math.min(processedCount + 1, totalPending)}/${totalPending} 個新檔案…`,
        current: processedCount,
        total: totalPending
      });

      let batchRes;
      try {
        batchRes = await gasPost(fetchImpl, gasUrl, {
          token,
          action: 'batch',
          ids: batchIds
        });
      } catch (err) {
        if (err && err.isAuthError) {
          throw err;
        }
        for (const f of batch) {
          failedFileMap.set(String(f.id), f);
        }
        continue;
      }

      const rawItems = Array.isArray(batchRes.items)
        ? batchRes.items
        : Array.isArray(batchRes.files)
          ? batchRes.files
          : [];

      const returnedIds = new Set();
      const workingNovels = currentNovels.map((n) => ({ ...n }));
      const manifestBatch = [];
      const pendingMerges = [];

      for (const item of rawItems) {
        if (!item || !item.id) continue;
        const fid = String(item.id);
        if (returnedIds.has(fid)) continue;
        returnedIds.add(fid);
        failedFileMap.delete(fid);

        const meta = metaById.get(fid) || {};
        const name = String(item.name || meta.name || '').normalize('NFC');
        const folder = normalizeFolderName(item.folder !== undefined ? item.folder : meta.folder);
        const size = Number(item.size !== undefined ? item.size : meta.size) || 0;
        const modifiedTime = String(item.modifiedTime || meta.modifiedTime || '');

        fetchedCount++;
        processedCount++;

        let payload;
        try {
          const rawBody = item.content !== undefined ? item.content : item.data !== undefined ? item.data : item;
          payload = parseJsonContent(rawBody);
        } catch {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        const classification = classifyCloudPayload(payload);
        if (classification.kind === 'tracker-status') {
          saveTrackerStatus(payload, db);
          trackerUpdated = true;
          const trackerRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'tracker-status',
            status: 'synced',
            updatedAt: Date.now()
          };
          manifestBatch.push(trackerRec);
          manifestById.set(fid, trackerRec);
          syncedCount++;
          continue;
        }
        if (classification.kind === 'ignored') {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        const resolved = resolveTargetNovelForFile(
          { id: fid, name, folder, size, modifiedTime },
          payload,
          classification.kind,
          { novels: workingNovels, manifestById, folderToNovelId }
        );
        const mergeOptions = { ...(resolved.mergeOptions || {}), modifiedTime };
        const fileMediaType =
          classification.mediaType === 'webtoon' || payload?.mediaType === 'webtoon' ? 'webtoon' : 'novel';

        let extractedNovels = null;
        try {
          extractedNovels = ReaderDB.extractIncomingNovels(resolved.payloadForMerge, mergeOptions);
        } catch {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        for (const inc of extractedNovels) {
          if (!inc || typeof inc !== 'object') continue;
          const incMedia = inc.mediaType === 'webtoon' ? 'webtoon' : 'novel';
          const incId = inc.id ? String(inc.id).trim() : '';
          const incNorm = ReaderDB.normalizeTitle(inc.title);
          let matched = incId
            ? workingNovels.find((n) => n.id === incId && ((n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incMedia || (incMedia === 'webtoon' && incId.startsWith('webtoon_'))))
            : null;
          if (!matched && incNorm) {
            matched = workingNovels.find(
              (n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incMedia && ReaderDB.normalizeTitle(n.title) === incNorm
            );
          }
          if (!matched) {
            const provId =
              incId && !workingNovels.some((n) => n.id === incId)
                ? incId
                : ReaderDB.uid(incMedia === 'webtoon' ? 'webtoon' : 'novel');
            const provNovel = {
              id: provId,
              title: inc.title,
              mediaType: incMedia,
              ...(Array.isArray(inc.aliases) && inc.aliases.length ? { aliases: inc.aliases } : {})
            };
            workingNovels.push(provNovel);
            if (extractedNovels.length === 1 && !mergeOptions.activeNovelId) {
              inc.id = provId;
              mergeOptions.activeNovelId = provId;
            }
            if (folder && !isSharedContainerFolder(folder) && classification.kind !== 'library') {
              folderToNovelId.set(`${fileMediaType}::${folder}`, provId);
            }
          } else if (folder && !isSharedContainerFolder(folder) && classification.kind !== 'library') {
            folderToNovelId.set(`${fileMediaType}::${folder}`, matched.id);
          }
        }

        pendingMerges.push({
          fid,
          name,
          folder,
          size,
          modifiedTime,
          classification,
          fileMediaType,
          payloadForMerge: resolved.payloadForMerge,
          mergeOptions,
          incomingNovels: extractedNovels
        });
      }

      if (pendingMerges.length > 0) {
        if (typeof db.mergeLibraryPayloadsBatch === 'function') {
          const batchOut = await db.mergeLibraryPayloadsBatch(
            pendingMerges.map((m) => ({
              payload: m.payloadForMerge,
              options: m.mergeOptions,
              incomingNovels: m.incomingNovels
            }))
          );
          const stats = batchOut?.stats || {};
          addedChapters += stats.addedChapters || 0;
          updatedChapters += stats.updatedChapters || 0;
          addedTerms += stats.addedTerms || 0;
          updatedTerms += stats.updatedTerms || 0;
          accumulateByNovel(stats);

          pendingMerges.forEach((m, idx) => {
            const entryInfo = batchOut?.perEntry?.[idx] || {};
            const touchedIds = Array.isArray(entryInfo.touchedNovelIds) && entryInfo.touchedNovelIds.length
              ? entryInfo.touchedNovelIds
              : entryInfo.primaryNovelId
                ? [entryInfo.primaryNovelId]
                : [];
            const fileNovelId = entryInfo.primaryNovelId || touchedIds[0] || null;
            if (fileNovelId && !primaryNovelId) primaryNovelId = fileNovelId;
            if (m.folder && !isSharedContainerFolder(m.folder) && fileNovelId && m.classification.kind !== 'library') {
              folderToNovelId.set(`${m.fileMediaType}::${m.folder}`, fileNovelId);
            }
            const syncedRec = {
              fileId: m.fid,
              name: m.name,
              folder: m.folder,
              size: m.size,
              modifiedTime: m.modifiedTime,
              novelId: fileNovelId,
              novelIds: touchedIds,
              mediaType: m.fileMediaType,
              payloadKind: m.classification.kind,
              status: 'synced',
              updatedAt: Date.now()
            };
            manifestBatch.push(syncedRec);
            manifestById.set(m.fid, syncedRec);
            syncedCount++;
          });
        } else {
          for (const m of pendingMerges) {
            const stats = await db.mergeLibraryPayload(m.payloadForMerge, m.mergeOptions);
            const touchedIds = Array.isArray(stats.touchedNovelIds) && stats.touchedNovelIds.length
              ? stats.touchedNovelIds
              : stats.primaryNovelId
                ? [stats.primaryNovelId]
                : [];
            const fileNovelId = stats.primaryNovelId || touchedIds[0] || null;
            if (fileNovelId && !primaryNovelId) primaryNovelId = fileNovelId;
            if (m.folder && !isSharedContainerFolder(m.folder) && fileNovelId && m.classification.kind !== 'library') {
              folderToNovelId.set(`${m.fileMediaType}::${m.folder}`, fileNovelId);
            }
            addedChapters += stats.addedChapters || 0;
            updatedChapters += stats.updatedChapters || 0;
            addedTerms += stats.addedTerms || 0;
            updatedTerms += stats.updatedTerms || 0;
            accumulateByNovel(stats);
            const syncedRec = {
              fileId: m.fid,
              name: m.name,
              folder: m.folder,
              size: m.size,
              modifiedTime: m.modifiedTime,
              novelId: fileNovelId,
              novelIds: touchedIds,
              mediaType: m.fileMediaType,
              payloadKind: m.classification.kind,
              status: 'synced',
              updatedAt: Date.now()
            };
            manifestBatch.push(syncedRec);
            manifestById.set(m.fid, syncedRec);
            syncedCount++;
          }
        }
        currentNovels = await db.listNovels();
      }

      if (manifestBatch.length > 0) {
        await db.putSyncManifestBatch(manifestBatch);
      }

      onProgress({
        phase: 'downloading',
        message: `下載 ${processedCount}/${totalPending} 個新檔案…`,
        current: processedCount,
        total: totalPending
      });

      // 8MB truncation guard: unreturned IDs MUST NOT be marked as synced.
      const unreturned = batch.filter((f) => !returnedIds.has(String(f.id)));
      const madeProgress = unreturned.length < batch.length;
      if (unreturned.length > 0) {
        if (madeProgress && truncationRounds < MAX_TRUNCATION_ROUNDS) {
          truncationRounds++;
          if (!options.maxBatchBytes) {
            effectiveMaxBytes = Math.max(2 * 1024 * 1024, Math.floor(effectiveMaxBytes * 0.75));
          }
          const retryBatches = buildSyncBatches(unreturned, {
            maxFiles: options.maxBatchFiles || MAX_BATCH_FILES,
            maxBytes: effectiveMaxBytes
          });
          queue.unshift(...retryBatches);
        } else {
          for (const f of unreturned) {
            failedFileMap.set(String(f.id), f);
          }
        }
      }
    }

    const failedFiles = Array.from(failedFileMap.values());
    const result = {
      totalRemote: remoteFiles.length,
      pendingCount: totalPending,
      fetchedCount,
      syncedCount,
      ignoredCount,
      failedCount: failedFiles.length,
      failedFiles,
      addedChapters,
      updatedChapters,
      addedTerms,
      updatedTerms,
      trackerUpdated,
      primaryNovelId: primaryNovelId || currentNovels[0]?.id || null,
      byNovel
    };
    result.summaryText = formatSyncSummary(result);
    if (trackerUpdated && result.summaryText === '目前已是最新') {
      result.summaryText = '已更新追更儀表板狀態';
    }
    return result;
  }

  async function fetchTrackerStatusOnly(options = {}) {
    const gasUrl = String(options.gasUrl || '').trim();
    const token = String(options.token || '').trim();
    const fetchImpl = options.fetchImpl;
    if (!gasUrl) throw new Error('請先設定 GAS Web App 網址');
    if (!token) throw new Error('請先設定存取密鑰（Token）');

    const manifestRes = await gasPost(fetchImpl, gasUrl, { token, action: 'manifest' });
    const remoteFiles = Array.isArray(manifestRes.files)
      ? manifestRes.files
      : Array.isArray(manifestRes.items)
        ? manifestRes.items
        : [];

    const candidates = remoteFiles
      .filter((f) => f && f.id && TRACKER_FILE_PATTERN.test(String(f.name || '').normalize('NFC')))
      .sort((a, b) => Date.parse(b.modifiedTime || '') - Date.parse(a.modifiedTime || ''));

    if (!candidates.length) {
      throw new Error('雲端尚未找到 kkp_tracker_status.json，請先在電腦執行「更新小說進度儀表板.command」並等待 Google Drive 同步。');
    }

    const target = candidates[0];
    const batchRes = await gasPost(fetchImpl, gasUrl, {
      token,
      action: 'batch',
      ids: [String(target.id)]
    });
    const rawItems = Array.isArray(batchRes.items)
      ? batchRes.items
      : Array.isArray(batchRes.files)
        ? batchRes.files
        : [];
    const item = rawItems.find((it) => it && String(it.id) === String(target.id)) || rawItems[0];
    if (!item) throw new Error('無法讀取追更狀態檔內容');

    const rawBody = item.content !== undefined ? item.content : item.data !== undefined ? item.data : item;
    const payload = parseJsonContent(rawBody);
    if (!payload || payload.format !== 'kkp-tracker-status-v1') {
      throw new Error('追更狀態檔格式不符');
    }
    saveTrackerStatus(payload, options.db || ReaderDB);
    return payload;
  }

  async function refreshCloudCatalog(options = {}) {
    const gasUrl = String(options.gasUrl || '').trim();
    const token = String(options.token || '').trim();
    const force = Boolean(options.force);
    const fetchImpl = options.fetchImpl;
    const db = options.db || ReaderDB;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

    if (!gasUrl) throw new Error('請先設定 GAS Web App 網址');
    if (!token) throw new Error('請先設定存取密鑰（Token）');
    if (!db) throw new Error('找不到資料庫模組');

    onProgress({ phase: 'manifest', message: '正在刷新雲端書架清單…', current: 0, total: 0 });

    const manifestRes = await gasPost(fetchImpl, gasUrl, { token, action: 'manifest' });
    const remoteFiles = Array.isArray(manifestRes.files)
      ? manifestRes.files
      : Array.isArray(manifestRes.items)
        ? manifestRes.items
        : [];

    const catalog = await saveCloudCatalog({ scannedAt: Date.now(), files: remoteFiles }, db);

    let trackerUpdated = false;
    const trackerCandidates = catalog.files
      .filter((f) => f && f.id && TRACKER_FILE_PATTERN.test(String(f.name || '').normalize('NFC')))
      .sort((a, b) => Date.parse(b.modifiedTime || '') - Date.parse(a.modifiedTime || ''));

    if (trackerCandidates.length > 0) {
      const target = trackerCandidates[0];
      const existingRec = db.getSyncManifest ? await db.getSyncManifest(String(target.id)) : null;
      const needFetchTracker =
        force ||
        !loadTrackerStatus() ||
        !existingRec ||
        existingRec.status !== 'synced' ||
        isRemoteNewer(target.modifiedTime, existingRec.modifiedTime);

      if (needFetchTracker) {
        onProgress({ phase: 'tracker', message: '正在更新封面與追更狀態…', current: 0, total: 1 });
        try {
          const batchRes = await gasPost(fetchImpl, gasUrl, {
            token,
            action: 'batch',
            ids: [String(target.id)]
          });
          const rawItems = Array.isArray(batchRes.items)
            ? batchRes.items
            : Array.isArray(batchRes.files)
              ? batchRes.files
              : [];
          const item = rawItems.find((it) => it && String(it.id) === String(target.id)) || rawItems[0];
          if (item) {
            const rawBody = item.content !== undefined ? item.content : item.data !== undefined ? item.data : item;
            const payload = parseJsonContent(rawBody);
            if (payload && payload.format === 'kkp-tracker-status-v1') {
              saveTrackerStatus(payload, db);
              trackerUpdated = true;
              if (db.putSyncManifestBatch) {
                await db.putSyncManifestBatch([
                  {
                    fileId: String(target.id),
                    name: String(item.name || target.name || '').normalize('NFC'),
                    folder: normalizeFolderName(item.folder !== undefined ? item.folder : target.folder),
                    size: Number(item.size !== undefined ? item.size : target.size) || 0,
                    modifiedTime: String(item.modifiedTime || target.modifiedTime || ''),
                    novelId: null,
                    novelIds: [],
                    payloadKind: 'tracker-status',
                    status: 'synced',
                    updatedAt: Date.now()
                  }
                ]);
              }
            }
          }
        } catch (err) {
          if (err && err.isAuthError) throw err;
          // Non-fatal: still keep the catalog refreshed
        }
      }
    }

    return {
      totalRemote: catalog.files.length,
      trackerUpdated,
      catalog,
      scannedAt: catalog.scannedAt
    };
  }

  function matchTrackerNovelForFile(fileMeta, mediaType, trackerNovels) {
    const pool = (Array.isArray(trackerNovels) ? trackerNovels : []).filter(
      (tn) => tn && (tn.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mediaType
    );
    if (!pool.length) return null;

    const rawName = String(fileMeta.name || '').normalize('NFC').trim().split(/[\\/]/).pop() || '';
    const normName = ReaderDB.normalizeTitle(rawName.replace(/\.json$/i, ''));
    const rawFolder = String(fileMeta.folder || '').normalize('NFC').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const folderSegments = rawFolder ? rawFolder.split('/').filter(Boolean) : [];
    const leafFolder = normalizeFolderName(rawFolder);
    const parentFolder = folderSegments.length >= 2 ? folderSegments[folderSegments.length - 2] : '';
    const cleanFolder = cleanFolderForTitle(leafFolder);
    const cleanParentFolder = cleanFolderForTitle(parentFolder);

    for (const tn of pool) {
      if (tn.preloadJson) {
        const pn = ReaderDB.normalizeTitle(String(tn.preloadJson).replace(/\.json$/i, ''));
        if (pn && pn === normName) return tn;
      }
      const folders = Array.isArray(tn.folders) ? tn.folders : [];
      for (const f of folders) {
        const nf = String(f || '').normalize('NFC').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        if (!nf) continue;
        if (
          rawFolder &&
          (rawFolder === nf ||
            rawFolder.endsWith('/' + nf) ||
            rawFolder.startsWith(nf + '/') ||
            rawFolder.includes('/' + nf + '/'))
        ) {
          return tn;
        }
        const lf = normalizeFolderName(nf);
        if (lf && (leafFolder === lf || folderSegments.includes(lf))) return tn;
      }
    }

    const candidates = [
      cleanFolder,
      leafFolder,
      cleanParentFolder,
      parentFolder,
      inferTitleFromFileName(rawName)
    ].filter((c) => c && !isSharedContainerFolder(c));
    const pseudoNovels = pool.map((tn) => ({
      ...tn,
      aliases: [tn.shortTitle, tn.koTitle, ...(Array.isArray(tn.folders) ? tn.folders.map(normalizeFolderName) : [])].filter(Boolean)
    }));
    for (const c of candidates) {
      const hit = findBestNovelMatch(c, pseudoNovels);
      if (hit) {
        return pool.find((tn) => tn.id === hit.id) || null;
      }
    }
    return null;
  }

  function countDistinctEpisodeHint(files) {
    if (!Array.isArray(files) || !files.length) return 0;
    const nums = new Set();
    let unnumbered = 0;
    for (const f of files) {
      const base = String(f.name || '').normalize('NFC').replace(/\.json$/i, '').replace(/_pwa_p\d+$/i, '').trim();
      if (/預載|preload|backup|library/i.test(base)) continue;
      const loc =
        typeof ReaderDB.extractVolumeAndChapter === 'function'
          ? ReaderDB.extractVolumeAndChapter(base)
          : { volumeNum: null, chapterNum: ReaderDB.extractChapterNumber(base) };
      if (loc.chapterNum !== null) {
        nums.add(loc.volumeNum !== null ? `v${loc.volumeNum}:${loc.chapterNum}` : `e${loc.chapterNum}`);
      } else {
        unnumbered++;
      }
    }
    return nums.size + unnumbered;
  }

  function buildCloudBooks({ remoteFiles = [], localOverview = [], localManifest = [], trackerStatus = null } = {}) {
    const manifestById = new Map();
    const folderToLocalId = new Map();
    for (const rec of Array.isArray(localManifest) ? localManifest : []) {
      if (!rec || !rec.fileId) continue;
      manifestById.set(String(rec.fileId), rec);
      const normFolder = normalizeFolderName(rec.folder);
      if (normFolder && !isSharedContainerFolder(normFolder) && rec.novelId && rec.status === 'synced') {
        if (/_pwa_p\d+\.json$/i.test(String(rec.name || '')) && rec.mediaType !== 'webtoon') continue;
        const m = rec.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        folderToLocalId.set(`${m}::${normFolder}`, rec.novelId);
      }
    }

    const trackerNovels = trackerStatus && Array.isArray(trackerStatus.novels) ? trackerStatus.novels : [];
    const localItems = Array.isArray(localOverview) ? localOverview : [];
    const localNovels = localItems.map((it) => it.novel).filter(Boolean);
    const localById = new Map(localItems.map((it) => [it.novel.id, it]));

    const bookMap = new Map();

    const findMatchingLocalForTracker = (tn) => {
      if (!tn) return null;
      const mType = tn.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      if (tn.id && localById.has(tn.id)) {
        const hit = localById.get(tn.id);
        if ((hit.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mType) return hit;
      }
      const scoped = localNovels.filter((n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mType);
      const candidates = [tn.title, tn.shortTitle, tn.koTitle, ...(Array.isArray(tn.folders) ? tn.folders.map(normalizeFolderName) : [])].filter(Boolean);
      for (const c of candidates) {
        const matched = findBestNovelMatch(c, scoped);
        if (matched && localById.has(matched.id)) return localById.get(matched.id);
      }
      return null;
    };

    const findMatchingTrackerForLocal = (item) => {
      if (!item || !item.novel) return null;
      const mType = item.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const pool = trackerNovels.filter((tn) => tn && (tn.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mType);
      if (item.novel.id) {
        const byId = pool.find((tn) => tn.id === item.novel.id);
        if (byId) return byId;
      }
      const pseudo = pool.map((tn) => ({
        ...tn,
        aliases: [tn.shortTitle, tn.koTitle, ...(Array.isArray(tn.folders) ? tn.folders.map(normalizeFolderName) : [])].filter(Boolean)
      }));
      const names = getNovelNames(item.novel);
      for (const nm of names) {
        const hit = findBestNovelMatch(nm, pseudo);
        if (hit) return pool.find((tn) => tn.id === hit.id) || null;
      }
      return null;
    };

    const ensureLocalBook = (item) => {
      const key = `local::${item.novel.id}`;
      if (!bookMap.has(key)) {
        const tn = findMatchingTrackerForLocal(item);
        const mediaType = item.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        bookMap.set(key, {
          bookKey: key,
          novelId: item.novel.id,
          isLocal: true,
          isDownloaded: (item.chapterCount || 0) > 0,
          isOffloaded: Boolean(item.novel.offloaded && (item.chapterCount || 0) === 0),
          title: item.novel.title || tn?.title || '未命名作品',
          aliases: Array.isArray(item.novel.aliases) ? item.novel.aliases : [],
          mediaType,
          cover: tn?.cover || item.cover || '',
          localItem: item,
          trackerNovel: tn,
          cloudFiles: [],
          pendingFiles: [],
          cloudEpisodeHint: tn?.jsonCount || 0,
          pendingEpisodeHint: 0,
          totalPendingBytes: 0,
          latestCloudModTime: ''
        });
      }
      return bookMap.get(key);
    };

    // 1. Seed all local books
    localItems.forEach((item) => {
      ensureLocalBook(item);
    });

    const getOrCreateBookForTracker = (tn) => {
      const matchedLocal = findMatchingLocalForTracker(tn);
      if (matchedLocal) return ensureLocalBook(matchedLocal);
      const mediaType = tn.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const key = `tracker::${tn.id || `${mediaType}::${ReaderDB.normalizeTitle(tn.title)}`}`;
      if (!bookMap.has(key)) {
        bookMap.set(key, {
          bookKey: key,
          novelId: tn.id || null,
          isLocal: false,
          isDownloaded: false,
          isOffloaded: false,
          title: tn.title || tn.shortTitle || tn.koTitle || '未命名作品',
          aliases: [tn.shortTitle, tn.koTitle, ...(Array.isArray(tn.folders) ? tn.folders.map(normalizeFolderName) : [])].filter(Boolean),
          mediaType,
          cover: tn.cover || '',
          localItem: null,
          trackerNovel: tn,
          cloudFiles: [],
          pendingFiles: [],
          cloudEpisodeHint: Number(tn.jsonCount || 0) || 0,
          pendingEpisodeHint: 0,
          totalPendingBytes: 0,
          latestCloudModTime: ''
        });
      }
      return bookMap.get(key);
    };

    // 1.5 Seed tracker works that have translated JSONs so cloud bookshelf shows covers even before first manifest scan
    for (const tn of trackerNovels) {
      if (!tn || !(Number(tn.jsonCount || 0) > 0)) continue;
      getOrCreateBookForTracker(tn);
    }

    // 2. Attach remote files to local / tracker / cloud-only books
    for (const file of Array.isArray(remoteFiles) ? remoteFiles : []) {
      if (isNonNovelCloudFile(file)) continue;
      const fid = String(file.id);
      const mediaType = isWebtoonFileMeta(file) ? 'webtoon' : 'novel';
      const existingRec = manifestById.get(fid);
      const isWebtoonChunk = isWebtoonFileMeta(file) && /_pwa_p\d+\.json$/i.test(String(file.name || '').normalize('NFC'));
      if (existingRec && existingRec.status === 'ignored' && !isWebtoonChunk) continue;

      let book = null;
      if (existingRec && existingRec.novelId && localById.has(existingRec.novelId)) {
        const localItem = localById.get(existingRec.novelId);
        if ((localItem.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mediaType) {
          book = ensureLocalBook(localItem);
        }
      }

      if (!book) {
        const tn = matchTrackerNovelForFile(file, mediaType, trackerNovels);
        if (tn) {
          book = getOrCreateBookForTracker(tn);
        }
      }

      if (!book) {
        const leafFolder = normalizeFolderName(file.folder);
        const mappedLocalId = leafFolder && !isSharedContainerFolder(leafFolder) ? folderToLocalId.get(`${mediaType}::${leafFolder}`) : null;
        if (mappedLocalId && localById.has(mappedLocalId)) {
          book = ensureLocalBook(localById.get(mappedLocalId));
        }
      }

      if (!book) {
        const scopedNovels = localNovels.filter((n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === mediaType);
        const cleanTitle = (isSharedContainerFolder(file.folder) ? '' : cleanFolderForTitle(file.folder)) || inferTitleFromFileName(file.name);
        if (cleanTitle) {
          const matchedLocal = findBestNovelMatch(cleanTitle, scopedNovels);
          if (matchedLocal && localById.has(matchedLocal.id)) {
            book = ensureLocalBook(localById.get(matchedLocal.id));
          }
        }
      }

      if (!book) {
        const leafFolder = normalizeFolderName(file.folder);
        const isShared = isSharedContainerFolder(leafFolder);
        const cleanTitle = (isShared ? '' : cleanFolderForTitle(file.folder)) || inferTitleFromFileName(file.name) || '雲端作品';
        const normKey = ReaderDB.normalizeTitle((isShared ? '' : leafFolder) || cleanTitle) || fid;
        const key = `cloud::${mediaType}::${normKey}`;
        if (!bookMap.has(key)) {
          bookMap.set(key, {
            bookKey: key,
            novelId: null,
            isLocal: false,
            isDownloaded: false,
            isOffloaded: false,
            title: cleanTitle,
            aliases: !isShared && leafFolder && leafFolder !== cleanTitle ? [leafFolder] : [],
            mediaType,
            cover: '',
            localItem: null,
            trackerNovel: null,
            cloudFiles: [],
            pendingFiles: [],
            cloudEpisodeHint: 0,
            pendingEpisodeHint: 0,
            totalPendingBytes: 0,
            latestCloudModTime: ''
          });
        }
        book = bookMap.get(key);
      }

      book.cloudFiles.push(file);
      if (file.modifiedTime && (!book.latestCloudModTime || isRemoteNewer(file.modifiedTime, book.latestCloudModTime))) {
        book.latestCloudModTime = String(file.modifiedTime);
      }
    }

    // 3. Compute pending files & hints per book
    for (const book of bookMap.values()) {
      if (book.cloudFiles.length > 0) {
        book.pendingFiles = book.isDownloaded
          ? diffManifest(book.cloudFiles, localManifest)
          : [...book.cloudFiles];
        book.totalPendingBytes = book.pendingFiles.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
        const hintFromFiles = countDistinctEpisodeHint(book.cloudFiles);
        if (!book.cloudEpisodeHint || hintFromFiles > book.cloudEpisodeHint) {
          book.cloudEpisodeHint = Math.max(book.cloudEpisodeHint || 0, hintFromFiles);
        }
        book.pendingEpisodeHint = countDistinctEpisodeHint(book.pendingFiles);
      }
    }

    return Array.from(bookMap.values());
  }

  async function downloadCloudBook(options = {}) {
    const gasUrl = String(options.gasUrl || '').trim();
    const token = String(options.token || '').trim();
    const files = Array.isArray(options.files) ? options.files.filter((f) => f && f.id) : [];
    const bookHint = options.bookHint || null;
    const force = Boolean(options.force);
    const fetchImpl = options.fetchImpl;
    const db = options.db || ReaderDB;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

    if (!gasUrl) throw new Error('請先設定 GAS Web App 網址');
    if (!token) throw new Error('請先設定存取密鑰（Token）');
    if (!db) throw new Error('找不到資料庫模組');

    const [localManifest, initialNovels] = await Promise.all([db.listSyncManifest(), db.listNovels()]);
    const manifestById = new Map();
    const folderToNovelId = new Map();

    for (const rec of localManifest) {
      if (!rec || !rec.fileId) continue;
      manifestById.set(String(rec.fileId), rec);
      const normFolder = normalizeFolderName(rec.folder);
      if (normFolder && rec.novelId && rec.status === 'synced') {
        if (/_pwa_p\d+\.json$/i.test(String(rec.name || '')) && rec.mediaType !== 'webtoon') continue;
        const recMedia = rec.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        folderToNovelId.set(`${recMedia}::${normFolder}`, rec.novelId);
      }
    }

    const pendingFiles = diffManifest(files, localManifest, { force });
    if (!pendingFiles.length) {
      return {
        totalRemote: files.length,
        pendingCount: 0,
        fetchedCount: 0,
        syncedCount: 0,
        ignoredCount: 0,
        failedCount: 0,
        failedFiles: [],
        addedChapters: 0,
        updatedChapters: 0,
        addedTerms: 0,
        updatedTerms: 0,
        primaryNovelId: bookHint?.novelId || initialNovels[0]?.id || null,
        byNovel: {},
        summaryText: '目前已是最新'
      };
    }

    let currentNovels = initialNovels;
    const queue = buildSyncBatches(pendingFiles, {
      maxFiles: options.maxBatchFiles || MAX_BATCH_FILES,
      maxBytes: options.maxBatchBytes || MAX_BATCH_BYTES
    });

    const totalPending = pendingFiles.length;
    let processedCount = 0;
    let fetchedCount = 0;
    let syncedCount = 0;
    let ignoredCount = 0;
    let truncationRounds = 0;
    const failedFileMap = new Map();
    const byNovel = {};
    let primaryNovelId = bookHint?.novelId && initialNovels.some((n) => n.id === bookHint.novelId) ? bookHint.novelId : null;

    let addedChapters = 0;
    let updatedChapters = 0;
    let addedTerms = 0;
    let updatedTerms = 0;

    const accumulateByNovel = (statsObj) => {
      if (!statsObj || !statsObj.byNovel) return;
      for (const [nid, info] of Object.entries(statsObj.byNovel)) {
        if (!byNovel[nid]) {
          byNovel[nid] = {
            title: info.title || '',
            addedChapters: 0,
            updatedChapters: 0,
            addedTerms: 0,
            updatedTerms: 0
          };
        }
        if (info.title) byNovel[nid].title = info.title;
        byNovel[nid].addedChapters += info.addedChapters || 0;
        byNovel[nid].updatedChapters += info.updatedChapters || 0;
        byNovel[nid].addedTerms += info.addedTerms || 0;
        byNovel[nid].updatedTerms += info.updatedTerms || 0;
      }
    };

    let effectiveMaxBytes = options.maxBatchBytes || MAX_BATCH_BYTES;

    while (queue.length > 0) {
      const batch = queue.shift();
      const batchIds = batch.map((f) => String(f.id));
      const metaById = new Map(batch.map((f) => [String(f.id), f]));

      onProgress({
        phase: 'downloading',
        message: `下載 ${Math.min(processedCount + 1, totalPending)}/${totalPending}…`,
        current: processedCount,
        total: totalPending,
        bookKey: bookHint?.bookKey || null
      });

      let batchRes;
      try {
        batchRes = await gasPost(fetchImpl, gasUrl, {
          token,
          action: 'batch',
          ids: batchIds
        });
      } catch (err) {
        if (err && err.isAuthError) throw err;
        for (const f of batch) failedFileMap.set(String(f.id), f);
        continue;
      }

      const rawItems = Array.isArray(batchRes.items)
        ? batchRes.items
        : Array.isArray(batchRes.files)
          ? batchRes.files
          : [];

      const returnedIds = new Set();
      const workingNovels = currentNovels.map((n) => ({ ...n }));
      const manifestBatch = [];
      const pendingMerges = [];
      let provisionalPrimaryId = primaryNovelId;

      for (const item of rawItems) {
        if (!item || !item.id) continue;
        const fid = String(item.id);
        if (returnedIds.has(fid)) continue;
        returnedIds.add(fid);
        failedFileMap.delete(fid);

        const meta = metaById.get(fid) || {};
        const name = String(item.name || meta.name || '').normalize('NFC');
        const folder = normalizeFolderName(item.folder !== undefined ? item.folder : meta.folder);
        const size = Number(item.size !== undefined ? item.size : meta.size) || 0;
        const modifiedTime = String(item.modifiedTime || meta.modifiedTime || '');

        fetchedCount++;
        processedCount++;

        let payload;
        try {
          const rawBody = item.content !== undefined ? item.content : item.data !== undefined ? item.data : item;
          payload = parseJsonContent(rawBody);
        } catch {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        const classification = classifyCloudPayload(payload);
        if (classification.kind === 'tracker-status') {
          saveTrackerStatus(payload, db);
          continue;
        }
        if (classification.kind === 'ignored') {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        const resolved = resolveTargetNovelForFile(
          { id: fid, name, folder, size, modifiedTime },
          payload,
          classification.kind,
          { novels: workingNovels, manifestById, folderToNovelId }
        );

        const mergeOptions = { ...(resolved.mergeOptions || {}), modifiedTime };
        if (bookHint && classification.kind !== 'library') {
          const hintMediaType =
            classification.mediaType === 'webtoon' || payload?.mediaType === 'webtoon' || bookHint.mediaType === 'webtoon'
              ? 'webtoon'
              : 'novel';
          mergeOptions.mediaType = hintMediaType;
          if (bookHint.cover) {
            mergeOptions.cover = bookHint.cover;
            mergeOptions.preferCover = true;
          }
          if (provisionalPrimaryId && workingNovels.some((n) => n.id === provisionalPrimaryId)) {
            mergeOptions.activeNovelId = provisionalPrimaryId;
          } else if (bookHint.novelId) {
            mergeOptions.activeNovelId = bookHint.novelId;
          }
          if (bookHint.title) {
            mergeOptions.activeNovelTitle = bookHint.title;
            mergeOptions.preferTitle = true;
          }
          if (Array.isArray(bookHint.aliases) && bookHint.aliases.length) {
            mergeOptions.activeNovelAliases = Array.from(
              new Set([...(Array.isArray(mergeOptions.activeNovelAliases) ? mergeOptions.activeNovelAliases : []), ...bookHint.aliases])
            );
          }
        }

        const fileMediaType =
          classification.mediaType === 'webtoon' || payload?.mediaType === 'webtoon' ? 'webtoon' : 'novel';

        let extractedNovels = null;
        try {
          extractedNovels = ReaderDB.extractIncomingNovels(resolved.payloadForMerge, mergeOptions);
        } catch {
          const ignoredRec = {
            fileId: fid,
            name,
            folder,
            size,
            modifiedTime,
            novelId: null,
            novelIds: [],
            payloadKind: 'ignored',
            status: 'ignored',
            updatedAt: Date.now()
          };
          manifestBatch.push(ignoredRec);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          continue;
        }

        for (const inc of extractedNovels) {
          if (!inc || typeof inc !== 'object') continue;
          const incMedia = inc.mediaType === 'webtoon' ? 'webtoon' : 'novel';
          const incId = inc.id ? String(inc.id).trim() : '';
          const incNorm = ReaderDB.normalizeTitle(inc.title);
          let matched = incId
            ? workingNovels.find((n) => n.id === incId && ((n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incMedia || (incMedia === 'webtoon' && incId.startsWith('webtoon_'))))
            : null;
          if (!matched && incNorm) {
            matched = workingNovels.find(
              (n) => (n.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incMedia && ReaderDB.normalizeTitle(n.title) === incNorm
            );
          }
          if (!matched) {
            const provId =
              incId && !workingNovels.some((n) => n.id === incId)
                ? incId
                : ReaderDB.uid(incMedia === 'webtoon' ? 'webtoon' : 'novel');
            workingNovels.push({
              id: provId,
              title: inc.title,
              mediaType: incMedia,
              ...(Array.isArray(inc.aliases) && inc.aliases.length ? { aliases: inc.aliases } : {})
            });
            if (extractedNovels.length === 1 && !mergeOptions.activeNovelId) {
              inc.id = provId;
              mergeOptions.activeNovelId = provId;
            }
            if (!provisionalPrimaryId) provisionalPrimaryId = provId;
            if (folder && !isSharedContainerFolder(folder) && classification.kind !== 'library') {
              folderToNovelId.set(`${fileMediaType}::${folder}`, provId);
            }
          } else {
            if (!provisionalPrimaryId) provisionalPrimaryId = matched.id;
            if (folder && !isSharedContainerFolder(folder) && classification.kind !== 'library') {
              folderToNovelId.set(`${fileMediaType}::${folder}`, matched.id);
            }
          }
        }

        pendingMerges.push({
          fid,
          name,
          folder,
          size,
          modifiedTime,
          classification,
          fileMediaType,
          payloadForMerge: resolved.payloadForMerge,
          mergeOptions,
          incomingNovels: extractedNovels
        });
      }

      if (pendingMerges.length > 0) {
        if (typeof db.mergeLibraryPayloadsBatch === 'function') {
          const batchOut = await db.mergeLibraryPayloadsBatch(
            pendingMerges.map((m) => ({
              payload: m.payloadForMerge,
              options: m.mergeOptions,
              incomingNovels: m.incomingNovels
            }))
          );
          const stats = batchOut?.stats || {};
          addedChapters += stats.addedChapters || 0;
          updatedChapters += stats.updatedChapters || 0;
          addedTerms += stats.addedTerms || 0;
          updatedTerms += stats.updatedTerms || 0;
          accumulateByNovel(stats);

          pendingMerges.forEach((m, idx) => {
            const entryInfo = batchOut?.perEntry?.[idx] || {};
            const touchedIds = Array.isArray(entryInfo.touchedNovelIds) && entryInfo.touchedNovelIds.length
              ? entryInfo.touchedNovelIds
              : entryInfo.primaryNovelId
                ? [entryInfo.primaryNovelId]
                : [];
            const fileNovelId = entryInfo.primaryNovelId || touchedIds[0] || null;
            if (fileNovelId && !primaryNovelId) primaryNovelId = fileNovelId;
            if (m.folder && !isSharedContainerFolder(m.folder) && fileNovelId && m.classification.kind !== 'library') {
              folderToNovelId.set(`${m.fileMediaType}::${m.folder}`, fileNovelId);
            }
            const syncedRec = {
              fileId: m.fid,
              name: m.name,
              folder: m.folder,
              size: m.size,
              modifiedTime: m.modifiedTime,
              novelId: fileNovelId,
              novelIds: touchedIds,
              mediaType: m.fileMediaType,
              payloadKind: m.classification.kind,
              status: 'synced',
              updatedAt: Date.now()
            };
            manifestBatch.push(syncedRec);
            manifestById.set(m.fid, syncedRec);
            syncedCount++;
          });
        } else {
          for (const m of pendingMerges) {
            const stats = await db.mergeLibraryPayload(m.payloadForMerge, m.mergeOptions);
            const touchedIds = Array.isArray(stats.touchedNovelIds) && stats.touchedNovelIds.length
              ? stats.touchedNovelIds
              : stats.primaryNovelId
                ? [stats.primaryNovelId]
                : [];
            const fileNovelId = stats.primaryNovelId || touchedIds[0] || null;
            if (fileNovelId && !primaryNovelId) primaryNovelId = fileNovelId;
            if (m.folder && !isSharedContainerFolder(m.folder) && fileNovelId && m.classification.kind !== 'library') {
              folderToNovelId.set(`${m.fileMediaType}::${m.folder}`, fileNovelId);
            }
            addedChapters += stats.addedChapters || 0;
            updatedChapters += stats.updatedChapters || 0;
            addedTerms += stats.addedTerms || 0;
            updatedTerms += stats.updatedTerms || 0;
            accumulateByNovel(stats);
            const syncedRec = {
              fileId: m.fid,
              name: m.name,
              folder: m.folder,
              size: m.size,
              modifiedTime: m.modifiedTime,
              novelId: fileNovelId,
              novelIds: touchedIds,
              mediaType: m.fileMediaType,
              payloadKind: m.classification.kind,
              status: 'synced',
              updatedAt: Date.now()
            };
            manifestBatch.push(syncedRec);
            manifestById.set(m.fid, syncedRec);
            syncedCount++;
          }
        }
        currentNovels = await db.listNovels();
      }

      if (manifestBatch.length > 0) {
        await db.putSyncManifestBatch(manifestBatch);
      }

      onProgress({
        phase: 'downloading',
        message: `下載 ${processedCount}/${totalPending}…`,
        current: processedCount,
        total: totalPending,
        bookKey: bookHint?.bookKey || null
      });

      const unreturned = batch.filter((f) => !returnedIds.has(String(f.id)));
      const madeProgress = unreturned.length < batch.length;
      if (unreturned.length > 0) {
        if (madeProgress && truncationRounds < MAX_TRUNCATION_ROUNDS) {
          truncationRounds++;
          if (!options.maxBatchBytes) {
            effectiveMaxBytes = Math.max(2 * 1024 * 1024, Math.floor(effectiveMaxBytes * 0.75));
          }
          const retryBatches = buildSyncBatches(unreturned, {
            maxFiles: options.maxBatchFiles || MAX_BATCH_FILES,
            maxBytes: effectiveMaxBytes
          });
          queue.unshift(...retryBatches);
        } else {
          for (const f of unreturned) failedFileMap.set(String(f.id), f);
        }
      }
    }

    const failedFiles = Array.from(failedFileMap.values());
    const result = {
      totalRemote: files.length,
      pendingCount: totalPending,
      fetchedCount,
      syncedCount,
      ignoredCount,
      failedCount: failedFiles.length,
      failedFiles,
      addedChapters,
      updatedChapters,
      addedTerms,
      updatedTerms,
      primaryNovelId: primaryNovelId || currentNovels[0]?.id || null,
      byNovel
    };
    result.summaryText = formatSyncSummary(result);
    return result;
  }

  return {
    STORAGE_KEY,
    TRACKER_STORAGE_KEY,
    WAITFREE_OVERRIDES_KEY,
    hydrateTrackerStatus,
    loadTrackerStatus,
    saveTrackerStatus,
    loadCloudCatalog,
    saveCloudCatalog,
    isWebtoonFileMeta,
    isNonNovelCloudFile,
    refreshCloudCatalog,
    buildCloudBooks,
    downloadCloudBook,
    loadWaitfreeOverrides,
    saveWaitfreeOverride,
    clearWaitfreeOverride,
    resolveWaitfreeState,
    fetchTrackerStatusOnly,
    MAX_BATCH_FILES,
    MAX_BATCH_BYTES,
    loadConfig,
    saveConfig,
    normalizeFolderName,
    isSharedContainerFolder,
    cleanFolderForTitle,
    isRemoteNewer,
    diffManifest,
    buildSyncBatches,
    parseJsonContent,
    classifyCloudPayload,
    bigramSimilarity,
    isOrderedSubsequence,
    isReverseSubsequenceMatch,
    inferTitleFromFirstBlock,
    findBestNovelMatch,
    resolveTargetNovelForFile,
    gasPost,
    formatSyncSummary,
    runCloudSync
  };
});
