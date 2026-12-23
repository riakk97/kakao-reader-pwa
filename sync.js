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
  const IGNORED_FILENAME_PATTERN = /^(?:ocr_blocks|zh_blocks|manifest)\.json$/i;
  const MAX_BATCH_FILES = 15;
  const MAX_BATCH_BYTES = 4 * 1024 * 1024; // 4 MB
  const MAX_TRUNCATION_ROUNDS = 24;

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

  function loadTrackerStatus() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(TRACKER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.format === 'kkp-tracker-status-v1' ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveTrackerStatus(payload) {
    if (!payload || typeof payload !== 'object' || payload.format !== 'kkp-tracker-status-v1') return null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore storage quota errors
    }
    return payload;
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

  function isOrderedSubsequence(shortStr, longStr) {
    const s1 = ReaderDB.normalizeTitle(shortStr).replace(/\s+/g, '');
    const s2 = ReaderDB.normalizeTitle(longStr).replace(/\s+/g, '');
    if (s1.length < 2 || s2.length < s1.length) return false;

    const seq1 = extractSequelMarkers(s1);
    const seq2 = extractSequelMarkers(s2);
    if (seq1.length && seq2.length && seq1.join(',') !== seq2.join(',')) {
      return false;
    }

    let i = 0;
    for (let j = 0; j < s2.length && i < s1.length; j++) {
      if (s1[i] === s2[j]) i++;
    }
    return i === s1.length;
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
          getNovelNames(n).some((name) => isOrderedSubsequence(name, clean))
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
    const folderTitle = cleanFolderForTitle(folder);
    const folderKey = folder ? `${incomingMediaType}::${folder}` : '';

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
        const subMatched = placeholders.filter((n) => isOrderedSubsequence(n.title, explicitTitle));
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
      folderTitle,
      folder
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
          activeNovelTitle: explicitTitle || folderTitle || folder || '未命名條漫',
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

      if (!matched && folder) {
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
    if (folder) {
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

    if (folder) {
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
      if (normFolder && rec.novelId && rec.status === 'synced') {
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
          await db.putSyncManifestBatch([ignoredRec]);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          onProgress({
            phase: 'downloading',
            message: `下載 ${processedCount}/${totalPending} 個新檔案…`,
            current: processedCount,
            total: totalPending
          });
          continue;
        }

        const classification = classifyCloudPayload(payload);
        if (classification.kind === 'tracker-status') {
          saveTrackerStatus(payload);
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
          await db.putSyncManifestBatch([trackerRec]);
          manifestById.set(fid, trackerRec);
          syncedCount++;
          onProgress({
            phase: 'downloading',
            message: `下載 ${processedCount}/${totalPending} 個新檔案…`,
            current: processedCount,
            total: totalPending
          });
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
          await db.putSyncManifestBatch([ignoredRec]);
          manifestById.set(fid, ignoredRec);
          ignoredCount++;
          onProgress({
            phase: 'downloading',
            message: `下載 ${processedCount}/${totalPending} 個新檔案…`,
            current: processedCount,
            total: totalPending
          });
          continue;
        }

        const resolved = resolveTargetNovelForFile(
          { id: fid, name, folder, size, modifiedTime },
          payload,
          classification.kind,
          { novels: currentNovels, manifestById, folderToNovelId }
        );

        const stats = await db.mergeLibraryPayload(resolved.payloadForMerge, resolved.mergeOptions);
        currentNovels = await db.listNovels();

        const touchedIds = Array.isArray(stats.touchedNovelIds) && stats.touchedNovelIds.length
          ? stats.touchedNovelIds
          : stats.primaryNovelId
            ? [stats.primaryNovelId]
            : [];
        const fileNovelId = stats.primaryNovelId || touchedIds[0] || null;
        if (fileNovelId && !primaryNovelId) {
          primaryNovelId = fileNovelId;
        }
        const fileMediaType =
          classification.mediaType === 'webtoon' || payload?.mediaType === 'webtoon' ? 'webtoon' : 'novel';
        if (folder && fileNovelId && classification.kind !== 'library') {
          folderToNovelId.set(`${fileMediaType}::${folder}`, fileNovelId);
        }

        addedChapters += stats.addedChapters || 0;
        updatedChapters += stats.updatedChapters || 0;
        addedTerms += stats.addedTerms || 0;
        updatedTerms += stats.updatedTerms || 0;

        if (stats.byNovel) {
          for (const [nid, info] of Object.entries(stats.byNovel)) {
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
        }

        const syncedRec = {
          fileId: fid,
          name,
          folder,
          size,
          modifiedTime,
          novelId: fileNovelId,
          novelIds: touchedIds,
          mediaType: fileMediaType,
          payloadKind: classification.kind,
          status: 'synced',
          updatedAt: Date.now()
        };
        await db.putSyncManifestBatch([syncedRec]);
        manifestById.set(fid, syncedRec);
        syncedCount++;

        onProgress({
          phase: 'downloading',
          message: `下載 ${processedCount}/${totalPending} 個新檔案…`,
          current: processedCount,
          total: totalPending
        });
      }

      // 8MB truncation guard: unreturned IDs MUST NOT be marked as synced.
      const unreturned = batch.filter((f) => !returnedIds.has(String(f.id)));
      if (unreturned.length > 0) {
        if (returnedIds.size > 0 && truncationRounds < MAX_TRUNCATION_ROUNDS) {
          truncationRounds++;
          const retryBatches = buildSyncBatches(unreturned, {
            maxFiles: options.maxBatchFiles || MAX_BATCH_FILES,
            maxBytes: options.maxBatchBytes || MAX_BATCH_BYTES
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
    saveTrackerStatus(payload);
    return payload;
  }

  return {
    STORAGE_KEY,
    TRACKER_STORAGE_KEY,
    WAITFREE_OVERRIDES_KEY,
    loadTrackerStatus,
    saveTrackerStatus,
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
    cleanFolderForTitle,
    isRemoteNewer,
    diffManifest,
    buildSyncBatches,
    parseJsonContent,
    classifyCloudPayload,
    bigramSimilarity,
    isOrderedSubsequence,
    inferTitleFromFirstBlock,
    findBestNovelMatch,
    resolveTargetNovelForFile,
    gasPost,
    formatSyncSummary,
    runCloudSync
  };
});
