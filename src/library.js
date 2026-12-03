const { DatabaseSync } = require('node:sqlite');
const { address, linkKey, chaptersBefore, chapterMatch, comicRoute, isDifferentComic, seriesChapters, sortChapters, shortText } = require('./model');
const { migrate } = require('./migrations');

const summaryFields = 'id, title, author, cover IS NOT NULL AS hasCover, cover_updated_at AS coverVersion, ' +
  'source_url AS sourceUrl, progress, problem, catalogue, status, unread_count AS unreadCount, created_at AS createdAt, read_at AS readAt, ' +
  'last_checked_at AS lastCheckedAt, new_chapters AS newChapters, check_failures AS checkFailures';
const bookStatuses = ['following', 'plan', 'completed', 'dropped'];
const undoDuration = 8000;

function catalogueState(total, pending, found) {
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const incomplete = count ? found < count : Boolean(pending);
  return count || incomplete ? { total: count, incomplete } : null;
}

class Library {
  constructor(file, log) {
    this.db = new DatabaseSync(file);
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
      migrate(this, file, log);
      this.purgeDeleted(Date.now());
    } catch (error) {
      log?.error('Không cập nhật được cơ sở dữ liệu', { error });
      this.db.close();
      throw error;
    }
  }

  transaction(edit) {
    if (this.db.isTransaction) return edit();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = edit();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  get(id) {
    const row = this.db.prepare('SELECT ' + summaryFields +
      ', description, cover_url AS coverUrl, chapters, note, rating FROM books WHERE id = ? AND deleted_at IS NULL')
      .get(Number(id));
    if (!row) return null;
    const chapters = JSON.parse(row.chapters);
    const progress = JSON.parse(row.progress);
    const progressIndex = progress?.url ? chapters.findIndex(chapter => linkKey(chapter.url) === linkKey(progress.url)) : -1;
    const readKeys = this.readKeys(row.id);
    const readIndexes = chapters.flatMap((chapter, index) => readKeys.has(linkKey(chapter.url)) ? [index] : []);
    return { ...row, chapters, progress, progressIndex, readIndexes, sources: this.sources(row.id),
      problem: JSON.parse(row.problem), catalogue: JSON.parse(row.catalogue) };
  }

  summary() {
    return this.db.prepare('SELECT ' + summaryFields + ' FROM books WHERE deleted_at IS NULL ' +
      'ORDER BY COALESCE(read_at, created_at) DESC, id DESC').all()
      .map(row => {
        const progress = JSON.parse(row.progress);
        return { ...row, progress: progress && { label: progress.label, url: progress.url },
          problem: JSON.parse(row.problem), catalogue: JSON.parse(row.catalogue) };
      });
  }

  find(values) {
    const get = this.db.prepare('SELECT book_id FROM links WHERE url = ?');
    for (const value of values) {
      const match = get.get(linkKey(value));
      if (match) {
        const book = this.get(match.book_id);
        if (book) return book;
      }
    }
    return null;
  }

  hasLink(value) {
    return Boolean(this.db.prepare('SELECT 1 FROM links JOIN books ON books.id = links.book_id WHERE links.url = ? AND books.deleted_at IS NULL')
      .get(linkKey(value)));
  }

  register(id, values) {
    const insert = this.db.prepare('INSERT OR IGNORE INTO links(url, book_id) VALUES (?, ?)');
    for (const url of new Set(values.map(linkKey).filter(Boolean))) insert.run(url, id);
  }

  linkOwners(values) {
    const select = this.db.prepare('SELECT books.id, books.deleted_at FROM links JOIN books ON books.id = links.book_id WHERE links.url = ?');
    const owners = new Map();
    for (const key of new Set(values.map(linkKey).filter(Boolean))) {
      const row = select.get(key);
      if (row) owners.set(row.id, row);
    }
    return [...owners.values()];
  }

  remove(id) {
    const now = Date.now();
    const result = this.db.prepare('UPDATE books SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, id);
    if (!result.changes) throw new Error('Không tìm thấy truyện.');
    return now + undoDuration;
  }

  undoRemove(id) {
    const result = this.db.prepare('UPDATE books SET deleted_at = NULL WHERE id = ? AND deleted_at > ?')
      .run(id, Date.now() - undoDuration);
    if (!result.changes) throw new Error('Đã hết thời gian hoàn tác.');
    return this.get(id);
  }

  purgeDeleted(cutoff = Date.now() - undoDuration) {
    this.db.prepare('DELETE FROM books WHERE deleted_at <= ?').run(cutoff);
  }

  status(id, value) {
    if (!bookStatuses.includes(value)) throw new Error('Trạng thái truyện không hợp lệ.');
    this.db.prepare('UPDATE books SET status = ? WHERE id = ? AND deleted_at IS NULL').run(value, id);
    return this.get(id);
  }

  pruneForeignChapters() {
    const rows = this.db.prepare("SELECT id, source_url, chapters, progress, problem FROM books WHERE source_url LIKE '%/truyen-tranh/%'").all();
    if (!rows.length) return;
    const forget = this.db.prepare('DELETE FROM links WHERE book_id = ? AND url = ?');
    const update = this.db.prepare('UPDATE books SET chapters = ?, progress = ?, problem = ? WHERE id = ?');
    for (const row of rows) {
      const entries = JSON.parse(row.chapters);
      let progress = JSON.parse(row.progress);
      let problem = JSON.parse(row.problem);
      const foreign = value => isDifferentComic(row.source_url, value);
      const allowed = entries.filter(entry => !foreign(entry.url));
      const removed = entries.filter(entry => foreign(entry.url)).map(entry => entry.url);
      if (foreign(progress?.url)) {
        removed.push(progress.url);
        const start = comicRoute(row.source_url)?.chapter;
        const next = start ? { label: start, url: row.source_url } : sortChapters(allowed)[0];
        progress = next ? { ...next, position: null } : null;
      }
      if (foreign(problem?.url)) {
        removed.push(problem.url);
        problem = null;
      }
      if (!removed.length) continue;
      for (const url of new Set(removed.map(linkKey))) forget.run(row.id, url);
      update.run(JSON.stringify(allowed), JSON.stringify(progress), JSON.stringify(problem), row.id);
    }
  }

  create(details, preview, cover) {
    const title = shortText(details.title);
    if (!title) throw new Error('Hãy nhập tên truyện trước khi lưu.');
    const chapters = seriesChapters(preview.sourceUrl, preview.chapters);
    const urls = [preview.input, preview.url, preview.sourceUrl, ...chapters.map(chapter => chapter.url)];
    return this.transaction(() => {
      if (this.linkOwners(urls).some(row => row.deleted_at !== null)) {
        throw new Error('Truyện vừa được xoá. Hãy hoàn tác hoặc thử lại sau.');
      }
      const found = this.find(urls);
      if (found) return { book: found, duplicate: true };
      const id = Number(this.db.prepare(`INSERT INTO books
        (title, author, description, cover_url, cover, source_url, chapters, created_at, catalogue, cover_updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(title, shortText(details.author),
        shortText(details.description, 4000), address(details.coverUrl), cover,
        preview.sourceUrl, JSON.stringify(chapters), Date.now(),
        JSON.stringify(catalogueState(preview.chapterCount, preview.catalogueIncomplete, chapters.length)), cover ? Date.now() : 0).lastInsertRowid);
      this.register(id, urls);
      this.updateUnread(id, chapters);
      const opened = chapters.find(chapter => preview.chapter && linkKey(chapter.url) === linkKey(preview.url));
      if (opened) {
        const progress = { ...opened, position: null };
        this.db.prepare('UPDATE books SET progress = ?, read_at = ? WHERE id = ?')
          .run(JSON.stringify(progress), Date.now(), id);
        if (details.markPrevious === true) {
          this.markRead(id, chaptersBefore(chapters, progress).map(chapter => chapter.url), true, 'manual');
        }
      }
      return { book: this.get(id) };
    });
  }

  edit(id, details, cover) {
    const title = shortText(details.title);
    if (!title) throw new Error('Hãy nhập tên truyện trước khi lưu.');
    const note = typeof details.note === 'string' ? details.note.trim().slice(0, 2000) : '';
    const rating = Number(details.rating);
    this.db.prepare('UPDATE books SET title = ?, author = ?, description = ?, cover_url = ?, cover = ?, note = ?, rating = ?, ' +
      'cover_updated_at = CASE WHEN cover IS ? THEN cover_updated_at ELSE max(cover_updated_at + 1, ?) END ' +
      'WHERE id = ? AND deleted_at IS NULL').run(title, shortText(details.author), shortText(details.description, 4000),
      address(details.coverUrl), cover, note, rating >= 1 && rating <= 5 && Number.isInteger(rating) ? rating : null,
      cover, Date.now(), id);
    return this.get(id);
  }

  getCover(id) {
    return this.db.prepare('SELECT cover FROM books WHERE id = ? AND deleted_at IS NULL').get(Number(id))?.cover || null;
  }

  replace(id, preview) {
    return this.transaction(() => {
      const book = this.get(id);
      const chapters = seriesChapters(preview.sourceUrl, preview.chapters);
      const urls = [preview.input, preview.url, preview.sourceUrl, ...chapters.map(chapter => chapter.url)];
      const conflict = this.linkOwners(urls).some(found => found.id !== id);
      if (conflict) throw new Error('Link mới đang thuộc một truyện khác trong thư viện.');
      let progress = book.progress;
      if (progress) {
        const match = chapterMatch(progress, chapters);
        progress = { ...progress, url: match?.url || null };
      }
      this.db.prepare('UPDATE books SET source_url = ?, chapters = ?, progress = ?, catalogue = ?, problem = NULL WHERE id = ?')
        .run(preview.sourceUrl, JSON.stringify(chapters), JSON.stringify(progress),
          JSON.stringify(catalogueState(preview.chapterCount, preview.catalogueIncomplete, chapters.length)), id);
      this.register(id, urls);
      this.updateUnread(id, chapters);
      this.db.prepare('UPDATE books SET last_checked_at = NULL, new_chapters = 0, check_failures = 0 WHERE id = ?').run(id);
      this.db.prepare('DELETE FROM sources WHERE book_id = ? AND url_key = ?').run(id, linkKey(preview.sourceUrl));
      return this.get(id);
    });
  }

  touched(id) {
    this.db.prepare('UPDATE books SET read_at = ? WHERE id = ?').run(Date.now(), id);
  }

  rememberChapter(id, chapter) {
    const book = this.get(id);
    if (!book || !chapter?.label || !address(chapter.url)) return;
    const chapters = seriesChapters(book.sourceUrl, [...book.chapters, chapter]);
    if (chapters.length === book.chapters.length) return;
    this.transaction(() => {
      this.db.prepare('UPDATE books SET chapters = ? WHERE id = ?').run(JSON.stringify(chapters), id);
      this.updateUnread(id, chapters);
      this.register(id, [chapter.url]);
    });
  }

  mergeChapterList(id, sourceUrl, entries, seriesUrl, catalogue) {
    return this.transaction(() => {
      const book = this.get(id);
      if (!book || book.sourceUrl !== sourceUrl) return null;
      const ownerOf = this.db.prepare('SELECT book_id FROM links WHERE url = ?');
      const owner = url => ownerOf.get(linkKey(url))?.book_id;
      if (seriesUrl && owner(seriesUrl) && owner(seriesUrl) !== id) return null;
      const available = seriesChapters(sourceUrl, entries).filter(chapter => {
        const precedent = owner(chapter.url);
        return !precedent || precedent === id;
      });
      const incoming = new Map(available.map(chapter => [linkKey(chapter.url), chapter]));
      const existing = book.chapters.map(chapter => {
        const verified = incoming.get(linkKey(chapter.url));
        return verified && chapter.label === comicRoute(chapter.url)?.chapter ? { ...chapter, label: verified.label } : chapter;
      });
      const chapters = sortChapters(seriesChapters(sourceUrl, [...existing, ...available]));
      const progress = book.progress;
      const tracked = progress && chapters.find(chapter => linkKey(chapter.url) === linkKey(progress.url));
      const nextProgress = tracked && progress.label === comicRoute(progress.url)?.chapter ? { ...progress, label: tracked.label } : progress;
      const status = catalogueState(catalogue?.chapterCount || book.catalogue?.total,
        catalogue ? catalogue.catalogueIncomplete : book.catalogue?.incomplete, chapters.length);
      const serialized = JSON.stringify(chapters);
      if (serialized !== JSON.stringify(book.chapters) || JSON.stringify(book.catalogue) !== JSON.stringify(status)) {
        this.db.prepare('UPDATE books SET chapters = ?, catalogue = ?, progress = ? WHERE id = ?')
          .run(serialized, JSON.stringify(status), JSON.stringify(nextProgress), id);
        this.updateUnread(id, chapters);
      }
      this.register(id, [seriesUrl, ...available.map(chapter => chapter.url)]);
      return this.get(id);
    });
  }

  saveProgress(id, chapter, position) {
    const row = this.db.prepare('SELECT progress FROM books WHERE id = ? AND deleted_at IS NULL').get(Number(id));
    if (!row) return false;
    const previous = JSON.parse(row.progress);
    const samePage = linkKey(previous?.url) === linkKey(chapter.url);
    const checkpoint = position ? { ...position, url: chapter.url } : samePage ? previous?.position : null;
    const progress = { label: chapter.label, url: chapter.url, position: checkpoint || null };
    const encoded = JSON.stringify(progress);
    if (row.progress === encoded) return false;
    this.transaction(() => {
      this.db.prepare('UPDATE books SET progress = ?, read_at = ? WHERE id = ?').run(encoded, Date.now(), id);
      if (!samePage) this.register(id, [chapter.url]);
    });
    return true;
  }

  setProblem(id, problem, checkedUrl) {
    const book = this.get(id);
    if (!book) return;
    if (book.problem?.kind === 'gone' && linkKey(book.problem.url) !== linkKey(checkedUrl)) return;
    this.db.prepare('UPDATE books SET problem = ? WHERE id = ?').run(problem ? JSON.stringify(problem) : null, id);
  }

  clearNew(id) {
    this.db.prepare('UPDATE books SET new_chapters = 0 WHERE id = ? AND new_chapters > 0').run(Number(id));
    return this.get(id);
  }

  recordCheck(id, sourceUrl, result, checkedAt = Date.now()) {
    return this.transaction(() => {
      const book = this.get(id);
      if (!book || book.sourceUrl !== sourceUrl || book.status !== 'following') return null;
      if (result.kind !== 'ok') {
        this.db.prepare('UPDATE books SET last_checked_at = ?, check_failures = min(check_failures + 1, 20) WHERE id = ?')
          .run(checkedAt, id);
        if (result.kind === 'gone') this.setProblem(id, { kind: 'gone', url: sourceUrl }, sourceUrl);
        return { added: 0, failed: true };
      }
      const oldEntries = sortChapters(book.chapters);
      const newest = linkKey(oldEntries.at(-1)?.url);
      const known = new Set(oldEntries.map(chapter => linkKey(chapter.url)));
      const updated = this.mergeChapterList(id, sourceUrl, result.chapters, result.sourceUrl, result);
      if (!updated) return null;
      const start = updated.chapters.findIndex(chapter => linkKey(chapter.url) === newest);
      const added = start < 0 ? 0 : updated.chapters.slice(start + 1).filter(chapter => !known.has(linkKey(chapter.url))).length;
      this.db.prepare('UPDATE books SET last_checked_at = ?, check_failures = 0, new_chapters = new_chapters + ? WHERE id = ?')
        .run(checkedAt, added, id);
      if (book.problem?.kind === 'gone' && linkKey(book.problem.url) === linkKey(sourceUrl)) this.setProblem(id, null, sourceUrl);
      return { added, failed: false };
    });
  }

  theme(value) {
    return this.setting('theme', ['light', 'dark'].includes(value) ? value : undefined, 'light');
  }

  sources(id) {
    return this.db.prepare('SELECT id, url, priority, last_ok_at AS lastOkAt, last_error AS lastError ' +
      'FROM sources WHERE book_id = ? ORDER BY priority, id').all(Number(id));
  }

  source(id, sourceId) {
    const row = this.db.prepare('SELECT id, url, chapters FROM sources WHERE book_id = ? AND id = ?').get(id, sourceId);
    return row && { ...row, chapters: JSON.parse(row.chapters) };
  }

  sourceForChapter(id, url) {
    const key = linkKey(url);
    if (!key) return null;
    return this.sources(id).map(item => this.source(id, item.id))
      .find(source => linkKey(source.url) === key || source.chapters.some(chapter => linkKey(chapter.url) === key)) || null;
  }

  addSource(id, url, chapters = []) {
    return this.transaction(() => {
      const book = this.get(id);
      url = address(url);
      if (!book || !url) throw new Error('Nguồn dự phòng không hợp lệ.');
      const key = linkKey(url);
      if (linkKey(book.sourceUrl) === key || book.sources.some(source => linkKey(source.url) === key)) {
        throw new Error('Nguồn này đã có trong truyện.');
      }
      if (this.linkOwners([url]).some(owner => owner.id !== id)) {
        throw new Error('Nguồn này thuộc một truyện khác.');
      }
      const priority = (book.sources.at(-1)?.priority || 0) + 1;
      this.db.prepare('INSERT INTO sources(book_id, url, url_key, priority, last_ok_at, chapters) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, url, key, priority, Date.now(), JSON.stringify(seriesChapters(url, chapters)));
      this.register(id, [url]);
      return this.get(id);
    });
  }

  removeSource(id, sourceId) {
    return this.transaction(() => {
      const source = this.source(id, sourceId);
      this.db.prepare('DELETE FROM sources WHERE book_id = ? AND id = ?').run(id, sourceId);
      if (source) this.db.prepare('DELETE FROM links WHERE book_id = ? AND url = ?').run(id, linkKey(source.url));
      return this.get(id);
    });
  }

  moveSource(id, sourceId, offset) {
    return this.transaction(() => {
      const sources = this.sources(id);
      const index = sources.findIndex(item => item.id === sourceId);
      const target = sources[index + offset];
      if (index < 0 || !target || ![-1, 1].includes(offset)) return this.get(id);
      const update = this.db.prepare('UPDATE sources SET priority = ? WHERE book_id = ? AND id = ?');
      update.run(target.priority, id, sourceId);
      update.run(sources[index].priority, id, target.id);
      return this.get(id);
    });
  }

  sourceResult(id, sourceId, kind, chapters) {
    if (kind === 'ok') {
      this.db.prepare('UPDATE sources SET last_ok_at = ?, last_error = NULL, chapters = ? WHERE book_id = ? AND id = ?')
        .run(Date.now(), JSON.stringify(chapters), id, sourceId);
    } else {
      this.db.prepare('UPDATE sources SET last_error = ? WHERE book_id = ? AND id = ?').run(kind, id, sourceId);
    }
  }

  readKeys(id) {
    return new Set(this.db.prepare('SELECT url_key FROM read_chapters WHERE book_id = ?').all(id).map(row => row.url_key));
  }

  updateUnread(id, chapters) {
    const keys = this.readKeys(id);
    const read = chapters.reduce((total, chapter) => total + Number(keys.has(linkKey(chapter.url))), 0);
    this.db.prepare('UPDATE books SET unread_count = ? WHERE id = ?').run(chapters.length - read, id);
  }

  markRead(id, urls, read = true, origin = 'reading') {
    const book = this.get(id);
    if (!book) return false;
    return this.transaction(() => {
      const statement = this.db.prepare(read ? `INSERT INTO read_chapters(book_id, url_key, read_at, origin) VALUES (?, ?, ?, ?)
        ON CONFLICT(book_id, url_key) DO UPDATE SET read_at = excluded.read_at, origin = excluded.origin
        WHERE read_chapters.origin = 'manual' AND excluded.origin = 'reading'` :
        'DELETE FROM read_chapters WHERE book_id = ? AND url_key = ?');
      let changed = 0;
      const now = Date.now();
      for (const key of new Set(urls.map(linkKey).filter(Boolean))) {
        changed += (read ? statement.run(id, key, now, origin) : statement.run(id, key)).changes;
      }
      if (changed) this.updateUnread(id, book.chapters);
      return changed > 0;
    });
  }

  exportReadChapters(id) {
    return this.db.prepare('SELECT url_key AS url, read_at AS readAt, origin FROM read_chapters WHERE book_id = ? ORDER BY read_at, url_key').all(id);
  }

  importReadChapters(id, records) {
    const insert = this.db.prepare(`INSERT INTO read_chapters(book_id, url_key, read_at, origin) VALUES (?, ?, ?, ?)
      ON CONFLICT(book_id, url_key) DO UPDATE SET origin = excluded.origin,
        read_at = CASE WHEN read_chapters.origin = excluded.origin THEN min(read_chapters.read_at, excluded.read_at) ELSE excluded.read_at END
      WHERE read_chapters.origin = excluded.origin OR excluded.origin = 'reading'`);
    for (const row of records) {
      const key = linkKey(row?.url);
      const origin = row?.origin ?? 'reading';
      if (key && ['reading', 'manual'].includes(origin) && Number.isSafeInteger(row.readAt) &&
          row.readAt > 0 && row.readAt <= Date.now() + 86400000) insert.run(id, key, row.readAt, origin);
    }
    this.updateUnread(id, this.get(id).chapters);
  }

  readerOverride(id, value) {
    if (value !== undefined) {
      this.db.prepare('UPDATE books SET reader_settings = ? WHERE id = ? AND deleted_at IS NULL')
        .run(value ? JSON.stringify(value) : null, id);
    }
    const row = this.db.prepare('SELECT reader_settings FROM books WHERE id = ? AND deleted_at IS NULL').get(id);
    return row?.reader_settings ? JSON.parse(row.reader_settings) : null;
  }

  setting(key, value, fallback) {
    if (value !== undefined) {
      this.db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
    }
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return key === 'theme' && row.value === 'dark' ? 'dark' : fallback; }
  }
}

module.exports = { Library, bookStatuses, undoDuration };
