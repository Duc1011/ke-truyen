const { DatabaseSync } = require('node:sqlite');
const { address, linkKey, chapterMatch, chaptersOf, shortText } = require('./model');

class Library {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS books (
        id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL,
        description TEXT NOT NULL, cover_url TEXT NOT NULL, cover BLOB,
        source_url TEXT NOT NULL, chapters TEXT NOT NULL, progress TEXT,
        problem TEXT, created_at INTEGER NOT NULL, read_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS links (
        url TEXT PRIMARY KEY, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  }

  transaction(edit) {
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
    const row = this.db.prepare(`SELECT id, title, author, description, cover_url AS coverUrl,
      cover IS NOT NULL AS hasCover, source_url AS sourceUrl, chapters, progress, problem,
      created_at AS createdAt, read_at AS readAt FROM books WHERE id = ?`).get(Number(id));
    if (!row) return null;
    return { ...row, chapters: JSON.parse(row.chapters), progress: JSON.parse(row.progress), problem: JSON.parse(row.problem) };
  }

  list() {
    return this.db.prepare('SELECT id FROM books ORDER BY COALESCE(read_at, created_at) DESC, id DESC').all()
      .map(({ id }) => this.get(id));
  }

  find(values) {
    const get = this.db.prepare('SELECT book_id FROM links WHERE url = ?');
    for (const value of values) {
      const match = get.get(linkKey(value));
      if (match) return this.get(match.book_id);
    }
    return null;
  }

  register(id, values) {
    const insert = this.db.prepare('INSERT OR IGNORE INTO links(url, book_id) VALUES (?, ?)');
    for (const url of new Set(values.map(linkKey).filter(Boolean))) insert.run(url, id);
  }

  create(details, preview, cover) {
    const title = shortText(details.title);
    if (!title) throw new Error('Hãy nhập tên truyện trước khi lưu.');
    const chapters = chaptersOf(preview.chapters);
    const urls = [preview.input, preview.url, preview.sourceUrl, ...chapters.map(chapter => chapter.url)];
    return this.transaction(() => {
      const found = this.find(urls);
      if (found) return { book: found, duplicate: true };
      const id = Number(this.db.prepare(`INSERT INTO books
        (title, author, description, cover_url, cover, source_url, chapters, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(title, shortText(details.author),
        shortText(details.description, 4000), address(details.coverUrl), cover,
        preview.sourceUrl, JSON.stringify(chapters), Date.now()).lastInsertRowid);
      this.register(id, urls);
      const opened = chapters.find(chapter => preview.chapter && linkKey(chapter.url) === linkKey(preview.url));
      if (opened) {
        const progress = { ...opened, position: null };
        this.db.prepare('UPDATE books SET progress = ?, read_at = ? WHERE id = ?')
          .run(JSON.stringify(progress), Date.now(), id);
      }
      return { book: this.get(id) };
    });
  }

  edit(id, details, cover) {
    const title = shortText(details.title);
    if (!title) throw new Error('Hãy nhập tên truyện trước khi lưu.');
    this.db.prepare('UPDATE books SET title = ?, author = ?, description = ?, cover_url = ?, cover = ? WHERE id = ?')
      .run(title, shortText(details.author), shortText(details.description, 4000), address(details.coverUrl), cover, id);
    return this.get(id);
  }

  getCover(id) {
    return this.db.prepare('SELECT cover FROM books WHERE id = ?').get(Number(id))?.cover || null;
  }

  replace(id, preview) {
    return this.transaction(() => {
      const book = this.get(id);
      const chapters = chaptersOf(preview.chapters);
      const urls = [preview.input, preview.url, preview.sourceUrl, ...chapters.map(chapter => chapter.url)];
      const conflict = urls.some(url => {
        const found = this.find([url]);
        return found && found.id !== id;
      });
      if (conflict) throw new Error('Link mới đang thuộc một truyện khác trong thư viện.');
      let progress = book.progress;
      if (progress) {
        const match = chapterMatch(progress, chapters);
        progress = { ...progress, url: match?.url || null };
      }
      this.db.prepare('UPDATE books SET source_url = ?, chapters = ?, progress = ?, problem = NULL WHERE id = ?')
        .run(preview.sourceUrl, JSON.stringify(chapters), JSON.stringify(progress), id);
      this.register(id, urls);
      return this.get(id);
    });
  }

  touched(id) {
    this.db.prepare('UPDATE books SET read_at = ? WHERE id = ?').run(Date.now(), id);
  }

  rememberChapter(id, chapter) {
    const book = this.get(id);
    if (!book || !chapter?.label || !address(chapter.url)) return;
    const chapters = chaptersOf([...book.chapters, chapter]);
    if (chapters.length === book.chapters.length) return;
    this.transaction(() => {
      this.db.prepare('UPDATE books SET chapters = ? WHERE id = ?').run(JSON.stringify(chapters), id);
      this.register(id, [chapter.url]);
    });
  }

  saveProgress(id, chapter, position) {
    const book = this.get(id);
    if (!book) return;
    const samePage = linkKey(book.progress?.url) === linkKey(chapter.url);
    const checkpoint = position ? { ...position, url: chapter.url } : samePage ? book.progress?.position : null;
    const progress = { label: chapter.label, url: chapter.url, position: checkpoint || null };
    if (JSON.stringify(book.progress) === JSON.stringify(progress)) return;
    this.transaction(() => {
      this.db.prepare('UPDATE books SET progress = ?, read_at = ? WHERE id = ?').run(JSON.stringify(progress), Date.now(), id);
      this.register(id, [chapter.url]);
    });
  }

  setProblem(id, problem, checkedUrl) {
    const book = this.get(id);
    if (!book) return;
    if (book.problem?.kind === 'gone' && linkKey(book.problem.url) !== linkKey(checkedUrl)) return;
    this.db.prepare('UPDATE books SET problem = ? WHERE id = ?').run(problem ? JSON.stringify(problem) : null, id);
  }

  theme(value) {
    if (['light', 'dark'].includes(value)) {
      this.db.prepare("INSERT INTO settings(key, value) VALUES ('theme', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(value);
    }
    return this.db.prepare("SELECT value FROM settings WHERE key = 'theme'").get()?.value || 'light';
  }
}

module.exports = { Library };
