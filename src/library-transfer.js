const { address, chaptersOf, linkKey, shortText, sortChapters } = require('./model');
const { coverMime } = require('./browser');
const { bookStatuses } = require('./library');
const { readerValues } = require('./reader-controls');
const { updateIntervals } = require('./chapter-monitor');

const librarySorts = ['read', 'title', 'added', 'new'];
const shelfFilters = ['all', ...bookStatuses];
const supportedSettings = {
  theme: value => ['light', 'dark'].includes(value),
  chapterNewestFirst: value => typeof value === 'boolean',
  librarySort: value => librarySorts.includes(value),
  shelfFilter: value => shelfFilters.includes(value),
  reader: value => Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(readerValues(value)).length === Object.keys(value).length),
  updateInterval: value => updateIntervals.includes(value),
  updateNotifications: value => typeof value === 'boolean',
  closeToTray: value => typeof value === 'boolean',
  startWithWindows: value => typeof value === 'boolean',
  clipboardSuggestions: value => typeof value === 'boolean',
};

function exportLibrary(library, includeCovers = false) {
  const settings = Object.fromEntries(Object.keys(supportedSettings).flatMap(key => {
    const value = library.setting(key);
    return supportedSettings[key](value) ? [[key, value]] : [];
  }));
  const books = library.summary().map(({ id }) => {
    const { hasCover, coverVersion, progressIndex, readIndexes, problem, sources, ...book } = library.get(id);
    const links = library.db.prepare('SELECT url FROM links WHERE book_id = ? ORDER BY url').all(id).map(row => row.url);
    const cover = includeCovers && library.getCover(id);
    return { ...book, links, sources, readerSettings: library.readerOverride(id), readChapters: library.exportReadChapters(id),
      ...(cover && { cover: Buffer.from(cover).toString('base64') }) };
  });
  return { app: 'ke-truyen', version: 1, exportedAt: new Date().toISOString(), settings, books };
}

function normalizeProgress(value) {
  const label = shortText(value?.label);
  const url = address(value?.url) || null;
  if (!label) return null;
  const position = value.position;
  const safePosition = position && address(position.url) && Number.isFinite(position.y) && Number.isFinite(position.range) ?
    { url: address(position.url), y: Math.max(0, position.y), range: Math.max(0, position.range),
      page: Number.isInteger(position.page) && position.page > 0 ? position.page : null,
      ...(position.bannerTrimmed === true && { bannerTrimmed: true }) } : null;
  return { label, url, position: safePosition };
}

function normalizeBook(record) {
  if (!record || typeof record !== 'object') return null;
  const title = shortText(record.title);
  const sourceUrl = address(record.sourceUrl);
  if (!title || !sourceUrl) return null;
  const dates = date => Number.isSafeInteger(date) && date > 0 && date <= Date.now() + 86400000 ? date : null;
  const list = value => Array.isArray(value) ? value.slice(0, 50000) : [];
  const bytes = typeof record.cover === 'string' && record.cover.length <= 10_000_000 &&
    /^[A-Za-z0-9+/]*={0,2}$/.test(record.cover) ? Buffer.from(record.cover, 'base64') : null;
  const cover = coverMime(bytes) ? bytes : null;
  return {
    title, sourceUrl, cover, coverUrl: address(record.coverUrl), author: shortText(record.author),
    description: shortText(record.description, 4000), note: typeof record.note === 'string' ? record.note.slice(0, 2000) : '',
    rating: Number.isInteger(record.rating) && record.rating >= 1 && record.rating <= 5 ? record.rating : null,
    status: bookStatuses.includes(record.status) ? record.status : 'following', chapters: chaptersOf(list(record.chapters)),
    chapterCount: Number.isSafeInteger(record.catalogue?.total) && record.catalogue.total > 0 ? record.catalogue.total : 0,
    catalogueIncomplete: record.catalogue?.incomplete === true,
    links: list(record.links).map(url => address(url)).filter(Boolean),
    sources: list(record.sources).slice(0, 200).map(source => address(source?.url)).filter(Boolean),
    readChapters: list(record.readChapters),
    readerSettings: record.readerSettings ? readerValues(record.readerSettings) : null,
    progress: normalizeProgress(record.progress), readAt: dates(record.readAt), createdAt: dates(record.createdAt),
  };
}

function importLibrary(library, input) {
  const payload = typeof input === 'string' ? JSON.parse(input) : input;
  if (payload?.app !== 'ke-truyen' || payload.version !== 1 || !Array.isArray(payload.books) || payload.books.length > 20000) {
    throw new Error('Tệp thư viện Kệ Truyện không hợp lệ hoặc thuộc phiên bản khác.');
  }
  return library.transaction(() => {
    const result = { added: 0, updated: 0, skipped: 0 };
    for (const raw of payload.books) {
      const record = normalizeBook(raw);
      if (!record) { result.skipped += 1; continue; }
      const aliases = [record.sourceUrl, ...record.links, ...record.sources];
      const owners = library.linkOwners(aliases);
      if (owners.length > 1 || owners.some(owner => owner.deleted_at !== null)) { result.skipped += 1; continue; }
      let current = owners.length ? library.get(owners[0].id) : null;
      const newer = !current || (record.readAt || 0) > (current.readAt || 0);
      const preview = { ...record, url: record.sourceUrl };
      if (!current) {
        if (library.linkOwners(record.chapters.map(chapter => chapter.url)).length) { result.skipped += 1; continue; }
        current = library.create(record, preview, record.cover).book;
        result.added += 1;
      } else {
        result.updated += 1;
      }
      if (newer) {
        const savedCover = record.cover || (current.coverUrl === record.coverUrl ? library.getCover(current.id) : null);
        const sameSource = linkKey(current.sourceUrl) === linkKey(record.sourceUrl);
        if (!sameSource) library.replace(current.id, preview);
        library.edit(current.id, record, savedCover);
        library.status(current.id, record.status);
        library.readerOverride(current.id, record.readerSettings);
        library.db.prepare('UPDATE books SET progress = ?, read_at = ?, created_at = ? WHERE id = ?')
          .run(JSON.stringify(record.progress), record.readAt, record.createdAt || current.createdAt, current.id);
      }
      const fresh = library.get(current.id);
      if (linkKey(fresh.sourceUrl) === linkKey(record.sourceUrl)) {
        library.mergeChapterList(fresh.id, fresh.sourceUrl, sortChapters(record.chapters), fresh.sourceUrl, newer ? record : undefined);
      }
      for (const source of record.sources) {
        if (linkKey(fresh.sourceUrl) === linkKey(source) || library.sources(fresh.id).some(item => linkKey(item.url) === linkKey(source))) continue;
        library.addSource(fresh.id, source);
      }
      library.register(fresh.id, [...aliases, record.progress?.url]);
      library.importReadChapters(fresh.id, record.readChapters);
    }
    for (const [key, validate] of Object.entries(supportedSettings)) {
      const value = payload.settings?.[key];
      if (validate(value)) library.setting(key, value);
    }
    return result;
  });
}

module.exports = { exportLibrary, importLibrary, librarySorts, shelfFilters };
