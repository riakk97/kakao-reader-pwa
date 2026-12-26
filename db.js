(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ReaderDB = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DB_NAME = 'kkp_reader_pwa_db';
  const DB_VERSION = 3;
  const REPAIR_VERSION = 2;

  const STORES = {
    NOVELS: 'novels',
    CHAPTERS: 'chapters',
    CHAPTER_BODIES: 'chapterBodies',
    GLOSSARY: 'glossary',
    PROGRESS: 'readingProgress',
    SETTINGS: 'appSettings',
    SYNC_MANIFEST: 'sync_manifest'
  };

  let dbPromise = null;

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function normalizeTitle(title) {
    return String(title || '')
      .normalize('NFC')
      .trim()
      .replace(/[《》「」『』【】[\]()（）]/g, '')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  const WEBTOON_SUFFIX_RE = /(?:[（(]\s*條漫\s*[)）]|\s+條漫)\s*$/;

  function hasWebtoonTitleSuffix(title) {
    return WEBTOON_SUFFIX_RE.test(String(title || '').normalize('NFC').trim());
  }

  function stripWebtoonTitleSuffix(title) {
    return String(title || '').normalize('NFC').replace(WEBTOON_SUFFIX_RE, '').trim();
  }

  function hasValidImageSrc(src) {
    const s = String(src || '').trim();
    return /^data:image\//i.test(s) || /^https?:\/\//i.test(s);
  }

  function isWebtoonParagraphList(paragraphs) {
    if (!Array.isArray(paragraphs)) return false;
    const nonBlank = paragraphs.filter((p) => p && p.type !== 'blank');
    if (nonBlank.length < 1) return false;
    for (const blk of nonBlank) {
      if (blk.type === 'image') {
        const src = String(blk.src || '').trim();
        if (!/^data:image\//i.test(src)) return false;
        if (String(blk.zh || '').trim() || String(blk.ko || '').trim() || String(blk.caption || '').trim()) {
          return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }

  function isBrokenImageOnlyChapter(ch) {
    if (!ch || typeof ch !== 'object') return false;
    const paras = Array.isArray(ch.paragraphs) ? ch.paragraphs : [];
    const nonBlank = paras.filter((p) => p && p.type !== 'blank');
    if (ch.mediaType === 'webtoon') {
      const hasValidDataImg = nonBlank.some(
        (blk) => blk.type === 'image' && /^data:image\//i.test(String(blk.src || '').trim())
      );
      if (!hasValidDataImg) return true;
    }
    if (!nonBlank.length) return false;
    let hasValidImg = false;
    for (const blk of nonBlank) {
      if (blk.type !== 'image') return false;
      if (String(blk.zh || '').trim() || String(blk.ko || '').trim() || String(blk.caption || '').trim()) {
        return false;
      }
      if (hasValidImageSrc(blk.src)) {
        hasValidImg = true;
      }
    }
    return !hasValidImg;
  }

  function isWebtoonChapterRecord(ch) {
    if (!ch || typeof ch !== 'object') return false;
    if (ch.mediaType === 'webtoon') return true;
    if (Number.isInteger(ch.partCount) && ch.partCount > 1) return true;
    return isWebtoonParagraphList(ch.paragraphs);
  }

  function extractVolumeAndChapter(title, id) {
    const t = String(title || '').normalize('NFC').trim();
    const idStr = String(id || '').normalize('NFC').trim();

    const volEpPatterns = [
      /(?:第\s*(\d+)\s*[卷冊册部季]|(\d+)\s*(?:권|부|[卷冊册]))\s*[-·・:：_/\s]*\s*(?:第\s*|제\s*)?(\d+)\s*(?:[話화회章回篇]|(?:ep|episode|ch|chapter)\b)/i,
      /\b(?:vol(?:ume)?|v)\.?\s*(\d+)\s*[-·・:：_/\s]*\s*(?:(?:ep(?:isode)?|ch(?:apter)?)\.?\s*(\d+)|(?:第\s*)?(\d+)\s*[話화회章回篇])\b/i,
      /(?:^|[_-])v(?:ol)?0*(\d+)[_-](?:ch|ep)?0*(\d+)(?:$|[_-])/i
    ];

    for (const source of [t, idStr]) {
      if (!source) continue;
      for (let i = 0; i < volEpPatterns.length; i++) {
        const m = volEpPatterns[i].exec(source);
        if (!m) continue;
        const vol = parseInt(i === 0 ? (m[1] || m[2]) : m[1], 10);
        const ep = parseInt(i === 0 ? m[3] : (m[2] || m[3]), 10);
        if (Number.isFinite(vol) && vol > 0 && Number.isFinite(ep) && ep >= 0) {
          return { volumeNum: vol, chapterNum: ep };
        }
      }
    }

    const patterns = [
      /第\s*(\d+)\s*[話화회章回篇]/i,
      /(\d+)\s*[話화회章回篇]/i,
      /(?:ep|episode|ch|chapter)\.?\s*(\d+)/i,
      /^0*(\d+)$/,
      /(\d+)/
    ];
    for (const re of patterns) {
      const m = re.exec(t);
      if (m) {
        const num = parseInt(m[1], 10);
        if (Number.isFinite(num)) return { volumeNum: null, chapterNum: num };
      }
    }
    if (idStr) {
      const m = /(?:^|[_-])0*(\d+)(?:$|[_-])/.exec(idStr) || /(\d+)$/.exec(idStr);
      if (m) {
        const num = parseInt(m[1], 10);
        if (Number.isFinite(num)) return { volumeNum: null, chapterNum: num };
      }
    }
    return { volumeNum: null, chapterNum: null };
  }

  function extractChapterNumber(title, id) {
    return extractVolumeAndChapter(title, id).chapterNum;
  }

  function isGenericChapterTitle(title) {
    const t = String(title || '').normalize('NFC').trim();
    if (!t) return true;
    return /^(?:(?:第\s*\d+\s*[卷冊册部季]|\d+\s*(?:권|부|[卷冊册])|(?:vol(?:ume)?|v)\.?\s*\d+)\s*[-·・:：\s]*)?(?:(?:第\s*|제\s*)?\d+\s*[話화회章回篇]?|(?:ep|episode|ch|chapter)\.?\s*\d+)$/i.test(t);
  }

  function resolveChapterTitle(incomingTitle, existingTitle) {
    if (!existingTitle) return incomingTitle;
    if (isGenericChapterTitle(incomingTitle)) {
      if (!isGenericChapterTitle(existingTitle)) {
        return existingTitle;
      }
      const existingVol = extractVolumeAndChapter(existingTitle).volumeNum;
      const incomingVol = extractVolumeAndChapter(incomingTitle).volumeNum;
      if (existingVol !== null && incomingVol === null) {
        return existingTitle;
      }
    }
    return incomingTitle;
  }

  function buildChapterMergeKey(ch) {
    const parsed = extractVolumeAndChapter(ch && ch.title, ch && ch.id);
    const vol = Number.isInteger(ch && ch.volumeNum) && ch.volumeNum > 0 ? ch.volumeNum : parsed.volumeNum;
    const num = Number.isInteger(ch && ch.chapterNum) ? ch.chapterNum : parsed.chapterNum;
    if (vol !== null && num !== null) return `vol:${vol}:num:${num}`;
    if (num !== null) return `num:${num}`;
    if (ch && ch.id) return `id:${String(ch.id).trim()}`;
    return `title:${normalizeTitle(ch && ch.title)}`;
  }

  function normalizeNotesList(rawNotes) {
    if (!Array.isArray(rawNotes)) return [];
    const out = [];
    for (const item of rawNotes) {
      if (typeof item === 'string') {
        const text = item.trim();
        if (text) out.push({ term: '', text });
      } else if (item && typeof item === 'object') {
        const text = String(item.text || item.note || item.content || '').trim();
        const term = String(item.term || item.label || item.title || '').trim();
        if (text) out.push({ term, text });
      }
    }
    return out;
  }

  function normalizeParagraphBlock(p) {
    if (typeof p === 'string') {
      return {
        type: 'paragraph',
        align: 'left',
        italic: false,
        bold: false,
        ko: '',
        zh: p
      };
    }
    const block = p || {};
    const out = {
      type: block.type || 'paragraph',
      align: block.align || 'left',
      italic: Boolean(block.italic),
      bold: Boolean(block.bold),
      ko: typeof block.ko === 'string' ? block.ko : '',
      zh: typeof block.zh === 'string' ? block.zh : ''
    };
    if (out.type === 'image' || (typeof block.src === 'string' && block.src.trim())) {
      out.type = 'image';
      out.src = typeof block.src === 'string' ? block.src.trim() : '';
      if (typeof block.alt === 'string' && block.alt) out.alt = block.alt;
      if (typeof block.caption === 'string' && block.caption) out.caption = block.caption;
    }
    const notes = normalizeNotesList(block.notes);
    if (notes.length) {
      out.notes = notes;
    }
    return out;
  }

  function hashString64(str) {
    const s = String(str || '');
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `h64:${s.length}:${(h2 >>> 0).toString(16)}:${(h1 >>> 0).toString(16)}`;
  }

  function compactContentSig(sig) {
    const s = String(sig || '');
    if (!s) return '';
    if (s.startsWith('h64:') && s.length <= 64) return s;
    return hashString64(s);
  }

  function chapterContentSignature(ch) {
    const chNotes = normalizeNotesList(ch.notes);
    const raw = JSON.stringify({
      title: String(ch.title || '').trim(),
      summary: String(ch.summary || '').trim(),
      sourceUrl: String(ch.sourceUrl || '').trim(),
      ...(chNotes.length ? { notes: chNotes } : {}),
      paragraphs: Array.isArray(ch.paragraphs) ? ch.paragraphs.map(normalizeParagraphBlock) : []
    });
    return hashString64(raw);
  }

  function reconstructChapterParts(ch) {
    if (!ch || typeof ch !== 'object') return {};
    if (ch.parts && typeof ch.parts === 'object') {
      const out = {};
      let hasAny = false;
      for (const [k, v] of Object.entries(ch.parts)) {
        if (Array.isArray(v)) {
          out[k] = v;
          hasAny = true;
        }
      }
      if (hasAny) return out;
    }
    const paragraphs = Array.isArray(ch.paragraphs) ? ch.paragraphs : [];
    const received = Array.isArray(ch.receivedParts)
      ? ch.receivedParts
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 0)
          .sort((a, b) => a - b)
      : [];
    const partLengths = ch.partLengths && typeof ch.partLengths === 'object' ? ch.partLengths : null;
    if (!received.length || !partLengths) return {};

    let totalLen = 0;
    for (const pNum of received) {
      const len = partLengths[String(pNum)];
      if (!Number.isInteger(len) || len < 0) return {};
      totalLen += len;
    }
    if (totalLen !== paragraphs.length) return {};

    const out = {};
    let offset = 0;
    for (const pNum of received) {
      const len = partLengths[String(pNum)];
      out[String(pNum)] = paragraphs.slice(offset, offset + len);
      offset += len;
    }
    return out;
  }

  function splitChapterRecord(ch) {
    const paragraphs = Array.isArray(ch.paragraphs) ? ch.paragraphs : [];
    const nonBlank = paragraphs.filter((p) => p && p.type !== 'blank');
    const hasValidWebtoonImages = nonBlank.some(
      (blk) => blk.type === 'image' && /^data:image\//i.test(String(blk.src || '').trim())
    );
    const brokenImage = isBrokenImageOnlyChapter({ ...ch, paragraphs });
    const meta = {
      key: ch.key,
      id: ch.id,
      novelId: ch.novelId,
      mediaType: ch.mediaType === 'webtoon' ? 'webtoon' : 'novel',
      mergeKey: ch.mergeKey || buildChapterMergeKey(ch),
      ...(Number.isInteger(ch.volumeNum) && ch.volumeNum > 0 ? { volumeNum: ch.volumeNum } : {}),
      chapterNum: ch.chapterNum ?? null,
      sortOrder: typeof ch.sortOrder === 'number' ? ch.sortOrder : 0,
      title: ch.title || '',
      sourceUrl: ch.sourceUrl || '',
      summary: ch.summary || '',
      ...(Array.isArray(ch.notes) && ch.notes.length ? { notes: ch.notes } : {}),
      ...(Number.isInteger(ch.partCount) ? { partCount: ch.partCount } : {}),
      ...(Array.isArray(ch.receivedParts) ? { receivedParts: ch.receivedParts } : {}),
      ...(ch.partLengths && typeof ch.partLengths === 'object' ? { partLengths: ch.partLengths } : {}),
      ...(ch.partSigs && typeof ch.partSigs === 'object' ? { partSigs: ch.partSigs } : {}),
      ...(typeof ch.chunkGen === 'string' && ch.chunkGen ? { chunkGen: ch.chunkGen } : {}),
      ...(typeof ch.maxPartMtime === 'number' && ch.maxPartMtime > 0 ? { maxPartMtime: ch.maxPartMtime } : {}),
      paraCount: nonBlank.length,
      hasValidWebtoonImages,
      isBrokenImage: brokenImage,
      contentSig: ch.contentSig ? compactContentSig(ch.contentSig) : '',
      createdAt: ch.createdAt || Date.now(),
      updatedAt: ch.updatedAt || Date.now()
    };
    const body = {
      key: ch.key,
      novelId: ch.novelId,
      paragraphs
    };
    return { meta, body };
  }

  function joinChapterMetaAndBody(meta, body) {
    if (!meta) return null;
    const merged = { ...meta };
    if (body && Array.isArray(body.paragraphs)) {
      merged.paragraphs = body.paragraphs;
    } else if (!Array.isArray(merged.paragraphs)) {
      merged.paragraphs = [];
    }
    if (body && body.parts && typeof body.parts === 'object') {
      merged.parts = body.parts;
    }
    return merged;
  }

  function compareChapters(a, b) {
    const va = Number.isInteger(a.volumeNum) && a.volumeNum > 0
      ? a.volumeNum
      : extractVolumeAndChapter(a.title, a.id).volumeNum;
    const vb = Number.isInteger(b.volumeNum) && b.volumeNum > 0
      ? b.volumeNum
      : extractVolumeAndChapter(b.title, b.id).volumeNum;
    const na = typeof a.chapterNum === 'number' ? a.chapterNum : null;
    const nb = typeof b.chapterNum === 'number' ? b.chapterNum : null;
    if (na !== null && nb !== null) {
      if (va !== null || vb !== null) {
        const vDiff = (va ?? 1) - (vb ?? 1);
        if (vDiff !== 0) return vDiff;
      }
      if (na !== nb) return na - nb;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    }
    const sa = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
    const sb = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
    if (sa !== sb) return sa - sb;
    return (a.createdAt || 0) - (b.createdAt || 0);
  }

  function normalizeChapterInput(rawCh, fallbackFileName = '', idx = 0) {
    const ch = rawCh && typeof rawCh === 'object' ? rawCh : {};
    let rawParas = null;
    if (Array.isArray(ch.paragraphs)) rawParas = ch.paragraphs;
    else if (Array.isArray(ch.blocks)) rawParas = ch.blocks;
    else if (Array.isArray(ch.translated_paragraphs)) rawParas = ch.translated_paragraphs;
    else if (Array.isArray(ch.content)) rawParas = ch.content;
    else if (typeof ch.content === 'string') {
      rawParas = ch.content
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }

    const paragraphs = Array.isArray(rawParas) ? rawParas.map(normalizeParagraphBlock) : [];
    let title = String(ch.title || ch.chapterTitle || ch.name || '')
      .normalize('NFC')
      .trim();

    if (!title && fallbackFileName) {
      const base = String(fallbackFileName)
        .normalize('NFC')
        .replace(/\.json$/i, '')
        .trim();
      const loc = extractVolumeAndChapter(base, ch.id || '');
      if (loc.volumeNum !== null && loc.chapterNum !== null) {
        title = `第 ${loc.volumeNum} 卷 第 ${loc.chapterNum} 話`;
      } else if (loc.chapterNum !== null) {
        title = `${String(loc.chapterNum).padStart(3, '0')}話`;
      } else {
        title = base;
      }
    }
    if (!title) {
      title = `第 ${idx + 1} 話`;
    }

    const mediaType = ch.mediaType === 'webtoon' || isWebtoonParagraphList(paragraphs) ? 'webtoon' : 'novel';
    const partIndex = Number.isInteger(ch.partIndex) && ch.partIndex >= 0 ? ch.partIndex : null;
    const partCount = Number.isInteger(ch.partCount) && ch.partCount > 0 ? ch.partCount : null;
    const locFromTitle = extractVolumeAndChapter(title, ch.id || '');
    const volumeNum =
      Number.isInteger(ch.volumeNum) && ch.volumeNum > 0
        ? ch.volumeNum
        : (locFromTitle.volumeNum !== null ? locFromTitle.volumeNum : undefined);
    const chapterNum = Number.isInteger(ch.chapterNum)
      ? ch.chapterNum
      : (locFromTitle.chapterNum !== null ? locFromTitle.chapterNum : undefined);
    const chunkGen = String(ch.chunkGen || ch.generation || ch.sliceGeneration || ch.buildId || '').trim();
    const modifiedTime = typeof ch.modifiedTime === 'string' ? ch.modifiedTime : '';
    const chNotes = normalizeNotesList(ch.notes || ch.translator_notes || ch.translatorNotes);

    return {
      id: ch.id ? String(ch.id).trim() : '',
      title,
      sourceUrl: String(ch.sourceUrl || ''),
      summary: String(ch.summary || ch.chapter_summary || '').trim(),
      mediaType,
      ...(chNotes.length ? { notes: chNotes } : {}),
      ...(volumeNum !== undefined ? { volumeNum } : {}),
      ...(chapterNum !== undefined ? { chapterNum } : {}),
      ...(partIndex !== null ? { partIndex } : {}),
      ...(partCount !== null ? { partCount } : {}),
      ...(chunkGen ? { chunkGen } : {}),
      ...(modifiedTime ? { modifiedTime } : {}),
      paragraphs,
      createdAt: ch.createdAt
    };
  }

  function collectAliases(sources, excludeTitle = '') {
    const excludeNorm = normalizeTitle(excludeTitle);
    const seen = new Set();
    const out = [];
    const pushOne = (val) => {
      if (Array.isArray(val)) {
        val.forEach(pushOne);
        return;
      }
      if (typeof val !== 'string') return;
      const clean = val.normalize('NFC').trim();
      const norm = normalizeTitle(clean);
      if (!clean || !norm || (excludeNorm && norm === excludeNorm) || seen.has(norm)) return;
      seen.add(norm);
      out.push(clean);
    };
    (Array.isArray(sources) ? sources : [sources]).forEach(pushOne);
    return out;
  }

  function normalizeNovelInput(rawNovel, fallbackFileName = '') {
    const n = rawNovel && typeof rawNovel === 'object' ? rawNovel : {};
    const mediaType = n.mediaType === 'webtoon' ? 'webtoon' : 'novel';
    const cover = typeof n.cover === 'string' ? n.cover.trim() : '';
    const chapters = Array.isArray(n.chapters)
      ? n.chapters.map((ch, idx) =>
          normalizeChapterInput(
            mediaType === 'webtoon' && ch && typeof ch === 'object' && !ch.mediaType
              ? { ...ch, mediaType: 'webtoon' }
              : ch,
            n.chapters.length === 1 ? fallbackFileName : '',
            idx
          )
        )
      : [];
    const glossary = Array.isArray(n.glossary)
      ? n.glossary
      : Array.isArray(n.new_terms)
        ? n.new_terms
        : Array.isArray(n.terms)
          ? n.terms
          : [];
    const title = String(n.title || n.novelTitle || '').normalize('NFC').trim();
    const aliases = collectAliases([n.aliases, n.shortTitle, n.koTitle], title);
    return {
      ...n,
      title,
      mediaType,
      ...(cover ? { cover } : {}),
      style: typeof n.style === 'string' ? n.style : '',
      ...(aliases.length ? { aliases } : {}),
      chapters,
      glossary
    };
  }

  function extractIncomingNovels(payload, options = {}) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('JSON 內容無效');
    }

    const fileName = options.fileName || '';
    const defaultMediaType =
      payload.format === 'kkp-webtoon-chapter-v1' || payload.mediaType === 'webtoon' || options.mediaType === 'webtoon'
        ? 'webtoon'
        : 'novel';
    const optCover = typeof options.cover === 'string' ? options.cover.trim() : '';
    const payloadCover = typeof payload.cover === 'string' ? payload.cover.trim() : '';
    const preferCover = Boolean(options.preferCover && optCover);
    const defaultCover = preferCover ? optCover : (payloadCover || optCover);

    const buildTargetNovel = (extraTitle, extra = {}) => {
      const title = String(extraTitle || options.activeNovelTitle || '已匯入小說').normalize('NFC').trim();
      const mediaType = extra.mediaType === 'webtoon' ? 'webtoon' : defaultMediaType;
      const cover = preferCover ? optCover : ((typeof extra.cover === 'string' && extra.cover.trim()) || defaultCover);
      const aliases = collectAliases(
        [options.activeNovelAliases, extra.aliases, payload.aliases, payload.shortTitle, payload.koTitle],
        title
      );
      return {
        id: extra.id || options.activeNovelId || undefined,
        title,
        mediaType,
        ...(cover ? { cover } : {}),
        ...(preferCover || extra.preferCover ? { preferCover: true } : {}),
        style: typeof extra.style === 'string' ? extra.style : '',
        summary: typeof extra.summary === 'string' ? extra.summary : '',
        ...(aliases.length ? { aliases } : {}),
        ...(options.preferTitle || extra.preferTitle ? { preferTitle: true } : {}),
        chapters: extra.chapters || [],
        glossary: extra.glossary || []
      };
    };

    if (payload.format === 'kkp-webtoon-chapter-v1') {
      const ch = normalizeChapterInput({ ...payload, mediaType: 'webtoon' }, fileName, 0);
      return [
        buildTargetNovel(payload.novelTitle || options.activeNovelTitle || '未命名條漫', {
          id: payload.novelId || options.activeNovelId || undefined,
          mediaType: 'webtoon',
          cover: preferCover ? optCover : payloadCover,
          aliases: [payload.koTitle, ...(Array.isArray(payload.aliases) ? payload.aliases : [])],
          chapters: [ch],
          glossary: []
        })
      ];
    }

    if (payload.library && Array.isArray(payload.library.novels)) {
      return payload.library.novels.map((n) => normalizeNovelInput(n));
    }
    if (Array.isArray(payload.novels)) {
      return payload.novels.map((n) => normalizeNovelInput(n));
    }
    if (payload.title && (Array.isArray(payload.chapters) || Array.isArray(payload.glossary))) {
      return [normalizeNovelInput(payload, fileName)];
    }

    // Chapter list wrapper without novel title
    if (Array.isArray(payload.chapters)) {
      return [
        normalizeNovelInput(
          buildTargetNovel(payload.novelTitle || payload.title, {
            style: payload.style || '',
            summary: payload.summary || '',
            chapters: payload.chapters,
            glossary: payload.glossary || payload.new_terms || payload.terms || []
          }),
          fileName
        )
      ];
    }

    // Single translated chapter JSON (blocks / paragraphs / translated_paragraphs / content)
    const hasSingleChapterBody =
      Array.isArray(payload.blocks) ||
      Array.isArray(payload.paragraphs) ||
      Array.isArray(payload.translated_paragraphs) ||
      Array.isArray(payload.content) ||
      (typeof payload.content === 'string' && payload.content.trim().length > 0);
    if (hasSingleChapterBody) {
      const ch = normalizeChapterInput(
        defaultMediaType === 'webtoon' && !payload.mediaType ? { ...payload, mediaType: 'webtoon' } : payload,
        fileName,
        0
      );
      const terms = Array.isArray(payload.new_terms)
        ? payload.new_terms
        : Array.isArray(payload.glossary)
          ? payload.glossary
          : Array.isArray(payload.terms)
            ? payload.terms
            : [];
      return [
        buildTargetNovel(payload.novelTitle, {
          id: payload.novelId || options.activeNovelId || undefined,
          mediaType: defaultMediaType,
          cover: defaultCover,
          chapters: [ch],
          glossary: terms
        })
      ];
    }

    // Glossary-only or novel metadata-only object
    const hasGlossaryOrMeta =
      Array.isArray(payload.glossary) ||
      Array.isArray(payload.new_terms) ||
      Array.isArray(payload.terms) ||
      typeof payload.style === 'string' ||
      typeof payload.summary === 'string';
    if (hasGlossaryOrMeta) {
      const terms = Array.isArray(payload.glossary)
        ? payload.glossary
        : Array.isArray(payload.new_terms)
          ? payload.new_terms
          : Array.isArray(payload.terms)
            ? payload.terms
            : [];
      return [
        buildTargetNovel(payload.title || payload.novelTitle, {
          style: typeof payload.style === 'string' ? payload.style : '',
          summary: typeof payload.summary === 'string' ? payload.summary : '',
          chapters: [],
          glossary: terms
        })
      ];
    }

    // Top-level array: novels, chapters, glossary terms, or raw paragraph blocks
    if (Array.isArray(payload) && payload.length > 0) {
      const first = payload[0];
      if (first && typeof first === 'object') {
        if (Array.isArray(first.chapters) || Array.isArray(first.glossary)) {
          return payload.filter((item) => item && typeof item === 'object').map((n) => normalizeNovelInput(n));
        }
        if (
          Array.isArray(first.paragraphs) ||
          Array.isArray(first.blocks) ||
          Array.isArray(first.translated_paragraphs) ||
          first.content !== undefined
        ) {
          return [
            buildTargetNovel('', {
              chapters: payload.map((ch, idx) => normalizeChapterInput(ch, '', idx))
            })
          ];
        }
        if (first.ko !== undefined && first.zh !== undefined && first.type === undefined) {
          return [buildTargetNovel('', { glossary: payload })];
        }
        if (first.type !== undefined || first.zh !== undefined) {
          return [
            buildTargetNovel('', {
              chapters: [normalizeChapterInput({ blocks: payload }, fileName, 0)]
            })
          ];
        }
      }
    }

    throw new Error('找不到可用的小說、章節或詞彙資料結構');
  }

  /**
   * Pure incremental merge computation (testable without IndexedDB).
   * @param {{ novels: Array, chapters: Array, glossary: Array }} existing
   * @param {Array} incomingNovels
   */
  function computeLibraryMerge(existing, incomingNovels) {
    const now = Date.now();
    const existingNovels = Array.isArray(existing.novels) ? existing.novels : [];
    const existingChapters = Array.isArray(existing.chapters) ? existing.chapters : [];
    const existingGlossary = Array.isArray(existing.glossary) ? existing.glossary : [];

    const novelById = new Map();
    const novelByMediaAndNormTitle = new Map();
    for (const n of existingNovels) {
      const mType = n.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      novelById.set(n.id, n);
      const nt = normalizeTitle(n.title);
      const mk = nt ? `${mType}::${nt}` : '';
      if (mk && !novelByMediaAndNormTitle.has(mk)) {
        novelByMediaAndNormTitle.set(mk, n);
      }
    }

    const initialExistingChapterKeys = new Set();
    const chapterByKey = new Map();
    const chaptersByNovel = new Map();
    for (const ch of existingChapters) {
      if (ch && ch.key) initialExistingChapterKeys.add(ch.key);
      chapterByKey.set(ch.key, ch);
      if (!chaptersByNovel.has(ch.novelId)) chaptersByNovel.set(ch.novelId, []);
      chaptersByNovel.get(ch.novelId).push(ch);
    }

    const glossaryByKey = new Map();
    for (const g of existingGlossary) {
      glossaryByKey.set(g.key, g);
    }

    const novelsToPutById = new Map();
    const chaptersToPutByKey = new Map();
    const glossaryToPutByKey = new Map();
    const deferredSigKeys = new Set();
    const addedChapterKeysByNovel = new Map();
    const updatedChapterKeysByNovel = new Map();
    const entryNovelIds = new Array(incomingNovels.length).fill(null);

    const recordChapterTouch = (novelId, chKey, novelStat) => {
      if (!addedChapterKeysByNovel.has(novelId)) addedChapterKeysByNovel.set(novelId, new Set());
      if (!updatedChapterKeysByNovel.has(novelId)) updatedChapterKeysByNovel.set(novelId, new Set());
      const addedSet = addedChapterKeysByNovel.get(novelId);
      const updatedSet = updatedChapterKeysByNovel.get(novelId);
      if (initialExistingChapterKeys.has(chKey)) {
        if (!updatedSet.has(chKey)) {
          updatedSet.add(chKey);
          stats.updatedChapters++;
          novelStat.updatedChapters++;
        }
      } else {
        if (!addedSet.has(chKey)) {
          addedSet.add(chKey);
          stats.addedChapters++;
          novelStat.addedChapters++;
        }
      }
    };

    const stats = {
      addedNovels: 0,
      matchedNovels: 0,
      addedChapters: 0,
      updatedChapters: 0,
      skippedChapters: 0,
      addedTerms: 0,
      updatedTerms: 0,
      skippedTerms: 0,
      primaryNovelId: existingNovels[0]?.id || null,
      touchedNovelIds: [],
      byNovel: {}
    };

    const ensureNovelStat = (novelId, title) => {
      if (!stats.byNovel[novelId]) {
        stats.byNovel[novelId] = {
          title: title || '',
          addedChapters: 0,
          updatedChapters: 0,
          addedTerms: 0,
          updatedTerms: 0
        };
      } else if (title && !stats.byNovel[novelId].title) {
        stats.byNovel[novelId].title = title;
      }
      if (!stats.touchedNovelIds.includes(novelId)) {
        stats.touchedNovelIds.push(novelId);
      }
      return stats.byNovel[novelId];
    };

    incomingNovels.forEach((rawNovel, nIdx) => {
      if (!rawNovel || typeof rawNovel !== 'object') return;
      const incomingId = rawNovel.id ? String(rawNovel.id).trim() : '';
      const incomingMediaType = rawNovel.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const incomingCover = typeof rawNovel.cover === 'string' ? rawNovel.cover.trim() : '';
      const rawTitle = String(rawNovel.title || '').trim() || `未命名${incomingMediaType === 'webtoon' ? '條漫' : '小說'} ${nIdx + 1}`;
      const normTitle = normalizeTitle(rawTitle);
      const mediaTitleKey = normTitle ? `${incomingMediaType}::${normTitle}` : '';

      // Match novel by id first (if same mediaType, or webtoon_* ID upgrade); otherwise fall back to (mediaType + normalized title).
      const idMatch = incomingId ? novelById.get(incomingId) : null;
      const isWebtoonIdUpgrade =
        incomingMediaType === 'webtoon' && incomingId.startsWith('webtoon_') && Boolean(idMatch);
      const validIdMatch =
        idMatch && ((idMatch.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incomingMediaType || isWebtoonIdUpgrade)
          ? idMatch
          : null;
      let targetNovel = validIdMatch || (mediaTitleKey && novelByMediaAndNormTitle.get(mediaTitleKey)) || null;
      let targetNovelId;

      if (targetNovel) {
        stats.matchedNovels++;
        targetNovelId = targetNovel.id;
        const resolvedMediaType =
          targetNovel.mediaType === 'webtoon' || isWebtoonIdUpgrade ? 'webtoon' : incomingMediaType;
        const incomingTitleTrimmed = rawNovel.title ? String(rawNovel.title).trim() : '';
        const blockWebtoonTitleForNovel =
          resolvedMediaType === 'novel' && hasWebtoonTitleSuffix(incomingTitleTrimmed);
        const nextTitle =
          rawNovel.preferTitle === true && incomingTitleTrimmed && !blockWebtoonTitleForNovel
            ? incomingTitleTrimmed
            : targetNovel.title || rawTitle;
        const mergedAliases = collectAliases(
          [
            targetNovel.aliases,
            rawNovel.aliases,
            targetNovel.title,
            rawNovel.title
          ],
          nextTitle
        );
        const existingCover = typeof targetNovel.cover === 'string' ? targetNovel.cover.trim() : '';
        const resolvedCover = rawNovel.preferCover
          ? (incomingCover || existingCover)
          : (existingCover || incomingCover);
        const mergedNovel = {
          ...targetNovel,
          title: nextTitle,
          mediaType: resolvedMediaType,
          ...(resolvedCover ? { cover: resolvedCover } : {}),
          style: typeof rawNovel.style === 'string' && rawNovel.style ? rawNovel.style : targetNovel.style || '',
          summary: typeof rawNovel.summary === 'string' && rawNovel.summary ? rawNovel.summary : targetNovel.summary || '',
          ...(mergedAliases.length ? { aliases: mergedAliases } : {}),
          updatedAt: now
        };
        novelsToPutById.set(targetNovelId, mergedNovel);
        novelById.set(targetNovelId, mergedNovel);
        const nextNormTitle = normalizeTitle(mergedNovel.title);
        if (nextNormTitle) novelByMediaAndNormTitle.set(`${resolvedMediaType}::${nextNormTitle}`, mergedNovel);
      } else {
        stats.addedNovels++;
        targetNovelId = incomingId && !novelById.has(incomingId) ? incomingId : uid(incomingMediaType === 'webtoon' ? 'webtoon' : 'novel');
        const initialAliases = collectAliases([rawNovel.aliases], rawTitle);
        const newNovel = {
          id: targetNovelId,
          title: rawTitle,
          mediaType: incomingMediaType,
          ...(incomingCover ? { cover: incomingCover } : {}),
          style: typeof rawNovel.style === 'string' ? rawNovel.style : '',
          summary: typeof rawNovel.summary === 'string' ? rawNovel.summary : '',
          ...(initialAliases.length ? { aliases: initialAliases } : {}),
          createdAt: rawNovel.createdAt || now,
          updatedAt: now
        };
        novelsToPutById.set(targetNovelId, newNovel);
        novelById.set(targetNovelId, newNovel);
        if (mediaTitleKey) novelByMediaAndNormTitle.set(mediaTitleKey, newNovel);
      }

      entryNovelIds[nIdx] = targetNovelId;
      const novelStat = ensureNovelStat(targetNovelId, novelById.get(targetNovelId)?.title || rawTitle);

      if (!stats.primaryNovelId || nIdx === 0) {
        stats.primaryNovelId = targetNovelId;
      }

      // Build lookup indices for this novel's chapters
      const novelChapters = chaptersByNovel.get(targetNovelId) || [];
      const byMergeKey = new Map();
      const byRawId = new Map();
      for (const ch of novelChapters) {
        const mk = ch.mergeKey || buildChapterMergeKey(ch);
        byMergeKey.set(mk, ch);
        if (ch.id) byRawId.set(ch.id, ch);
      }

      const incomingChapters = Array.isArray(rawNovel.chapters) ? rawNovel.chapters : [];
      incomingChapters.forEach((rawCh, cIdx) => {
        if (!rawCh || typeof rawCh !== 'object') return;
        const chTitle = String(rawCh.title || '').trim() || `第 ${cIdx + 1} 話`;
        const chId = rawCh.id ? String(rawCh.id).trim() : uid('ch');
        const chMediaType = rawCh.mediaType === 'webtoon' || incomingMediaType === 'webtoon' ? 'webtoon' : 'novel';
        const parsedLoc = extractVolumeAndChapter(chTitle, chId);
        const volumeNum =
          Number.isInteger(rawCh.volumeNum) && rawCh.volumeNum > 0
            ? rawCh.volumeNum
            : parsedLoc.volumeNum;
        const chapterNum = Number.isInteger(rawCh.chapterNum) ? rawCh.chapterNum : parsedLoc.chapterNum;
        const mergeKey = buildChapterMergeKey({ title: chTitle, id: chId, volumeNum, chapterNum });
        const incomingBlocks = Array.isArray(rawCh.paragraphs)
          ? rawCh.paragraphs.map(normalizeParagraphBlock)
          : [];
        const isChunked =
          Number.isInteger(rawCh.partIndex) &&
          rawCh.partIndex >= 0 &&
          Number.isInteger(rawCh.partCount) &&
          rawCh.partCount > 1;

        let existingCh = byMergeKey.get(mergeKey) || null;
        if (!existingCh && volumeNum === 1 && chapterNum !== null) {
          const legacyVol1 = byMergeKey.get(`num:${chapterNum}`);
          if (
            legacyVol1 &&
            !Number.isInteger(legacyVol1.volumeNum) &&
            extractVolumeAndChapter(legacyVol1.title, legacyVol1.id).volumeNum === null
          ) {
            existingCh = legacyVol1;
            byMergeKey.delete(`num:${chapterNum}`);
          }
        }
        if (!existingCh && rawCh.id) {
          existingCh = byRawId.get(chId) || null;
        }

        if (isChunked) {
          if (rawCh.partIndex >= rawCh.partCount) {
            stats.skippedChapters++;
            return;
          }
          const partKey = String(rawCh.partIndex);
          const partCount = rawCh.partCount;
          const incomingChunkGen = String(rawCh.chunkGen || rawCh.generation || '').trim();
          const partMtime = rawCh.modifiedTime ? (Date.parse(rawCh.modifiedTime) || 0) : 0;
          const incomingPartSig = rawCh._partSig || hashString64(JSON.stringify(incomingBlocks));

          const existingWasChunked = Boolean(
            existingCh && Number.isInteger(existingCh.partCount) && existingCh.partCount > 1
          );
          const sameGen =
            existingWasChunked &&
            existingCh.partCount === partCount &&
            (!incomingChunkGen || !existingCh.chunkGen || existingCh.chunkGen === incomingChunkGen);

          let prevParts = {};
          let prevPartSigs = {};
          if (existingWasChunked && !sameGen) {
            if (partMtime > 0 && (existingCh.maxPartMtime || 0) > 0 && partMtime < existingCh.maxPartMtime - 60000) {
              stats.skippedChapters++;
              return;
            }
            // Generation changed: discard all old parts and start fresh
            prevParts = {};
            prevPartSigs = {};
          } else if (sameGen) {
            if (existingCh.partSigs && typeof existingCh.partSigs === 'object') {
              prevPartSigs = { ...existingCh.partSigs };
            } else {
              const legacyParts = reconstructChapterParts(existingCh);
              for (const [pk, pv] of Object.entries(legacyParts)) {
                prevPartSigs[pk] = hashString64(JSON.stringify(pv));
              }
            }
            if (prevPartSigs[partKey] === incomingPartSig) {
              stats.skippedChapters++;
              return;
            }
            prevParts = reconstructChapterParts(existingCh);
          }

          const nextParts = {};
          const nextPartSigs = {};
          for (const [pk, pv] of Object.entries(prevParts)) {
            const pNum = Number(pk);
            if (Number.isInteger(pNum) && pNum >= 0 && pNum < partCount && Array.isArray(pv)) {
              nextParts[pk] = pv;
              nextPartSigs[pk] = prevPartSigs[pk] || hashString64(JSON.stringify(pv));
            }
          }

          nextParts[partKey] = incomingBlocks;
          nextPartSigs[partKey] = incomingPartSig;

          const receivedParts = Object.keys(nextParts)
            .map((k) => Number(k))
            .filter((n) => Number.isInteger(n))
            .sort((a, b) => a - b);
          const partLengths = {};
          const mergedParagraphs = [];
          for (const pNum of receivedParts) {
            const pk = String(pNum);
            const chunk = nextParts[pk];
            if (Array.isArray(chunk)) {
              partLengths[pk] = chunk.length;
              mergedParagraphs.push(...chunk);
            }
          }

          const resolvedTitle = existingCh ? resolveChapterTitle(chTitle, existingCh.title) : chTitle;
          const resolvedSummary = String(rawCh.summary || '').trim() || String(existingCh?.summary || '').trim();
          const resolvedSourceUrl = String(rawCh.sourceUrl || '').trim() || String(existingCh?.sourceUrl || '').trim();
          const resolvedNotes = normalizeNotesList(rawCh.notes).length
            ? normalizeNotesList(rawCh.notes)
            : normalizeNotesList(existingCh?.notes);
          const nextChunkGen = incomingChunkGen || (sameGen ? existingCh?.chunkGen || '' : '');
          const nextMaxPartMtime = Math.max(sameGen ? (existingCh?.maxPartMtime || 0) : 0, partMtime);

          const key = existingCh?.key || `${targetNovelId}::${mergeKey}`;
          const savedCh = {
            ...(existingCh || {}),
            key,
            id: existingCh?.id || chId,
            novelId: targetNovelId,
            mediaType: chMediaType,
            mergeKey,
            ...(volumeNum !== null ? { volumeNum } : (existingCh?.volumeNum ? { volumeNum: existingCh.volumeNum } : {})),
            chapterNum: chapterNum !== null ? chapterNum : (existingCh?.chapterNum ?? null),
            sortOrder: typeof existingCh?.sortOrder === 'number' ? existingCh.sortOrder : cIdx,
            title: resolvedTitle,
            sourceUrl: resolvedSourceUrl,
            summary: resolvedSummary,
            ...(resolvedNotes.length ? { notes: resolvedNotes } : {}),
            partCount,
            receivedParts,
            partLengths,
            partSigs: nextPartSigs,
            paragraphs: mergedParagraphs,
            contentSig: '',
            createdAt: existingCh?.createdAt || rawCh.createdAt || now,
            updatedAt: now
          };
          if (nextChunkGen) savedCh.chunkGen = nextChunkGen;
          else delete savedCh.chunkGen;
          if (nextMaxPartMtime > 0) savedCh.maxPartMtime = nextMaxPartMtime;
          else delete savedCh.maxPartMtime;
          delete savedCh.parts;

          chaptersToPutByKey.set(savedCh.key, savedCh);
          deferredSigKeys.add(savedCh.key);
          chapterByKey.set(savedCh.key, savedCh);
          byMergeKey.set(mergeKey, savedCh);
          if (savedCh.id) byRawId.set(savedCh.id, savedCh);
          if (existingCh) {
            const listIdx = novelChapters.indexOf(existingCh);
            if (listIdx >= 0) novelChapters[listIdx] = savedCh;
          } else {
            novelChapters.push(savedCh);
            chaptersByNovel.set(targetNovelId, novelChapters);
          }
          recordChapterTouch(targetNovelId, savedCh.key, novelStat);
          return;
        }

        const paragraphs = incomingBlocks;
        if (existingCh) {
          const resolvedTitle = resolveChapterTitle(chTitle, existingCh.title);
          const resolvedSummary = String(rawCh.summary || '').trim() || String(existingCh.summary || '').trim();
          const resolvedSourceUrl = String(rawCh.sourceUrl || '').trim() || String(existingCh.sourceUrl || '').trim();
          const incomingNotes = normalizeNotesList(rawCh.notes);
          const resolvedNotes = incomingNotes.length ? incomingNotes : normalizeNotesList(existingCh.notes);
          const candidate = {
            title: resolvedTitle,
            summary: resolvedSummary,
            sourceUrl: resolvedSourceUrl,
            notes: resolvedNotes,
            paragraphs
          };
          const incomingSig = chapterContentSignature(candidate);
          const existingSig = existingCh.contentSig
            ? compactContentSig(existingCh.contentSig)
            : chapterContentSignature(existingCh);
          const existingHadChunks =
            Number.isInteger(existingCh.partCount) ||
            Array.isArray(existingCh.receivedParts) ||
            Boolean(existingCh.parts);
          const needsVolumeUpgrade = volumeNum !== null && existingCh.volumeNum !== volumeNum;
          if (existingSig !== incomingSig || existingHadChunks || needsVolumeUpgrade) {
            const updated = {
              ...existingCh,
              id: existingCh.id || chId,
              novelId: targetNovelId,
              mediaType: chMediaType === 'webtoon' ? 'webtoon' : (existingCh.mediaType || 'novel'),
              mergeKey,
              ...(volumeNum !== null ? { volumeNum } : (existingCh.volumeNum ? { volumeNum: existingCh.volumeNum } : {})),
              chapterNum: chapterNum !== null ? chapterNum : existingCh.chapterNum,
              sortOrder: typeof existingCh.sortOrder === 'number' ? existingCh.sortOrder : cIdx,
              title: resolvedTitle,
              sourceUrl: resolvedSourceUrl,
              summary: resolvedSummary,
              ...(resolvedNotes.length ? { notes: resolvedNotes } : {}),
              paragraphs,
              contentSig: incomingSig,
              updatedAt: now
            };
            delete updated.partCount;
            delete updated.receivedParts;
            delete updated.partLengths;
            delete updated.partSigs;
            delete updated.chunkGen;
            delete updated.maxPartMtime;
            delete updated.parts;
            chaptersToPutByKey.set(updated.key, updated);
            deferredSigKeys.delete(updated.key);
            chapterByKey.set(updated.key, updated);
            byMergeKey.set(mergeKey, updated);
            if (updated.id) byRawId.set(updated.id, updated);
            const listIdx = novelChapters.indexOf(existingCh);
            if (listIdx >= 0) novelChapters[listIdx] = updated;
            recordChapterTouch(targetNovelId, updated.key, novelStat);
          } else {
            stats.skippedChapters++;
          }
        } else {
          const chNotes = normalizeNotesList(rawCh.notes);
          const candidate = {
            title: chTitle,
            summary: String(rawCh.summary || '').trim(),
            sourceUrl: String(rawCh.sourceUrl || '').trim(),
            notes: chNotes,
            paragraphs
          };
          const incomingSig = chapterContentSignature(candidate);
          const key = `${targetNovelId}::${mergeKey}`;
          const newCh = {
            key,
            id: chId,
            novelId: targetNovelId,
            mediaType: chMediaType,
            mergeKey,
            ...(volumeNum !== null ? { volumeNum } : {}),
            chapterNum,
            sortOrder: cIdx,
            title: chTitle,
            sourceUrl: candidate.sourceUrl,
            summary: candidate.summary,
            ...(chNotes.length ? { notes: chNotes } : {}),
            paragraphs,
            contentSig: incomingSig,
            createdAt: rawCh.createdAt || now,
            updatedAt: now
          };
          chaptersToPutByKey.set(key, newCh);
          deferredSigKeys.delete(key);
          chapterByKey.set(key, newCh);
          byMergeKey.set(mergeKey, newCh);
          byRawId.set(chId, newCh);
          novelChapters.push(newCh);
          chaptersByNovel.set(targetNovelId, novelChapters);
          recordChapterTouch(targetNovelId, key, novelStat);
        }
      });

      // Merge glossary by (novelId + normalized Korean term)
      const incomingGlossary = Array.isArray(rawNovel.glossary) ? rawNovel.glossary : [];
      incomingGlossary.forEach((rawTerm) => {
        if (!rawTerm || typeof rawTerm !== 'object') return;
        const ko = String(rawTerm.ko || '').trim();
        const zh = String(rawTerm.zh || '').trim();
        const note = String(rawTerm.note || '').trim();
        if (!ko || !zh) return;

        const gKey = `${targetNovelId}::${ko.toLowerCase()}`;
        const existingTerm = glossaryByKey.get(gKey);
        if (existingTerm) {
          if (existingTerm.zh !== zh || (existingTerm.note || '') !== note) {
            const updatedTerm = {
              ...existingTerm,
              zh,
              note,
              updatedAt: now
            };
            glossaryToPutByKey.set(gKey, updatedTerm);
            glossaryByKey.set(gKey, updatedTerm);
            stats.updatedTerms++;
            novelStat.updatedTerms++;
          } else {
            stats.skippedTerms++;
          }
        } else {
          const newTerm = {
            key: gKey,
            id: rawTerm.id ? String(rawTerm.id) : uid('term'),
            novelId: targetNovelId,
            ko,
            zh,
            note,
            updatedAt: now
          };
          glossaryToPutByKey.set(gKey, newTerm);
          glossaryByKey.set(gKey, newTerm);
          stats.addedTerms++;
          novelStat.addedTerms++;
        }
      });
    });

    for (const k of deferredSigKeys) {
      const ch = chaptersToPutByKey.get(k);
      if (ch) {
        ch.contentSig = chapterContentSignature(ch);
      }
    }

    const novelsToPut = Array.from(novelsToPutById.values());
    const chaptersToPut = Array.from(chaptersToPutByKey.values());
    const glossaryToPut = Array.from(glossaryToPutByKey.values());

    return { novelsToPut, chaptersToPut, glossaryToPut, stats, entryNovelIds };
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('此瀏覽器不支援 IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORES.NOVELS)) {
          const store = db.createObjectStore(STORES.NOVELS, { keyPath: 'id' });
          store.createIndex('by_title', 'title', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.CHAPTERS)) {
          const store = db.createObjectStore(STORES.CHAPTERS, { keyPath: 'key' });
          store.createIndex('by_novel', 'novelId', { unique: false });
          store.createIndex('by_novel_order', ['novelId', 'chapterNum', 'sortOrder'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.CHAPTER_BODIES)) {
          const store = db.createObjectStore(STORES.CHAPTER_BODIES, { keyPath: 'key' });
          store.createIndex('by_novel', 'novelId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.GLOSSARY)) {
          const store = db.createObjectStore(STORES.GLOSSARY, { keyPath: 'key' });
          store.createIndex('by_novel', 'novelId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.PROGRESS)) {
          db.createObjectStore(STORES.PROGRESS, { keyPath: 'novelId' });
        }
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.SYNC_MANIFEST)) {
          const store = db.createObjectStore(STORES.SYNC_MANIFEST, { keyPath: 'fileId' });
          store.createIndex('by_novel', 'novelId', { unique: false });
          store.createIndex('by_folder', 'folder', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('開啟 IndexedDB 失敗'));
    });
    return dbPromise;
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }

  async function getAllFromStore(storeName) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    return reqToPromise(tx.objectStore(storeName).getAll());
  }

  async function listNovels() {
    const novels = await getAllFromStore(STORES.NOVELS);
    return novels.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  async function getNovel(id) {
    const db = await openDB();
    const tx = db.transaction(STORES.NOVELS, 'readonly');
    return reqToPromise(tx.objectStore(STORES.NOVELS).get(id));
  }

  async function saveNovel(novel) {
    const db = await openDB();
    const tx = db.transaction(STORES.NOVELS, 'readwrite');
    const record = {
      ...novel,
      updatedAt: Date.now()
    };
    tx.objectStore(STORES.NOVELS).put(record);
    await txDone(tx);
    return record;
  }

  async function deleteNovel(novelId) {
    const db = await openDB();
    const tx = db.transaction(
      [
        STORES.NOVELS,
        STORES.CHAPTERS,
        STORES.CHAPTER_BODIES,
        STORES.GLOSSARY,
        STORES.PROGRESS,
        STORES.SYNC_MANIFEST
      ],
      'readwrite'
    );
    tx.objectStore(STORES.NOVELS).delete(novelId);
    tx.objectStore(STORES.PROGRESS).delete(novelId);

    const deleteByNovel = (storeName) =>
      new Promise((resolve, reject) => {
        const index = tx.objectStore(storeName).index('by_novel');
        const req = index.openCursor(IDBKeyRange.only(novelId));
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => reject(req.error);
      });

    const deleteSyncByNovel = () =>
      new Promise((resolve, reject) => {
        const req = tx.objectStore(STORES.SYNC_MANIFEST).openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            const rec = cursor.value;
            if (
              rec &&
              (rec.novelId === novelId || (Array.isArray(rec.novelIds) && rec.novelIds.includes(novelId)))
            ) {
              cursor.delete();
            }
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => reject(req.error);
      });

    await Promise.all([
      deleteByNovel(STORES.CHAPTERS),
      deleteByNovel(STORES.CHAPTER_BODIES),
      deleteByNovel(STORES.GLOSSARY),
      deleteSyncByNovel()
    ]);
    await txDone(tx);
  }

  async function offloadNovelChapters(novelId) {
    if (!novelId) return;
    const db = await openDB();
    const tx = db.transaction(
      [STORES.NOVELS, STORES.CHAPTERS, STORES.CHAPTER_BODIES, STORES.SYNC_MANIFEST],
      'readwrite'
    );
    const novelStore = tx.objectStore(STORES.NOVELS);
    const existingNovel = await reqToPromise(novelStore.get(novelId));
    if (existingNovel) {
      novelStore.put({ ...existingNovel, offloaded: true, updatedAt: Date.now() });
    }

    const deleteByNovel = (storeName) =>
      new Promise((resolve, reject) => {
        const index = tx.objectStore(storeName).index('by_novel');
        const req = index.openCursor(IDBKeyRange.only(novelId));
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => reject(req.error);
      });

    const deleteSyncByNovel = () =>
      new Promise((resolve, reject) => {
        const req = tx.objectStore(STORES.SYNC_MANIFEST).openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            const rec = cursor.value;
            if (
              rec &&
              rec.payloadKind !== 'tracker-status' &&
              (rec.novelId === novelId || (Array.isArray(rec.novelIds) && rec.novelIds.includes(novelId)))
            ) {
              cursor.delete();
            }
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => reject(req.error);
      });

    await Promise.all([
      deleteByNovel(STORES.CHAPTERS),
      deleteByNovel(STORES.CHAPTER_BODIES),
      deleteSyncByNovel()
    ]);
    await txDone(tx);
  }

  async function migrateChapterBodiesIfNeeded() {
    const already = await getSetting('chapterBodiesMigratedV3', false);
    let migratedCount = 0;

    if (!already) {
      const db = await openDB();
      const legacyKeys = [];
      const scanTx = db.transaction(STORES.CHAPTERS, 'readonly');
      await new Promise((resolve, reject) => {
        const req = scanTx.objectStore(STORES.CHAPTERS).openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          const ch = cursor.value;
          if (ch && ch.key && (Array.isArray(ch.paragraphs) || (ch.parts && typeof ch.parts === 'object'))) {
            legacyKeys.push(ch.key);
          }
          cursor.continue();
        };
        req.onerror = () => reject(req.error);
      });
      await txDone(scanTx);

      for (const k of legacyKeys) {
        const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readwrite');
        const metaStore = tx.objectStore(STORES.CHAPTERS);
        const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
        await new Promise((resolve, reject) => {
          const req = metaStore.get(k);
          req.onsuccess = () => {
            const full = req.result;
            if (full) {
              const { meta, body } = splitChapterRecord(full);
              bodyStore.put(body);
              metaStore.put(meta);
              migratedCount++;
            }
            resolve();
          };
          req.onerror = () => reject(req.error);
        });
        await txDone(tx);
      }

      await setSetting('chapterBodiesMigratedV3', true);
    }

    const sigCompacted = await getSetting('contentSigCompactedV161', false);
    let compactedCount = 0;
    if (!sigCompacted) {
      const db = await openDB();
      const keysToCompact = [];
      const scanTx = db.transaction(STORES.CHAPTERS, 'readonly');
      await new Promise((resolve, reject) => {
        const req = scanTx.objectStore(STORES.CHAPTERS).openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          const ch = cursor.value;
          if (ch && ch.key && typeof ch.contentSig === 'string' && ch.contentSig.length > 64 && !ch.contentSig.startsWith('h64:')) {
            keysToCompact.push(ch.key);
          }
          cursor.continue();
        };
        req.onerror = () => reject(req.error);
      });
      await txDone(scanTx);

      const BATCH = 10;
      for (let i = 0; i < keysToCompact.length; i += BATCH) {
        const slice = keysToCompact.slice(i, i + BATCH);
        const tx = db.transaction(STORES.CHAPTERS, 'readwrite');
        const metaStore = tx.objectStore(STORES.CHAPTERS);
        await Promise.all(
          slice.map(
            (k) =>
              new Promise((resolve, reject) => {
                const req = metaStore.get(k);
                req.onsuccess = () => {
                  const meta = req.result;
                  if (meta && typeof meta.contentSig === 'string' && meta.contentSig.length > 64 && !meta.contentSig.startsWith('h64:')) {
                    metaStore.put({ ...meta, contentSig: compactContentSig(meta.contentSig) });
                    compactedCount++;
                  }
                  resolve();
                };
                req.onerror = () => reject(req.error);
              })
          )
        );
        await txDone(tx);
      }

      await setSetting('contentSigCompactedV161', true);
    }

    const partsDeduped = await getSetting('bodyPartsDeduplicatedV166', false);
    let dedupedPartsCount = 0;
    if (!partsDeduped) {
      const db = await openDB();
      const candidateKeys = [];
      const scanTx = db.transaction(STORES.CHAPTERS, 'readonly');
      await new Promise((resolve, reject) => {
        const req = scanTx.objectStore(STORES.CHAPTERS).openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          const ch = cursor.value;
          if (ch && ch.key && Number.isInteger(ch.partCount) && ch.partCount > 1 && !ch.partLengths) {
            candidateKeys.push(ch.key);
          }
          cursor.continue();
        };
        req.onerror = () => reject(req.error);
      });
      await txDone(scanTx);

      for (const k of candidateKeys) {
        const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readwrite');
        const txPromise = txDone(tx);
        const metaStore = tx.objectStore(STORES.CHAPTERS);
        const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
        const [meta, body] = await Promise.all([
          reqToPromise(metaStore.get(k)),
          reqToPromise(bodyStore.get(k))
        ]);
        if (meta && body && body.parts && typeof body.parts === 'object') {
          const partLengths = {};
          const partSigs = {};
          const receivedParts = [];
          const partCount = Number.isInteger(meta.partCount) ? meta.partCount : 0;
          for (const [pk, pv] of Object.entries(body.parts)) {
            const pNum = Number(pk);
            if (Number.isInteger(pNum) && pNum >= 0 && pNum < partCount && Array.isArray(pv)) {
              partLengths[pk] = pv.length;
              partSigs[pk] = hashString64(JSON.stringify(pv));
              receivedParts.push(pNum);
            }
          }
          receivedParts.sort((a, b) => a - b);
          const nextMeta = {
            ...meta,
            ...(receivedParts.length ? { receivedParts, partLengths, partSigs } : {})
          };
          const nextBody = {
            key: body.key,
            novelId: body.novelId,
            paragraphs: Array.isArray(body.paragraphs) ? body.paragraphs : []
          };
          metaStore.put(nextMeta);
          bodyStore.put(nextBody);
          dedupedPartsCount++;
        }
        await txPromise;
      }

      await setSetting('bodyPartsDeduplicatedV166', true);
    }

    return {
      migratedCount,
      compactedCount,
      dedupedPartsCount,
      skipped: Boolean(already && sigCompacted && partsDeduped)
    };
  }

  async function listChaptersMeta(novelId) {
    const db = await openDB();
    const tx = db.transaction(STORES.CHAPTERS, 'readonly');
    const index = tx.objectStore(STORES.CHAPTERS).index('by_novel');
    const rows = await reqToPromise(index.getAll(IDBKeyRange.only(novelId)));
    const items = (rows || []).map((ch) => {
      const legacyCount = Array.isArray(ch.paragraphs)
        ? ch.paragraphs.filter((p) => p && p.type !== 'blank').length
        : 0;
      return {
        key: ch.key,
        id: ch.id,
        novelId: ch.novelId,
        mediaType: ch.mediaType === 'webtoon' ? 'webtoon' : 'novel',
        mergeKey: ch.mergeKey,
        volumeNum: Number.isInteger(ch.volumeNum) && ch.volumeNum > 0 ? ch.volumeNum : null,
        chapterNum: ch.chapterNum,
        sortOrder: ch.sortOrder,
        title: ch.title,
        summary: ch.summary || '',
        sourceUrl: ch.sourceUrl || '',
        partCount: Number.isInteger(ch.partCount) ? ch.partCount : null,
        receivedPartsCount: Array.isArray(ch.receivedParts) ? ch.receivedParts.length : null,
        paraCount: typeof ch.paraCount === 'number' ? ch.paraCount : legacyCount,
        createdAt: ch.createdAt,
        updatedAt: ch.updatedAt
      };
    });
    return items.sort(compareChapters);
  }

  async function listChaptersByNovelFull(novelId) {
    const db = await openDB();
    const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readonly');
    const [metas, bodies] = await Promise.all([
      reqToPromise(tx.objectStore(STORES.CHAPTERS).index('by_novel').getAll(IDBKeyRange.only(novelId))),
      reqToPromise(tx.objectStore(STORES.CHAPTER_BODIES).index('by_novel').getAll(IDBKeyRange.only(novelId)))
    ]);
    const bodyMap = new Map();
    for (const b of bodies || []) {
      if (b && b.key) bodyMap.set(b.key, b);
    }
    return (metas || [])
      .map((m) => joinChapterMetaAndBody(m, bodyMap.get(m.key)))
      .sort(compareChapters);
  }

  async function getChapter(key) {
    if (!key) return null;
    const db = await openDB();
    const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readonly');
    const [meta, body] = await Promise.all([
      reqToPromise(tx.objectStore(STORES.CHAPTERS).get(key)),
      reqToPromise(tx.objectStore(STORES.CHAPTER_BODIES).get(key))
    ]);
    return joinChapterMetaAndBody(meta, body);
  }

  async function saveChapter(novelId, chapterInput) {
    const now = Date.now();
    const existingMeta = await listChaptersMeta(novelId);
    const chId = chapterInput.id || uid('ch');
    const title = String(chapterInput.title || '').trim() || `第 ${existingMeta.length + 1} 話`;
    const parsedLoc = extractVolumeAndChapter(title, chId);
    const volumeNum =
      Number.isInteger(chapterInput.volumeNum) && chapterInput.volumeNum > 0
        ? chapterInput.volumeNum
        : parsedLoc.volumeNum;
    const chapterNum = Number.isInteger(chapterInput.chapterNum) ? chapterInput.chapterNum : parsedLoc.chapterNum;
    const mergeKey = buildChapterMergeKey({ title, id: chId, volumeNum, chapterNum });
    const key = chapterInput.key || `${novelId}::${mergeKey}`;
    const paragraphs = Array.isArray(chapterInput.paragraphs)
      ? chapterInput.paragraphs.map(normalizeParagraphBlock)
      : [];
    const notes = normalizeNotesList(chapterInput.notes);

    const record = {
      key,
      id: chId,
      novelId,
      mediaType: chapterInput.mediaType === 'webtoon' ? 'webtoon' : 'novel',
      mergeKey,
      ...(volumeNum !== null ? { volumeNum } : {}),
      chapterNum,
      sortOrder: typeof chapterInput.sortOrder === 'number' ? chapterInput.sortOrder : existingMeta.length,
      title,
      sourceUrl: chapterInput.sourceUrl || '',
      summary: chapterInput.summary || '',
      ...(notes.length ? { notes } : {}),
      paragraphs,
      contentSig: chapterContentSignature({
        title,
        summary: chapterInput.summary || '',
        sourceUrl: chapterInput.sourceUrl || '',
        notes,
        paragraphs
      }),
      createdAt: chapterInput.createdAt || now,
      updatedAt: now
    };

    const { meta, body } = splitChapterRecord(record);
    const db = await openDB();
    const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readwrite');
    tx.objectStore(STORES.CHAPTERS).put(meta);
    tx.objectStore(STORES.CHAPTER_BODIES).put(body);
    await txDone(tx);
    return record;
  }

  async function deleteChapter(key) {
    const db = await openDB();
    const tx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readwrite');
    tx.objectStore(STORES.CHAPTERS).delete(key);
    tx.objectStore(STORES.CHAPTER_BODIES).delete(key);
    await txDone(tx);
  }

  async function listGlossary(novelId) {
    const db = await openDB();
    const tx = db.transaction(STORES.GLOSSARY, 'readonly');
    const index = tx.objectStore(STORES.GLOSSARY).index('by_novel');
    const rows = await reqToPromise(index.getAll(IDBKeyRange.only(novelId)));
    return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async function upsertTerm(novelId, term) {
    const ko = String(term.ko || '').trim();
    const zh = String(term.zh || '').trim();
    const note = String(term.note || '').trim();
    if (!ko || !zh) return null;
    const key = `${novelId}::${ko.toLowerCase()}`;
    const record = {
      key,
      id: term.id || uid('term'),
      novelId,
      ko,
      zh,
      note,
      updatedAt: Date.now()
    };
    const db = await openDB();
    const tx = db.transaction(STORES.GLOSSARY, 'readwrite');
    tx.objectStore(STORES.GLOSSARY).put(record);
    await txDone(tx);
    return record;
  }

  async function deleteTerm(key) {
    const db = await openDB();
    const tx = db.transaction(STORES.GLOSSARY, 'readwrite');
    tx.objectStore(STORES.GLOSSARY).delete(key);
    await txDone(tx);
  }

  function defaultProgressRecord(novelId) {
    return {
      novelId,
      lastChapterKey: null,
      lastChapterTitle: '',
      scrollMap: {},
      bookmarks: [],
      updatedAt: 0
    };
  }

  async function getProgress(novelId) {
    if (!novelId) return null;
    const db = await openDB();
    const tx = db.transaction(STORES.PROGRESS, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORES.PROGRESS).get(novelId));
    return row || defaultProgressRecord(novelId);
  }

  async function updateProgressAtomic(novelId, mutator) {
    if (!novelId || typeof mutator !== 'function') return null;
    const db = await openDB();
    const tx = db.transaction(STORES.PROGRESS, 'readwrite');
    const store = tx.objectStore(STORES.PROGRESS);
    const result = await new Promise((resolve, reject) => {
      const req = store.get(novelId);
      req.onsuccess = () => {
        const current = req.result ? { ...req.result } : defaultProgressRecord(novelId);
        let ret;
        try {
          ret = mutator(current);
        } catch (err) {
          reject(err);
          tx.abort();
          return;
        }
        store.put({
          ...current,
          novelId,
          updatedAt: Date.now()
        });
        resolve(ret);
      };
      req.onerror = () => reject(req.error);
    });
    await txDone(tx);
    return result;
  }

  async function saveChapterScroll(novelId, chapterKey, chapterTitle, scrollPercent, pageInfo = null) {
    if (!novelId || !chapterKey) return;
    const clamped = Math.max(0, Math.min(1, Number(scrollPercent) || 0));
    await updateProgressAtomic(novelId, (progress) => {
      progress.lastChapterKey = chapterKey;
      progress.lastChapterTitle = chapterTitle || progress.lastChapterTitle || '';
      progress.scrollMap = progress.scrollMap && typeof progress.scrollMap === 'object' ? { ...progress.scrollMap } : {};
      progress.scrollMap[chapterKey] = {
        percent: Number(clamped.toFixed(4)),
        pageIndex: pageInfo && typeof pageInfo.pageIndex === 'number' ? pageInfo.pageIndex : null,
        totalPages: pageInfo && typeof pageInfo.totalPages === 'number' ? pageInfo.totalPages : null,
        updatedAt: Date.now()
      };
    });
  }

  async function addBookmark(novelId, bookmark) {
    if (!novelId || !bookmark || !bookmark.chapterKey) return null;
    const entry = {
      id: bookmark.id || uid('bm'),
      chapterKey: bookmark.chapterKey,
      chapterTitle: bookmark.chapterTitle || '',
      paragraphIdx: typeof bookmark.paragraphIdx === 'number' ? bookmark.paragraphIdx : 0,
      scrollPercent: typeof bookmark.scrollPercent === 'number' ? bookmark.scrollPercent : 0,
      snippet: String(bookmark.snippet || '').slice(0, 64),
      createdAt: Date.now()
    };
    await updateProgressAtomic(novelId, (progress) => {
      progress.bookmarks = Array.isArray(progress.bookmarks) ? [entry, ...progress.bookmarks] : [entry];
      return entry;
    });
    return entry;
  }

  async function removeBookmark(novelId, bookmarkId) {
    if (!novelId || !bookmarkId) return;
    await updateProgressAtomic(novelId, (progress) => {
      progress.bookmarks = (Array.isArray(progress.bookmarks) ? progress.bookmarks : []).filter(
        (b) => b.id !== bookmarkId
      );
    });
  }

  async function getSetting(key, defaultValue = undefined) {
    const db = await openDB();
    const tx = db.transaction(STORES.SETTINGS, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORES.SETTINGS).get(key));
    return row ? row.value : defaultValue;
  }

  async function setSetting(key, value) {
    const db = await openDB();
    const tx = db.transaction(STORES.SETTINGS, 'readwrite');
    tx.objectStore(STORES.SETTINGS).put({ key, value, updatedAt: Date.now() });
    await txDone(tx);
  }

  async function listRowsByNovelIds(storeName, novelIds) {
    const ids = Array.from(new Set(Array.from(novelIds || []).filter(Boolean)));
    if (!ids.length) return [];
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index('by_novel');
    const results = [];
    for (const nid of ids) {
      const rows = await reqToPromise(index.getAll(IDBKeyRange.only(nid)));
      if (Array.isArray(rows) && rows.length) {
        results.push(...rows);
      }
    }
    return results;
  }

  async function listFullChaptersByNovelIds(novelIds) {
    const ids = Array.from(new Set(Array.from(novelIds || []).filter(Boolean)));
    if (!ids.length) return [];
    const [metas, bodies] = await Promise.all([
      listRowsByNovelIds(STORES.CHAPTERS, ids),
      listRowsByNovelIds(STORES.CHAPTER_BODIES, ids)
    ]);
    const bodyMap = new Map();
    for (const b of bodies) {
      if (b && b.key) bodyMap.set(b.key, b);
    }
    return metas.map((m) => joinChapterMetaAndBody(m, bodyMap.get(m.key)));
  }

  async function mergeLibraryPayloadsBatch(entries) {
    const rawEntries = Array.isArray(entries) ? entries.filter(Boolean) : [];
    if (!rawEntries.length) {
      return {
        stats: {
          addedNovels: 0,
          matchedNovels: 0,
          addedChapters: 0,
          updatedChapters: 0,
          skippedChapters: 0,
          addedTerms: 0,
          updatedTerms: 0,
          skippedTerms: 0,
          primaryNovelId: null,
          touchedNovelIds: [],
          byNovel: {}
        },
        perEntry: []
      };
    }

    const allIncomingNovels = [];
    const entryRanges = [];
    for (const entry of rawEntries) {
      const options = entry.options || {};
      const extracted = Array.isArray(entry.incomingNovels)
        ? entry.incomingNovels
        : extractIncomingNovels(entry.payload, options);
      const optMtime = typeof options.modifiedTime === 'string' ? options.modifiedTime : '';
      if (optMtime) {
        for (const n of extracted) {
          if (!n || !Array.isArray(n.chapters)) continue;
          for (const ch of n.chapters) {
            if (ch && typeof ch === 'object' && !ch.modifiedTime) {
              ch.modifiedTime = optMtime;
            }
          }
        }
      }
      const start = allIncomingNovels.length;
      allIncomingNovels.push(...extracted);
      entryRanges.push({ start, end: allIncomingNovels.length });
    }

    if (!allIncomingNovels.length) {
      throw new Error('匯入檔案中沒有可用的小說資料');
    }

    const novels = await getAllFromStore(STORES.NOVELS);
    const novelById = new Map(novels.map((n) => [n.id, n]));
    const novelByMediaAndNormTitle = new Map();
    for (const n of novels) {
      const mType = n.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const nt = normalizeTitle(n.title);
      const mk = nt ? `${mType}::${nt}` : '';
      if (mk && !novelByMediaAndNormTitle.has(mk)) {
        novelByMediaAndNormTitle.set(mk, n);
      }
    }

    const matchExistingNovel = (rawNovel) => {
      if (!rawNovel || typeof rawNovel !== 'object') return null;
      const incomingId = rawNovel.id ? String(rawNovel.id).trim() : '';
      const incomingMediaType = rawNovel.mediaType === 'webtoon' ? 'webtoon' : 'novel';
      const idMatch = incomingId ? novelById.get(incomingId) : null;
      const isWebtoonIdUpgrade =
        incomingMediaType === 'webtoon' && incomingId.startsWith('webtoon_') && Boolean(idMatch);
      if (
        idMatch &&
        ((idMatch.mediaType === 'webtoon' ? 'webtoon' : 'novel') === incomingMediaType || isWebtoonIdUpgrade)
      ) {
        return idMatch;
      }
      const nt = normalizeTitle(rawNovel.title);
      const mk = nt ? `${incomingMediaType}::${nt}` : '';
      return mk ? novelByMediaAndNormTitle.get(mk) || null : null;
    };

    const glossaryNovelIds = new Set();
    const pointLookupMetaKeys = new Set();
    const fullMetaScanNovelIds = new Set();
    const incomingChaptersByMatchedNovel = new Map();

    allIncomingNovels.forEach((rawNovel) => {
      const matched = matchExistingNovel(rawNovel);
      if (!matched) return;
      const nid = matched.id;

      if (Array.isArray(rawNovel.glossary) && rawNovel.glossary.length > 0) {
        glossaryNovelIds.add(nid);
      }

      const incomingChapters = Array.isArray(rawNovel.chapters) ? rawNovel.chapters : [];
      if (!incomingChapters.length) return;

      if (!incomingChaptersByMatchedNovel.has(nid)) {
        incomingChaptersByMatchedNovel.set(nid, []);
      }
      let needsFullMetaScan = false;
      for (let cIdx = 0; cIdx < incomingChapters.length; cIdx++) {
        const rawCh = incomingChapters[cIdx];
        if (!rawCh || typeof rawCh !== 'object') continue;
        const chTitle = String(rawCh.title || '').trim() || `第 ${cIdx + 1} 話`;
        const hasExplicitId = Boolean(rawCh.id && String(rawCh.id).trim());
        const chId = hasExplicitId ? String(rawCh.id).trim() : '';
        const parsedLoc = extractVolumeAndChapter(chTitle, chId);
        const volumeNum =
          Number.isInteger(rawCh.volumeNum) && rawCh.volumeNum > 0
            ? rawCh.volumeNum
            : parsedLoc.volumeNum;
        const chapterNum = Number.isInteger(rawCh.chapterNum) ? rawCh.chapterNum : parsedLoc.chapterNum;
        const mergeKey = buildChapterMergeKey({ title: chTitle, id: chId, volumeNum, chapterNum });

        if (
          Number.isInteger(rawCh.partIndex) &&
          rawCh.partIndex >= 0 &&
          Number.isInteger(rawCh.partCount) &&
          rawCh.partCount > 1
        ) {
          const blocks = Array.isArray(rawCh.paragraphs)
            ? rawCh.paragraphs.map(normalizeParagraphBlock)
            : [];
          rawCh._partSig = hashString64(JSON.stringify(blocks));
        }

        incomingChaptersByMatchedNovel.get(nid).push({
          rawCh,
          mergeKey,
          volumeNum,
          chapterNum,
          chId
        });

        if (hasExplicitId) {
          needsFullMetaScan = true;
        } else {
          pointLookupMetaKeys.add(`${nid}::${mergeKey}`);
          if (volumeNum === 1 && chapterNum !== null) {
            pointLookupMetaKeys.add(`${nid}::num:${chapterNum}`);
          }
        }
      }

      if (needsFullMetaScan) {
        fullMetaScanNovelIds.add(nid);
      }
    });

    const db = await openDB();
    const glossaryPromise = glossaryNovelIds.size
      ? listRowsByNovelIds(STORES.GLOSSARY, glossaryNovelIds)
      : Promise.resolve([]);

    const metasPromise =
      pointLookupMetaKeys.size || fullMetaScanNovelIds.size
        ? (async () => {
            const tx = db.transaction(STORES.CHAPTERS, 'readonly');
            const txPromise = txDone(tx);
            const store = tx.objectStore(STORES.CHAPTERS);
            const idx = store.index('by_novel');
            const metaByKey = new Map();
            const tasks = [];
            for (const nid of fullMetaScanNovelIds) {
              tasks.push(
                reqToPromise(idx.getAll(IDBKeyRange.only(nid))).then((rows) => {
                  for (const m of rows || []) {
                    if (m && m.key) metaByKey.set(m.key, m);
                  }
                })
              );
            }
            for (const k of pointLookupMetaKeys) {
              tasks.push(
                reqToPromise(store.get(k)).then((m) => {
                  if (m && m.key) metaByKey.set(m.key, m);
                })
              );
            }
            await Promise.all(tasks);
            await txPromise;
            return Array.from(metaByKey.values());
          })()
        : Promise.resolve([]);

    const [chapterMetas, glossary] = await Promise.all([metasPromise, glossaryPromise]);

    // Strictly O(1) point lookups on CHAPTER_BODIES: never call getAll
    const metaByNovelMergeKey = new Map();
    const metaByNovelRawId = new Map();
    for (const m of chapterMetas) {
      const mk = m.mergeKey || buildChapterMergeKey(m);
      metaByNovelMergeKey.set(`${m.novelId}::${mk}`, m);
      if (m.id) metaByNovelRawId.set(`${m.novelId}::${m.id}`, m);
    }

    const incomingGroupedByMetaKey = new Map();
    for (const [nid, items] of incomingChaptersByMatchedNovel.entries()) {
      for (const item of items) {
        let meta = metaByNovelMergeKey.get(`${nid}::${item.mergeKey}`) || null;
        if (!meta && item.volumeNum === 1 && item.chapterNum !== null) {
          const legacyVol1 = metaByNovelMergeKey.get(`${nid}::num:${item.chapterNum}`) || null;
          if (
            legacyVol1 &&
            !Number.isInteger(legacyVol1.volumeNum) &&
            extractVolumeAndChapter(legacyVol1.title, legacyVol1.id).volumeNum === null
          ) {
            meta = legacyVol1;
          }
        }
        if (!meta && item.chId) {
          meta = metaByNovelRawId.get(`${nid}::${item.chId}`) || null;
        }
        if (!meta || !meta.key) continue;
        if (!incomingGroupedByMetaKey.has(meta.key)) {
          incomingGroupedByMetaKey.set(meta.key, { meta, items: [] });
        }
        incomingGroupedByMetaKey.get(meta.key).items.push(item.rawCh);
      }
    }

    const bodyKeysToFetch = new Set();
    for (const [chKey, group] of incomingGroupedByMetaKey.entries()) {
      const { meta, items } = group;
      const nonChunked = items.filter(
        (ch) => !(Number.isInteger(ch.partIndex) && ch.partIndex >= 0 && Number.isInteger(ch.partCount) && ch.partCount > 1)
      );
      if (nonChunked.length > 0) {
        if (!meta.contentSig) {
          bodyKeysToFetch.add(chKey);
        }
        continue;
      }

      const existingWasChunked = Number.isInteger(meta.partCount) && meta.partCount > 1;
      if (!existingWasChunked) continue;

      const metaPartSigs = meta.partSigs && typeof meta.partSigs === 'object' ? meta.partSigs : null;
      const hasReceivedParts = Array.isArray(meta.receivedParts) && meta.receivedParts.length > 0;
      let needsBody = false;

      for (const ch of items) {
        if (ch.partIndex >= ch.partCount) continue;
        const incomingChunkGen = String(ch.chunkGen || ch.generation || '').trim();
        const sameGen =
          meta.partCount === ch.partCount &&
          (!incomingChunkGen || !meta.chunkGen || meta.chunkGen === incomingChunkGen);
        if (!sameGen) {
          // Either stale older chunk (ignored) or generation reset (old parts discarded): 0 body read needed
          continue;
        }
        if (metaPartSigs && metaPartSigs[String(ch.partIndex)] === ch._partSig) {
          continue;
        }
        if (!metaPartSigs || hasReceivedParts) {
          needsBody = true;
          break;
        }
      }

      if (needsBody) {
        bodyKeysToFetch.add(chKey);
      }
    }

    const bodyMap = new Map();
    if (bodyKeysToFetch.size > 0) {
      const tx = db.transaction(STORES.CHAPTER_BODIES, 'readonly');
      const txPromise = txDone(tx);
      const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
      const keys = Array.from(bodyKeysToFetch);
      const bodies = await Promise.all(keys.map((k) => reqToPromise(bodyStore.get(k))));
      await txPromise;
      for (const b of bodies) {
        if (b && b.key) bodyMap.set(b.key, b);
      }
    }

    const preparedChapters = chapterMetas.map((m) =>
      bodyMap.has(m.key) ? joinChapterMetaAndBody(m, bodyMap.get(m.key)) : m
    );

    const result = computeLibraryMerge({ novels, chapters: preparedChapters, glossary }, allIncomingNovels);
    const novelIdsReceivingChapters = new Set(result.chaptersToPut.map((c) => c && c.novelId).filter(Boolean));
    const novelPutById = new Map();
    result.novelsToPut.forEach((n) => {
      const next = novelIdsReceivingChapters.has(n.id) && n.offloaded ? { ...n, offloaded: false } : n;
      novelPutById.set(n.id, next);
    });
    novelIdsReceivingChapters.forEach((nid) => {
      if (novelPutById.has(nid)) return;
      const existing = novels.find((n) => n && n.id === nid);
      if (existing && existing.offloaded) {
        novelPutById.set(nid, { ...existing, offloaded: false, updatedAt: Date.now() });
      }
    });

    const tx = db.transaction(
      [STORES.NOVELS, STORES.CHAPTERS, STORES.CHAPTER_BODIES, STORES.GLOSSARY],
      'readwrite'
    );
    const novelStore = tx.objectStore(STORES.NOVELS);
    const chapterStore = tx.objectStore(STORES.CHAPTERS);
    const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
    const glossaryStore = tx.objectStore(STORES.GLOSSARY);

    novelPutById.forEach((n) => novelStore.put(n));
    result.chaptersToPut.forEach((c) => {
      const { meta, body } = splitChapterRecord(c);
      chapterStore.put(meta);
      bodyStore.put(body);
    });
    result.glossaryToPut.forEach((g) => glossaryStore.put(g));

    await txDone(tx);

    const perEntry = entryRanges.map(({ start, end }) => {
      const ids = [];
      for (let i = start; i < end; i++) {
        const nid = result.entryNovelIds[i];
        if (nid && !ids.includes(nid)) ids.push(nid);
      }
      return {
        primaryNovelId: ids[0] || null,
        touchedNovelIds: ids
      };
    });

    return { stats: result.stats, perEntry };
  }

  async function mergeLibraryPayload(payload, options = {}) {
    const res = await mergeLibraryPayloadsBatch([{ payload, options }]);
    return res.stats;
  }

  async function exportProgressAndSettings() {
    const [uiSettings, progressList] = await Promise.all([
      getSetting('ui', {}),
      getAllFromStore(STORES.PROGRESS)
    ]);
    return {
      format: 'kkp-reader-progress-v1',
      exportedAt: new Date().toISOString(),
      uiSettings,
      readingProgress: progressList
    };
  }

  async function importProgressAndSettings(data) {
    if (!data || data.format !== 'kkp-reader-progress-v1') {
      throw new Error('這不是閱讀進度備份檔（format 須為 kkp-reader-progress-v1）');
    }

    if (data.uiSettings && typeof data.uiSettings === 'object') {
      const currentUi = await getSetting('ui', {});
      await setSetting('ui', { ...currentUi, ...data.uiSettings });
    }

    const incomingProgress = Array.isArray(data.readingProgress) ? data.readingProgress : [];
    const db = await openDB();
    const tx = db.transaction(STORES.PROGRESS, 'readwrite');
    const store = tx.objectStore(STORES.PROGRESS);

    let mergedCount = 0;
    for (const inc of incomingProgress) {
      if (!inc || !inc.novelId) continue;
      const existing = await reqToPromise(store.get(inc.novelId));
      const mergedScroll = { ...(existing?.scrollMap || {}), ...(inc.scrollMap || {}) };
      const existingBms = Array.isArray(existing?.bookmarks) ? existing.bookmarks : [];
      const incBms = Array.isArray(inc.bookmarks) ? inc.bookmarks : [];
      const bmMap = new Map();
      [...existingBms, ...incBms].forEach((b) => {
        if (b && b.id) bmMap.set(b.id, b);
      });

      store.put({
        novelId: inc.novelId,
        lastChapterKey: inc.lastChapterKey || existing?.lastChapterKey || null,
        lastChapterTitle: inc.lastChapterTitle || existing?.lastChapterTitle || '',
        scrollMap: mergedScroll,
        bookmarks: Array.from(bmMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
        updatedAt: Date.now()
      });
      mergedCount++;
    }

    await txDone(tx);
    return { mergedCount };
  }

  async function exportFullLibrary(activeNovelId, activeChapterKey) {
    const novels = await listNovels();
    const fullNovels = [];
    let activeChapterId = null;

    for (const novel of novels) {
      const [chapters, glossary] = await Promise.all([
        listChaptersByNovelFull(novel.id),
        listGlossary(novel.id)
      ]);
      const matchedActive = chapters.find((c) => c.key === activeChapterKey);
      if (matchedActive) activeChapterId = matchedActive.id;

      fullNovels.push({
        id: novel.id,
        title: novel.title,
        mediaType: novel.mediaType === 'webtoon' ? 'webtoon' : 'novel',
        ...(novel.cover ? { cover: novel.cover } : {}),
        style: novel.style || '',
        summary: novel.summary || '',
        glossary: glossary.map((g) => ({
          id: g.id,
          ko: g.ko,
          zh: g.zh,
          note: g.note || ''
        })),
        chapters: chapters.map((c) => ({
          id: c.id,
          title: c.title,
          mediaType: c.mediaType === 'webtoon' ? 'webtoon' : 'novel',
          ...(Number.isInteger(c.volumeNum) && c.volumeNum > 0 ? { volumeNum: c.volumeNum } : {}),
          ...(Number.isInteger(c.chapterNum) ? { chapterNum: c.chapterNum } : {}),
          sourceUrl: c.sourceUrl || '',
          summary: c.summary || '',
          ...(Array.isArray(c.notes) && c.notes.length ? { notes: c.notes } : {}),
          paragraphs: c.paragraphs || [],
          createdAt: c.createdAt || Date.now()
        }))
      });
    }

    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      library: {
        novels: fullNovels,
        activeNovelId: activeNovelId || fullNovels[0]?.id || null,
        activeChapterId: activeChapterId || fullNovels[0]?.chapters?.[0]?.id || null
      }
    };
  }

  async function listSyncManifest() {
    return getAllFromStore(STORES.SYNC_MANIFEST);
  }

  async function getSyncManifest(fileId) {
    if (!fileId) return null;
    const db = await openDB();
    const tx = db.transaction(STORES.SYNC_MANIFEST, 'readonly');
    return reqToPromise(tx.objectStore(STORES.SYNC_MANIFEST).get(fileId));
  }

  async function putSyncManifestBatch(records) {
    const list = Array.isArray(records) ? records.filter((r) => r && r.fileId) : [];
    if (!list.length) return;
    const db = await openDB();
    const tx = db.transaction(STORES.SYNC_MANIFEST, 'readwrite');
    const store = tx.objectStore(STORES.SYNC_MANIFEST);
    const now = Date.now();
    for (const rec of list) {
      store.put({
        ...rec,
        updatedAt: rec.updatedAt || now
      });
    }
    await txDone(tx);
  }

  function computeNovelMerge({
    sourceNovel,
    targetNovel,
    sourceChapters = [],
    targetChapters = [],
    sourceGlossary = [],
    targetGlossary = [],
    sourceProgress = null,
    targetProgress = null,
    manifestRecords = []
  }) {
    if (!sourceNovel || !targetNovel || !sourceNovel.id || !targetNovel.id) {
      throw new Error('找不到來源或目標小說');
    }
    if (sourceNovel.id === targetNovel.id) {
      throw new Error('來源小說與目標小說不可相同');
    }

    const now = Date.now();
    const matchedManifest = (Array.isArray(manifestRecords) ? manifestRecords : []).filter(
      (rec) =>
        rec &&
        (rec.novelId === sourceNovel.id || (Array.isArray(rec.novelIds) && rec.novelIds.includes(sourceNovel.id)))
    );

    const aliasCandidates = [
      ...(Array.isArray(targetNovel.aliases) ? targetNovel.aliases : []),
      ...(Array.isArray(sourceNovel.aliases) ? sourceNovel.aliases : []),
      sourceNovel.title,
      ...matchedManifest.map((rec) => rec.folder)
    ];
    const targetNormTitle = normalizeTitle(targetNovel.title);
    const seenAlias = new Set();
    const aliases = [];
    for (const rawAlias of aliasCandidates) {
      const clean = String(rawAlias || '').normalize('NFC').trim();
      const norm = normalizeTitle(clean);
      if (!clean || !norm || norm === targetNormTitle || seenAlias.has(norm)) continue;
      seenAlias.add(norm);
      aliases.push(clean);
    }

    const incomingNovel = {
      id: targetNovel.id,
      title: targetNovel.title,
      mediaType: targetNovel.mediaType === 'webtoon' ? 'webtoon' : 'novel',
      ...(targetNovel.cover || sourceNovel.cover ? { cover: targetNovel.cover || sourceNovel.cover } : {}),
      style: targetNovel.style || sourceNovel.style || '',
      summary: targetNovel.summary || sourceNovel.summary || '',
      aliases,
      chapters: (Array.isArray(sourceChapters) ? sourceChapters : []).map((c) => ({
        id: c.id,
        title: c.title,
        mediaType: c.mediaType === 'webtoon' ? 'webtoon' : 'novel',
        ...(Number.isInteger(c.volumeNum) && c.volumeNum > 0 ? { volumeNum: c.volumeNum } : {}),
        ...(Number.isInteger(c.chapterNum) ? { chapterNum: c.chapterNum } : {}),
        sourceUrl: c.sourceUrl || '',
        summary: c.summary || '',
        ...(Array.isArray(c.notes) && c.notes.length ? { notes: c.notes } : {}),
        paragraphs: Array.isArray(c.paragraphs) ? c.paragraphs : [],
        createdAt: c.createdAt
      })),
      glossary: (Array.isArray(sourceGlossary) ? sourceGlossary : []).map((g) => ({
        id: g.id,
        ko: g.ko,
        zh: g.zh,
        note: g.note || ''
      }))
    };

    const mergeRes = computeLibraryMerge(
      {
        novels: [targetNovel],
        chapters: Array.isArray(targetChapters) ? targetChapters : [],
        glossary: Array.isArray(targetGlossary) ? targetGlossary : []
      },
      [incomingNovel]
    );

    const mergedTargetNovel = {
      ...(mergeRes.novelsToPut[0] || targetNovel),
      aliases,
      updatedAt: now
    };

    const targetKeyByMergeKey = new Map();
    for (const ch of [...(targetChapters || []), ...mergeRes.chaptersToPut]) {
      if (!ch || !ch.key) continue;
      const mk = ch.mergeKey || buildChapterMergeKey(ch);
      targetKeyByMergeKey.set(mk, ch.key);
    }

    const sourceKeyMap = new Map();
    for (const sc of sourceChapters || []) {
      if (!sc || !sc.key) continue;
      const mk = sc.mergeKey || buildChapterMergeKey(sc);
      const mapped =
        targetKeyByMergeKey.get(mk) ||
        (sc.key.startsWith(`${sourceNovel.id}::`)
          ? `${targetNovel.id}::${sc.key.slice(sourceNovel.id.length + 2)}`
          : `${targetNovel.id}::${mk}`);
      sourceKeyMap.set(sc.key, mapped);
    }

    const remapChapterKey = (k) => {
      if (!k) return null;
      if (sourceKeyMap.has(k)) return sourceKeyMap.get(k);
      if (k.startsWith(`${sourceNovel.id}::`)) {
        return `${targetNovel.id}::${k.slice(sourceNovel.id.length + 2)}`;
      }
      return k;
    };

    const tProg = targetProgress || {
      novelId: targetNovel.id,
      lastChapterKey: null,
      lastChapterTitle: '',
      scrollMap: {},
      bookmarks: [],
      updatedAt: 0
    };
    const sProg = sourceProgress || { scrollMap: {}, bookmarks: [] };

    const mergedScrollMap = { ...(tProg.scrollMap || {}) };
    for (const [sKey, entry] of Object.entries(sProg.scrollMap || {})) {
      const mappedKey = remapChapterKey(sKey);
      if (mappedKey && !mergedScrollMap[mappedKey]) {
        mergedScrollMap[mappedKey] = entry;
      }
    }

    const targetBookmarks = Array.isArray(tProg.bookmarks) ? tProg.bookmarks : [];
    const seenBmIds = new Set(targetBookmarks.map((b) => b && b.id).filter(Boolean));
    const seenBmLocs = new Set(
      targetBookmarks.map((b) => (b ? `${b.chapterKey}::${b.paragraphIdx ?? 0}` : '')).filter(Boolean)
    );
    const mergedBookmarks = [...targetBookmarks];
    let addedBookmarks = 0;

    for (const bm of Array.isArray(sProg.bookmarks) ? sProg.bookmarks : []) {
      if (!bm || !bm.chapterKey) continue;
      const nextKey = remapChapterKey(bm.chapterKey);
      const locSig = `${nextKey}::${bm.paragraphIdx ?? 0}`;
      if ((bm.id && seenBmIds.has(bm.id)) || seenBmLocs.has(locSig)) continue;
      if (bm.id) seenBmIds.add(bm.id);
      seenBmLocs.add(locSig);
      mergedBookmarks.push({
        ...bm,
        chapterKey: nextKey
      });
      addedBookmarks++;
    }
    mergedBookmarks.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const mergedProgress = {
      novelId: targetNovel.id,
      lastChapterKey: tProg.lastChapterKey || remapChapterKey(sProg.lastChapterKey) || null,
      lastChapterTitle: tProg.lastChapterKey
        ? tProg.lastChapterTitle || ''
        : sProg.lastChapterTitle || tProg.lastChapterTitle || '',
      scrollMap: mergedScrollMap,
      bookmarks: mergedBookmarks,
      updatedAt: now
    };

    const manifestToPut = matchedManifest.map((rec) => {
      const rawIds = Array.isArray(rec.novelIds) && rec.novelIds.length ? rec.novelIds : [rec.novelId];
      const nextIds = Array.from(
        new Set(rawIds.filter(Boolean).map((nid) => (nid === sourceNovel.id ? targetNovel.id : nid)))
      );
      if (!nextIds.includes(targetNovel.id)) nextIds.unshift(targetNovel.id);
      return {
        ...rec,
        novelId: rec.novelId === sourceNovel.id || !rec.novelId ? targetNovel.id : rec.novelId,
        novelIds: nextIds,
        updatedAt: now
      };
    });

    return {
      mergedTargetNovel,
      chaptersToPut: mergeRes.chaptersToPut,
      glossaryToPut: mergeRes.glossaryToPut,
      mergedProgress,
      manifestToPut,
      summary: {
        sourceNovelId: sourceNovel.id,
        targetNovelId: targetNovel.id,
        sourceTitle: sourceNovel.title,
        targetTitle: mergedTargetNovel.title,
        addedChapters: mergeRes.stats.addedChapters,
        updatedChapters: mergeRes.stats.updatedChapters,
        skippedChapters: mergeRes.stats.skippedChapters,
        addedTerms: mergeRes.stats.addedTerms,
        updatedTerms: mergeRes.stats.updatedTerms,
        addedBookmarks,
        reboundManifestCount: manifestToPut.length,
        aliases
      }
    };
  }

  async function mergeNovels(sourceNovelId, targetNovelId) {
    if (!sourceNovelId || !targetNovelId || sourceNovelId === targetNovelId) {
      throw new Error('請選擇兩部不同的小說進行合併');
    }
    const [
      sourceNovel,
      targetNovel,
      sourceChapters,
      targetChapters,
      sourceGlossary,
      targetGlossary,
      sourceProgress,
      targetProgress,
      manifestRecords
    ] = await Promise.all([
      getNovel(sourceNovelId),
      getNovel(targetNovelId),
      listChaptersByNovelFull(sourceNovelId),
      listChaptersByNovelFull(targetNovelId),
      listGlossary(sourceNovelId),
      listGlossary(targetNovelId),
      getProgress(sourceNovelId),
      getProgress(targetNovelId),
      listSyncManifest()
    ]);

    const res = computeNovelMerge({
      sourceNovel,
      targetNovel,
      sourceChapters,
      targetChapters,
      sourceGlossary,
      targetGlossary,
      sourceProgress,
      targetProgress,
      manifestRecords
    });

    const db = await openDB();
    const tx = db.transaction(
      [
        STORES.NOVELS,
        STORES.CHAPTERS,
        STORES.CHAPTER_BODIES,
        STORES.GLOSSARY,
        STORES.PROGRESS,
        STORES.SYNC_MANIFEST
      ],
      'readwrite'
    );
    const novelStore = tx.objectStore(STORES.NOVELS);
    const chapterStore = tx.objectStore(STORES.CHAPTERS);
    const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
    const glossaryStore = tx.objectStore(STORES.GLOSSARY);
    const progressStore = tx.objectStore(STORES.PROGRESS);
    const manifestStore = tx.objectStore(STORES.SYNC_MANIFEST);

    novelStore.put(res.mergedTargetNovel);
    res.chaptersToPut.forEach((c) => {
      const { meta, body } = splitChapterRecord(c);
      chapterStore.put(meta);
      bodyStore.put(body);
    });
    res.glossaryToPut.forEach((g) => glossaryStore.put(g));
    progressStore.put(res.mergedProgress);
    res.manifestToPut.forEach((m) => manifestStore.put(m));

    novelStore.delete(sourceNovelId);
    progressStore.delete(sourceNovelId);

    const deleteByNovel = (store) =>
      new Promise((resolve, reject) => {
        const req = store.index('by_novel').openCursor(IDBKeyRange.only(sourceNovelId));
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => reject(req.error);
      });

    await Promise.all([
      deleteByNovel(chapterStore),
      deleteByNovel(bodyStore),
      deleteByNovel(glossaryStore)
    ]);
    await txDone(tx);
    return res.summary;
  }

  async function getLibraryOverview() {
    const db = await openDB();
    const tx = db.transaction([STORES.NOVELS, STORES.CHAPTERS, STORES.GLOSSARY, STORES.PROGRESS], 'readonly');

    const [novelRows, progressRows] = await Promise.all([
      reqToPromise(tx.objectStore(STORES.NOVELS).getAll()),
      reqToPromise(tx.objectStore(STORES.PROGRESS).getAll())
    ]);

    const chaptersByNovel = new Map();
    const glossaryCountByNovel = new Map();

    const scanChapters = new Promise((resolve, reject) => {
      const req = tx.objectStore(STORES.CHAPTERS).openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) {
          resolve();
          return;
        }
        const ch = cursor.value;
        if (ch && ch.novelId) {
          if (!chaptersByNovel.has(ch.novelId)) chaptersByNovel.set(ch.novelId, []);
          chaptersByNovel.get(ch.novelId).push({
            key: ch.key,
            id: ch.id,
            title: ch.title || '',
            volumeNum: Number.isInteger(ch.volumeNum) && ch.volumeNum > 0 ? ch.volumeNum : null,
            chapterNum: ch.chapterNum,
            sortOrder: ch.sortOrder,
            createdAt: ch.createdAt || 0,
            updatedAt: ch.updatedAt || 0,
            mediaType: ch.mediaType === 'webtoon' ? 'webtoon' : 'novel'
          });
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });

    const scanGlossary = new Promise((resolve, reject) => {
      const req = tx.objectStore(STORES.GLOSSARY).openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) {
          resolve();
          return;
        }
        const g = cursor.value;
        if (g && g.novelId) {
          glossaryCountByNovel.set(g.novelId, (glossaryCountByNovel.get(g.novelId) || 0) + 1);
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });

    await Promise.all([scanChapters, scanGlossary]);
    await txDone(tx);

    const progressMap = new Map();
    for (const p of progressRows || []) {
      if (p && p.novelId) progressMap.set(p.novelId, p);
    }

    return (novelRows || []).map((novel) => {
      const chList = (chaptersByNovel.get(novel.id) || []).sort(compareChapters);
      const hasWebtoonChapter = chList.some((c) => c.mediaType === 'webtoon');
      const mediaType = novel.mediaType === 'webtoon' || hasWebtoonChapter ? 'webtoon' : 'novel';
      const firstCh = chList[0] || null;
      const latestCh = chList[chList.length - 1] || null;
      const maxChUpdatedAt = chList.reduce((mx, c) => Math.max(mx, c.updatedAt || 0), 0);
      const progress = progressMap.get(novel.id) || null;
      const scrollMap = progress && progress.scrollMap && typeof progress.scrollMap === 'object' ? progress.scrollMap : {};
      const readChapterCount = Object.values(scrollMap).filter((v) => v && Number(v.percent) > 0.02).length;
      const currentChapterIndex =
        progress && progress.lastChapterKey ? chList.findIndex((c) => c.key === progress.lastChapterKey) : -1;
      const currentChapterPercent =
        progress && progress.lastChapterKey && scrollMap[progress.lastChapterKey]
          ? Math.max(0, Math.min(1, Number(scrollMap[progress.lastChapterKey].percent) || 0))
          : 0;

      return {
        novel: { ...novel, mediaType },
        mediaType,
        cover: typeof novel.cover === 'string' ? novel.cover.trim() : '',
        chapterCount: chList.length,
        firstChapterKey: firstCh ? firstCh.key : null,
        firstChapterTitle: firstCh ? firstCh.title : '',
        latestChapterKey: latestCh ? latestCh.key : null,
        latestChapterTitle: latestCh ? latestCh.title : '',
        latestChapterNum: latestCh ? latestCh.chapterNum : null,
        glossaryCount: glossaryCountByNovel.get(novel.id) || 0,
        progress,
        lastReadAt: progress ? Number(progress.updatedAt) || 0 : 0,
        updatedAt: Math.max(Number(novel.updatedAt) || 0, maxChUpdatedAt),
        readChapterCount,
        currentChapterIndex,
        currentChapterPercent
      };
    });
  }

  async function repairMixedMediaLibrary(options = {}) {
    if (!options.force) {
      const doneVer = await getSetting('mixedMediaRepairVersion', 0);
      if (doneVer >= REPAIR_VERSION) {
        return { skipped: true, repairedCount: 0, deletedBrokenChapters: 0, clearedManifestCount: 0 };
      }
    }

    const db = await openDB();
    const scanTx = db.transaction([STORES.NOVELS, STORES.CHAPTERS, STORES.SYNC_MANIFEST], 'readonly');
    const scanNovelStore = scanTx.objectStore(STORES.NOVELS);
    const scanChapterStore = scanTx.objectStore(STORES.CHAPTERS);
    const scanManifestStore = scanTx.objectStore(STORES.SYNC_MANIFEST);

    const chapterMetas = [];
    const scanChapters = new Promise((resolve, reject) => {
      const req = scanChapterStore.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) {
          resolve();
          return;
        }
        const ch = cursor.value;
        if (ch && ch.key) {
          const hasLegacyParas = Array.isArray(ch.paragraphs);
          const paras = hasLegacyParas ? ch.paragraphs : [];
          const nonBlank = hasLegacyParas ? paras.filter((p) => p && p.type !== 'blank') : [];
          const hasValidWebtoonImages = hasLegacyParas
            ? nonBlank.some((blk) => blk.type === 'image' && /^data:image\//i.test(String(blk.src || '').trim()))
            : Boolean(ch.hasValidWebtoonImages);
          const isBrokenImage = hasLegacyParas ? isBrokenImageOnlyChapter(ch) : Boolean(ch.isBrokenImage);
          const isWebtoon =
            !isBrokenImage &&
            (ch.mediaType === 'webtoon' ||
              (Number.isInteger(ch.partCount) && ch.partCount > 1) ||
              (hasLegacyParas ? isWebtoonParagraphList(paras) : false));
          const chapterNum =
            Number.isInteger(ch.chapterNum) ? ch.chapterNum : extractChapterNumber(ch.title, ch.id);
          chapterMetas.push({
            key: ch.key,
            id: ch.id,
            novelId: ch.novelId,
            mediaType: ch.mediaType === 'webtoon' ? 'webtoon' : 'novel',
            mergeKey: ch.mergeKey || buildChapterMergeKey(ch),
            title: ch.title || '',
            chapterNum,
            partCount: Number.isInteger(ch.partCount) ? ch.partCount : null,
            receivedPartsCount: Array.isArray(ch.receivedParts) ? ch.receivedParts.length : null,
            isWebtoon,
            isBrokenImage,
            hasValidWebtoonImages,
            paraCount: hasLegacyParas ? nonBlank.length : Number(ch.paraCount || 0)
          });
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });

    const [novels, manifestRecords] = await Promise.all([
      reqToPromise(scanNovelStore.getAll()),
      reqToPromise(scanManifestStore.getAll()),
      scanChapters
    ]);
    await txDone(scanTx);

    const now = Date.now();
    const brokenChapterKeys = [];
    const brokenNovelIds = new Set();
    const chaptersByNovel = new Map();
    const chapterMetaByKey = new Map();

    for (const meta of chapterMetas) {
      if (meta.isBrokenImage) {
        brokenChapterKeys.push(meta.key);
        if (meta.novelId) brokenNovelIds.add(meta.novelId);
        continue;
      }
      chapterMetaByKey.set(meta.key, meta);
      if (!meta.novelId) continue;
      if (!chaptersByNovel.has(meta.novelId)) chaptersByNovel.set(meta.novelId, []);
      chaptersByNovel.get(meta.novelId).push(meta);
    }

    const novelStateById = new Map();
    for (const n of novels || []) {
      if (n && n.id) novelStateById.set(n.id, n);
    }

    const webtoonNovels = (novels || []).filter(
      (n) => n && n.id && (n.mediaType === 'webtoon' || String(n.id).startsWith('webtoon_'))
    );
    const findCanonicalWebtoon = (baseTitle, excludeId) => {
      const normBase = normalizeTitle(stripWebtoonTitleSuffix(baseTitle));
      if (!normBase) return null;
      return (
        webtoonNovels.find((wn) => {
          if (!wn || wn.id === excludeId || novelIdsToDelete.has(wn.id)) return false;
          const wnBase = normalizeTitle(stripWebtoonTitleSuffix(wn.title));
          if (wnBase && wnBase === normBase) return true;
          const aliases = Array.isArray(wn.aliases) ? wn.aliases : [];
          return aliases.some((a) => normalizeTitle(stripWebtoonTitleSuffix(a)) === normBase);
        }) || null
      );
    };

    const novelsToPutMap = new Map();
    const novelIdsToDelete = new Set();
    const progressIdsToDelete = new Set();
    const chapterMoves = [];
    const chapterFlagWebtoonKeys = new Set();

    const registerNovelPut = (n) => {
      novelsToPutMap.set(n.id, n);
      novelStateById.set(n.id, n);
      novelIdsToDelete.delete(n.id);
    };

    const planMoveToWebtoon = (meta, targetWebtoonId) => {
      const mk = meta.mergeKey || buildChapterMergeKey(meta);
      const newKey = `${targetWebtoonId}::${mk}`;
      chapterMoves.push({ oldKey: meta.key, newKey, targetWebtoonId, mergeKey: mk });
      if (newKey !== meta.key) {
        chapterMetaByKey.delete(meta.key);
      }
      const existing = chapterMetaByKey.get(newKey);
      const existingIsBetter =
        existing &&
        existing.key !== meta.key &&
        (((existing.partCount || 0) > 1 && !(meta.partCount > 1)) ||
          existing.paraCount >= meta.paraCount);
      if (!existingIsBetter) {
        chapterMetaByKey.set(newKey, {
          ...meta,
          key: newKey,
          novelId: targetWebtoonId,
          mediaType: 'webtoon',
          mergeKey: mk,
          isWebtoon: true
        });
      }
    };

    let repairedCount = brokenChapterKeys.length;

    for (const novel of novels || []) {
      if (!novel || !novel.id) continue;
      const chList = chaptersByNovel.get(novel.id) || [];
      const webtoonChs = chList.filter((m) => m.isWebtoon);
      const novelChs = chList.filter((m) => !m.isWebtoon);
      const isWebtoonId = String(novel.id).startsWith('webtoon_');

      if (webtoonChs.length > 0 && novelChs.length > 0) {
        // Case A: Mixed novel + webtoon chapters inside the same work
        const baseTitle = stripWebtoonTitleSuffix(novel.title) || novel.title;
        const cleanAliases = (Array.isArray(novel.aliases) ? novel.aliases : []).filter(
          (a) => !hasWebtoonTitleSuffix(a)
        );
        const cleanedNovel = {
          ...novel,
          title: baseTitle,
          mediaType: 'novel',
          aliases: collectAliases([cleanAliases], baseTitle),
          updatedAt: now
        };
        if (!cleanedNovel.aliases.length) delete cleanedNovel.aliases;
        registerNovelPut(cleanedNovel);

        let targetWebtoon = findCanonicalWebtoon(baseTitle, novel.id);
        if (!targetWebtoon) {
          const wtTitle = `${baseTitle}（條漫）`;
          targetWebtoon = {
            id: uid('webtoon'),
            title: wtTitle,
            mediaType: 'webtoon',
            aliases: collectAliases([cleanAliases], wtTitle),
            style: '',
            summary: '',
            createdAt: now,
            updatedAt: now
          };
          if (!targetWebtoon.aliases.length) delete targetWebtoon.aliases;
          registerNovelPut(targetWebtoon);
          webtoonNovels.push(targetWebtoon);
        } else if (targetWebtoon.mediaType !== 'webtoon') {
          targetWebtoon = { ...targetWebtoon, mediaType: 'webtoon', updatedAt: now };
          registerNovelPut(targetWebtoon);
        }

        for (const wch of webtoonChs) {
          planMoveToWebtoon(wch, targetWebtoon.id);
        }
        repairedCount++;
      } else if (webtoonChs.length > 0 && novelChs.length === 0 && novel.mediaType !== 'webtoon') {
        // Case B: Pure webtoon chapters mislabeled as novel
        const baseTitle = stripWebtoonTitleSuffix(novel.title) || novel.title;
        const canonical = findCanonicalWebtoon(baseTitle, novel.id);
        if (canonical) {
          if (canonical.mediaType !== 'webtoon') {
            registerNovelPut({ ...canonical, mediaType: 'webtoon', updatedAt: now });
          }
          for (const wch of webtoonChs) {
            planMoveToWebtoon(wch, canonical.id);
          }
          novelIdsToDelete.add(novel.id);
          progressIdsToDelete.add(novel.id);
        } else {
          const wtTitle = hasWebtoonTitleSuffix(novel.title) ? novel.title : `${baseTitle}（條漫）`;
          const fixedNovel = {
            ...novel,
            title: wtTitle,
            mediaType: 'webtoon',
            updatedAt: now
          };
          registerNovelPut(fixedNovel);
          if (!webtoonNovels.some((w) => w.id === fixedNovel.id)) {
            webtoonNovels.push(fixedNovel);
          }
          for (const wch of webtoonChs) {
            if (wch.mediaType !== 'webtoon') {
              chapterFlagWebtoonKeys.add(wch.key);
              const existingMeta = chapterMetaByKey.get(wch.key);
              if (existingMeta) existingMeta.mediaType = 'webtoon';
            }
          }
        }
        repairedCount++;
      } else if (
        chList.length === 0 &&
        !novel.offloaded &&
        (brokenNovelIds.has(novel.id) || isWebtoonId || hasWebtoonTitleSuffix(novel.title))
      ) {
        // Empty shell / corrupted webtoon entry with no remaining valid chapters
        novelIdsToDelete.add(novel.id);
        progressIdsToDelete.add(novel.id);
        repairedCount++;
      } else if (novelChs.length > 0 && webtoonChs.length === 0 && hasWebtoonTitleSuffix(novel.title) && !isWebtoonId) {
        // Case C: Pure novel misnamed with （條漫） suffix (never strip suffix on webtoon_* IDs)
        const baseTitle = stripWebtoonTitleSuffix(novel.title) || novel.title;
        const cleanAliases = (Array.isArray(novel.aliases) ? novel.aliases : []).filter(
          (a) => !hasWebtoonTitleSuffix(a)
        );
        const cleanedNovel = {
          ...novel,
          title: baseTitle,
          mediaType: 'novel',
          aliases: collectAliases([cleanAliases], baseTitle),
          updatedAt: now
        };
        if (!cleanedNovel.aliases.length) delete cleanedNovel.aliases;
        registerNovelPut(cleanedNovel);
        repairedCount++;
      } else if (novel.mediaType === 'webtoon' || isWebtoonId) {
        // Case D: Ensure webtoon_* works and every chapter inside a webtoon work carry mediaType: 'webtoon'
        if (novel.mediaType !== 'webtoon') {
          registerNovelPut({ ...novel, mediaType: 'webtoon', updatedAt: now });
          repairedCount++;
        }
        for (const ch of chList) {
          if (ch.mediaType !== 'webtoon') {
            chapterFlagWebtoonKeys.add(ch.key);
            const existingMeta = chapterMetaByKey.get(ch.key);
            if (existingMeta) existingMeta.mediaType = 'webtoon';
          }
        }
      }
    }

    const validWebtoonNovelIds = new Set();
    for (const [nid, n] of novelStateById.entries()) {
      if (!novelIdsToDelete.has(nid) && n && n.mediaType === 'webtoon') {
        validWebtoonNovelIds.add(nid);
      }
    }

    const validWebtoonChaptersByNovelAndKey = new Map();
    for (const meta of chapterMetaByKey.values()) {
      if (!meta || !validWebtoonNovelIds.has(meta.novelId)) continue;
      const mk = meta.mergeKey || buildChapterMergeKey(meta);
      const info = {
        hasValidWebtoonImages: meta.hasValidWebtoonImages,
        partCount: meta.partCount,
        receivedPartsCount: meta.receivedPartsCount
      };
      validWebtoonChaptersByNovelAndKey.set(`${meta.novelId}::${mk}`, info);
      if (meta.chapterNum !== null && meta.chapterNum !== undefined) {
        validWebtoonChaptersByNovelAndKey.set(`${meta.novelId}::num:${meta.chapterNum}`, info);
      }
    }

    const manifestKeysToDelete = [];
    const manifestRecordsToPut = [];
    for (const rec of manifestRecords || []) {
      if (!rec || !rec.fileId) continue;
      const baseName = String(rec.name || '').normalize('NFC').split(/[\\/]/).pop() || '';
      if (/^(?:ocr_blocks|zh_blocks|manifest)\.json$/i.test(baseName)) {
        if (rec.status === 'synced') {
          manifestRecordsToPut.push({ ...rec, status: 'ignored', updatedAt: now });
        }
        continue;
      }
      if (!/_pwa_p\d+\.json$/i.test(baseName)) continue;

      let shouldClear = false;
      if (rec.mediaType !== 'webtoon' || rec.status !== 'synced') {
        shouldClear = true;
      } else if (!rec.novelId || !validWebtoonNovelIds.has(rec.novelId)) {
        shouldClear = true;
      } else if (brokenChapterKeys.length > 0) {
        shouldClear = true;
      } else {
        const loc = extractVolumeAndChapter(baseName);
        if (loc.chapterNum !== null) {
          const lookupKey = loc.volumeNum !== null
            ? `${rec.novelId}::vol:${loc.volumeNum}:num:${loc.chapterNum}`
            : `${rec.novelId}::num:${loc.chapterNum}`;
          const info =
            validWebtoonChaptersByNovelAndKey.get(lookupKey) ||
            validWebtoonChaptersByNovelAndKey.get(`${rec.novelId}::num:${loc.chapterNum}`);
          if (
            !info ||
            !info.hasValidWebtoonImages ||
            (info.partCount > 1 && (info.receivedPartsCount || 0) < info.partCount)
          ) {
            shouldClear = true;
          }
        }
      }
      if (shouldClear) {
        manifestKeysToDelete.push(rec.fileId);
      }
    }

    const hasPrimaryMutations =
      brokenChapterKeys.length > 0 ||
      novelsToPutMap.size > 0 ||
      novelIdsToDelete.size > 0 ||
      progressIdsToDelete.size > 0 ||
      manifestKeysToDelete.length > 0 ||
      manifestRecordsToPut.length > 0;

    if (hasPrimaryMutations) {
      const tx = db.transaction(
        [STORES.NOVELS, STORES.CHAPTERS, STORES.CHAPTER_BODIES, STORES.PROGRESS, STORES.SYNC_MANIFEST],
        'readwrite'
      );
      const novelStore = tx.objectStore(STORES.NOVELS);
      const chapterStore = tx.objectStore(STORES.CHAPTERS);
      const bodyStore = tx.objectStore(STORES.CHAPTER_BODIES);
      const progressStore = tx.objectStore(STORES.PROGRESS);
      const manifestStore = tx.objectStore(STORES.SYNC_MANIFEST);

      brokenChapterKeys.forEach((k) => {
        chapterStore.delete(k);
        bodyStore.delete(k);
      });
      novelsToPutMap.forEach((n) => novelStore.put(n));
      novelIdsToDelete.forEach((nid) => novelStore.delete(nid));
      progressIdsToDelete.forEach((nid) => progressStore.delete(nid));
      manifestKeysToDelete.forEach((fid) => manifestStore.delete(fid));
      manifestRecordsToPut.forEach((rec) => manifestStore.put(rec));
      await txDone(tx);
    }

    // Move or upgrade individual chapters one at a time to keep mobile RAM low
    for (const mv of chapterMoves) {
      const mvTx = db.transaction([STORES.CHAPTERS, STORES.CHAPTER_BODIES], 'readwrite');
      const store = mvTx.objectStore(STORES.CHAPTERS);
      const bodyStore = mvTx.objectStore(STORES.CHAPTER_BODIES);
      const [srcMeta, srcBody, existingMeta] = await Promise.all([
        reqToPromise(store.get(mv.oldKey)),
        reqToPromise(bodyStore.get(mv.oldKey)),
        mv.newKey !== mv.oldKey ? reqToPromise(store.get(mv.newKey)) : Promise.resolve(null)
      ]);
      if (srcMeta) {
        if (mv.newKey !== mv.oldKey) {
          store.delete(mv.oldKey);
          bodyStore.delete(mv.oldKey);
        }
        const existingLen = existingMeta
          ? (typeof existingMeta.paraCount === 'number'
              ? existingMeta.paraCount
              : Array.isArray(existingMeta.paragraphs) ? existingMeta.paragraphs.length : 0)
          : 0;
        const srcLen = typeof srcMeta.paraCount === 'number'
          ? srcMeta.paraCount
          : Array.isArray(srcBody?.paragraphs) ? srcBody.paragraphs.length : 0;
        const existingIsBetter =
          existingMeta &&
          existingMeta.key !== mv.oldKey &&
          (((existingMeta.partCount || 0) > 1 && !(srcMeta.partCount > 1)) || existingLen >= srcLen);
        if (!existingIsBetter) {
          const full = joinChapterMetaAndBody(srcMeta, srcBody);
          const { meta, body } = splitChapterRecord({
            ...full,
            key: mv.newKey,
            novelId: mv.targetWebtoonId,
            mediaType: 'webtoon',
            mergeKey: mv.mergeKey,
            updatedAt: now
          });
          store.put(meta);
          bodyStore.put(body);
        }
      }
      await txDone(mvTx);
    }

    for (const chKey of chapterFlagWebtoonKeys) {
      const flTx = db.transaction(STORES.CHAPTERS, 'readwrite');
      const store = flTx.objectStore(STORES.CHAPTERS);
      const ch = await reqToPromise(store.get(chKey));
      if (ch && ch.mediaType !== 'webtoon') {
        store.put({ ...ch, mediaType: 'webtoon', updatedAt: now });
      }
      await txDone(flTx);
    }

    await setSetting('mixedMediaRepairVersion', REPAIR_VERSION);

    return {
      repairedCount,
      deletedBrokenChapters: brokenChapterKeys.length,
      clearedManifestCount: manifestKeysToDelete.length
    };
  }

  async function clearSyncManifest() {
    const db = await openDB();
    const tx = db.transaction(STORES.SYNC_MANIFEST, 'readwrite');
    tx.objectStore(STORES.SYNC_MANIFEST).clear();
    await txDone(tx);
  }

  async function clearLocalLibrary() {
    const db = await openDB();
    const tx = db.transaction(
      [
        STORES.NOVELS,
        STORES.CHAPTERS,
        STORES.CHAPTER_BODIES,
        STORES.GLOSSARY,
        STORES.PROGRESS,
        STORES.SYNC_MANIFEST
      ],
      'readwrite'
    );
    tx.objectStore(STORES.NOVELS).clear();
    tx.objectStore(STORES.CHAPTERS).clear();
    tx.objectStore(STORES.CHAPTER_BODIES).clear();
    tx.objectStore(STORES.GLOSSARY).clear();
    tx.objectStore(STORES.PROGRESS).clear();
    tx.objectStore(STORES.SYNC_MANIFEST).clear();
    await txDone(tx);
  }

  async function getStorageStatus() {
    let persisted = null;
    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        if (navigator.storage.persisted) {
          persisted = await navigator.storage.persisted();
        }
        if (!persisted && navigator.storage.persist) {
          persisted = await navigator.storage.persist();
        }
      } catch {
        persisted = null;
      }
      try {
        const estimate = navigator.storage.estimate ? await navigator.storage.estimate() : null;
        return {
          persisted,
          usageBytes: estimate?.usage || 0,
          quotaBytes: estimate?.quota || 0
        };
      } catch {
        return { persisted, usageBytes: 0, quotaBytes: 0 };
      }
    }
    return { persisted: null, usageBytes: 0, quotaBytes: 0 };
  }

  return {
    DB_NAME,
    DB_VERSION,
    STORES,
    uid,
    normalizeTitle,
    extractVolumeAndChapter,
    extractChapterNumber,
    isGenericChapterTitle,
    resolveChapterTitle,
    buildChapterMergeKey,
    normalizeNotesList,
    normalizeParagraphBlock,
    normalizeChapterInput,
    reconstructChapterParts,
    splitChapterRecord,
    joinChapterMetaAndBody,
    isWebtoonParagraphList,
    isBrokenImageOnlyChapter,
    chapterContentSignature,
    compareChapters,
    extractIncomingNovels,
    computeLibraryMerge,
    openDB,
    listNovels,
    getLibraryOverview,
    getNovel,
    saveNovel,
    deleteNovel,
    offloadNovelChapters,
    migrateChapterBodiesIfNeeded,
    listChaptersMeta,
    getChapter,
    saveChapter,
    deleteChapter,
    listGlossary,
    upsertTerm,
    deleteTerm,
    getProgress,
    saveChapterScroll,
    addBookmark,
    removeBookmark,
    getSetting,
    setSetting,
    mergeLibraryPayloadsBatch,
    mergeLibraryPayload,
    computeNovelMerge,
    mergeNovels,
    exportProgressAndSettings,
    importProgressAndSettings,
    exportFullLibrary,
    listSyncManifest,
    getSyncManifest,
    putSyncManifestBatch,
    clearSyncManifest,
    repairMixedMediaLibrary,
    clearLocalLibrary,
    getStorageStatus
  };
});
