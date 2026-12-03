const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { chaptersBefore, linkKey } = require('./model');

const migrations = [
  library => {
    const { db } = library;
    db.exec(`
      CREATE TABLE IF NOT EXISTS books (
        id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL,
        description TEXT NOT NULL, cover_url TEXT NOT NULL, cover BLOB,
        source_url TEXT NOT NULL, chapters TEXT NOT NULL, progress TEXT,
        problem TEXT, created_at INTEGER NOT NULL, read_at INTEGER, catalogue TEXT
      );
      CREATE TABLE IF NOT EXISTS links (
        url TEXT PRIMARY KEY, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    if (!db.prepare('PRAGMA table_info(books)').all().some(column => column.name === 'catalogue')) {
      db.exec('ALTER TABLE books ADD COLUMN catalogue TEXT');
    }
    library.pruneForeignChapters();
  },
  ({ db }) => {
    db.exec(`
      ALTER TABLE books ADD COLUMN cover_updated_at INTEGER NOT NULL DEFAULT 0;
      UPDATE books SET cover_updated_at = created_at WHERE cover IS NOT NULL;
    `);
  },
  ({ db }) => {
    db.exec(`
      ALTER TABLE books ADD COLUMN deleted_at INTEGER;
      ALTER TABLE books ADD COLUMN status TEXT NOT NULL DEFAULT 'following'
        CHECK(status IN ('following', 'plan', 'completed', 'dropped'));
      ALTER TABLE books ADD COLUMN note TEXT NOT NULL DEFAULT '';
      ALTER TABLE books ADD COLUMN rating INTEGER CHECK(rating BETWEEN 1 AND 5);
      CREATE TABLE sources (
        id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        url TEXT NOT NULL, url_key TEXT NOT NULL UNIQUE, priority INTEGER NOT NULL,
        last_ok_at INTEGER, last_error TEXT, chapters TEXT NOT NULL DEFAULT '[]'
      );
      CREATE INDEX sources_book_priority ON sources(book_id, priority);
    `);
  },
  ({ db }) => {
    db.exec(`
      ALTER TABLE books ADD COLUMN unread_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE books ADD COLUMN reader_settings TEXT;
      UPDATE books SET unread_count = json_array_length(chapters);
      CREATE TABLE read_chapters (
        book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        url_key TEXT NOT NULL, read_at INTEGER NOT NULL, PRIMARY KEY(book_id, url_key)
      );
      CREATE INDEX read_chapters_date ON read_chapters(read_at);
    `);
  },
  ({ db }) => {
    db.exec(`
      ALTER TABLE books ADD COLUMN last_checked_at INTEGER;
      ALTER TABLE books ADD COLUMN new_chapters INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE books ADD COLUMN check_failures INTEGER NOT NULL DEFAULT 0;
    `);
  },
  ({ db }) => {
    db.exec(`
      CREATE TABLE reading_sessions (
        id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        url_key TEXT NOT NULL, started_at INTEGER NOT NULL, seconds INTEGER NOT NULL CHECK(seconds > 0)
      );
      CREATE INDEX reading_sessions_date ON reading_sessions(started_at);
      CREATE INDEX reading_sessions_book ON reading_sessions(book_id);
    `);
  },
  library => {
    const { db } = library;
    db.exec("ALTER TABLE read_chapters ADD COLUMN origin TEXT NOT NULL DEFAULT 'reading' CHECK(origin IN ('reading', 'manual'))");
    const insert = db.prepare("INSERT OR IGNORE INTO read_chapters(book_id, url_key, read_at, origin) VALUES (?, ?, ?, 'manual')");
    for (const row of db.prepare('SELECT id, chapters, progress, read_at, created_at FROM books').all()) {
      const chapters = JSON.parse(row.chapters);
      const previous = chaptersBefore(chapters, JSON.parse(row.progress));
      for (const chapter of previous) insert.run(row.id, linkKey(chapter.url), row.read_at || row.created_at);
      library.updateUnread(row.id, chapters);
    }
  },
];

function backup(db, file, version) {
  const directory = path.dirname(file);
  const name = path.basename(file, '.sqlite');
  const destination = path.join(directory, name + '.backup-v' + version + '.sqlite');
  const temporary = destination + '.' + randomUUID();
  try {
    db.prepare('VACUUM INTO ?').run(temporary);
    fs.renameSync(temporary, destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  const prefix = name + '.backup-v';
  const backups = fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.startsWith(prefix) && /^\d+\.sqlite$/.test(entry.name.slice(prefix.length)))
    .map(entry => ({ name: entry.name, version: Number.parseInt(entry.name.slice(prefix.length), 10) }))
    .sort((left, right) => right.version - left.version);
  for (const entry of backups.slice(3)) fs.unlinkSync(path.join(directory, entry.name));
}

function migrate(library, file, log) {
  const { db } = library;
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > migrations.length) throw new Error('Thư viện thuộc phiên bản Kệ Truyện mới hơn.');
  if (version === migrations.length) return;
  const existing = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'books'").get();
  if (file !== ':memory:' && existing) backup(db, file, version);
  for (let index = version; index < migrations.length; index += 1) {
    library.transaction(() => {
      migrations[index](library);
      db.exec('PRAGMA user_version = ' + (index + 1));
    });
    log?.info('Cập nhật cơ sở dữ liệu lên phiên bản ' + (index + 1));
  }
}

module.exports = { migrate };
