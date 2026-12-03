const { linkKey } = require('./model');

const day = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const shift = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')].join('-');

class ReadingClock {
  constructor(library, log) {
    this.library = library;
    this.log = log;
  }

  sample(bookId, url, y, visible, now = Date.now()) {
    if (!visible) {
      this.pause();
      return;
    }
    const urlKey = linkKey(url);
    if (!urlKey || !Number.isFinite(y)) return;
    const date = dateKey(new Date(now));
    if (this.current?.bookId !== bookId || this.current.urlKey !== urlKey || this.current.date !== date) {
      this.stop();
      this.current = { bookId, urlKey, date, y, sampledAt: now, scrolledAt: null, startedAt: null, pending: 0 };
      return;
    }
    const current = this.current;
    const elapsed = now - (current.sampledAt ?? now);
    if (current.scrolledAt !== null && now - current.scrolledAt <= 120000) {
      current.pending += Math.max(0, Math.min(elapsed, 2000));
    } else if (current.scrolledAt !== null) {
      this.persist();
      current.scrolledAt = null;
      current.startedAt = null;
      current.rowId = null;
      current.pending = 0;
    }
    if (y !== current.y) {
      current.scrolledAt = now;
      current.startedAt ??= now;
    }
    current.y = y;
    current.sampledAt = now;
    if (current.pending >= 10000) this.persist();
  }

  persist() {
    const current = this.current;
    if (!current || current.pending < 1000) return;
    const seconds = Math.floor(current.pending / 1000);
    try {
      if (!current.rowId) {
        current.rowId = Number(this.library.db.prepare('INSERT INTO reading_sessions(book_id, url_key, started_at, seconds) VALUES (?, ?, ?, ?)')
          .run(current.bookId, current.urlKey, current.startedAt, seconds).lastInsertRowid);
      } else {
        this.library.db.prepare('UPDATE reading_sessions SET seconds = seconds + ? WHERE id = ?').run(seconds, current.rowId);
      }
      current.pending -= seconds * 1000;
    } catch (error) {
      this.log?.warn('Không lưu được phiên đọc', { error });
    }
  }

  pause() {
    this.persist();
    if (this.current) this.current.sampledAt = null;
  }

  stop() {
    this.persist();
    this.current = null;
  }
}

function readingStatistics(library, now = Date.now()) {
  const today = day(new Date(now));
  const offset = (today.getDay() + 6) % 7;
  const monday = shift(today, -offset);
  const weeks = Array.from({ length: 12 }, (_, index) => {
    const start = shift(monday, (index - 11) * 7);
    return { start: start.getTime(), label: start.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), chapters: 0 };
  });
  const records = library.db.prepare('SELECT read_chapters.read_at FROM read_chapters JOIN books ON books.id = read_chapters.book_id ' +
    "WHERE read_chapters.origin = 'reading' AND read_chapters.read_at BETWEEN ? AND ? AND books.deleted_at IS NULL").all(weeks[0].start, now);
  for (const { read_at: readAt } of records) weeks.findLast(week => week.start <= readAt).chapters += 1;
  const top = library.db.prepare('SELECT books.id, books.title, sum(reading_sessions.seconds) AS seconds FROM reading_sessions ' +
    'JOIN books ON books.id = reading_sessions.book_id WHERE books.deleted_at IS NULL GROUP BY books.id ORDER BY seconds DESC, books.id LIMIT 5').all();
  const total = library.db.prepare('SELECT coalesce(sum(reading_sessions.seconds), 0) AS seconds FROM reading_sessions ' +
    'JOIN books ON books.id = reading_sessions.book_id WHERE books.deleted_at IS NULL').get();
  const dates = new Set(library.db.prepare("SELECT DISTINCT date(started_at / 1000, 'unixepoch', 'localtime') AS day " +
    'FROM reading_sessions JOIN books ON books.id = reading_sessions.book_id WHERE books.deleted_at IS NULL').all().map(row => row.day));
  let cursor = dates.has(dateKey(today)) ? today : shift(today, -1);
  let streak = 0;
  while (dates.has(dateKey(cursor))) {
    streak += 1;
    cursor = shift(cursor, -1);
  }
  return { weeks, top, seconds: total.seconds, streak };
}

module.exports = { ReadingClock, readingStatistics };
