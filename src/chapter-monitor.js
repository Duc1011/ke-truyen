const hour = 60 * 60 * 1000;
const updateIntervals = [0, 3, 6, 12];

function updatePreferences(library) {
  return {
    intervalHours: library.setting('updateInterval', undefined, 6),
    notifications: library.setting('updateNotifications', undefined, true),
    tray: library.setting('closeToTray', undefined, false),
    startup: library.setting('startWithWindows', undefined, false),
  };
}

class ChapterMonitor {
  constructor(library, { scan, reading, publish, log, automatic }) {
    this.library = library;
    this.scan = scan;
    this.reading = reading;
    this.publish = publish;
    this.log = log;
    this.automatic = automatic;
  }

  schedule(delay = updatePreferences(this.library).intervalHours * hour) {
    clearTimeout(this.timer);
    const generation = (this.generation || 0) + 1;
    this.generation = generation;
    if (!this.automatic || !updatePreferences(this.library).intervalHours) return;
    this.timer = setTimeout(() => {
      void this.run().catch(error => this.log.warn('Không kiểm tra được cập nhật', { error })).finally(() => {
        if (generation === this.generation) this.schedule();
      });
    }, delay);
    this.timer.unref();
  }

  pause() {
    if (!this.controller) return;
    this.deferred = true;
    this.controller.abort();
  }

  resume() {
    if (!this.deferred || this.reading()) return;
    this.deferred = false;
    this.schedule(1000);
  }

  run(manual = false) {
    if (this.running) return this.running;
    if (this.reading()) {
      this.deferred = true;
      return Promise.resolve({ checked: 0, updated: 0, failed: 0, paused: true });
    }
    const controller = new AbortController();
    this.controller = controller;
    this.running = this.check(manual, controller.signal).finally(() => {
      this.controller = null;
      this.running = null;
    });
    return this.running;
  }

  async check(manual, signal) {
    const prefs = updatePreferences(this.library);
    const now = Date.now();
    const updated = [];
    let checked = 0;
    let failed = 0;
    const books = this.library.summary().filter(book => book.status === 'following' && book.sourceUrl.startsWith('http'));
    for (const book of books) {
      const pauseFor = Math.min(72, (prefs.intervalHours || 6) * 2 ** Math.min(5, book.checkFailures)) * hour;
      if (!manual && now - (book.lastCheckedAt || 0) < pauseFor) continue;
      if (signal.aborted || this.reading()) { this.deferred = true; break; }
      let entry;
      try { entry = await this.scan(book, signal); }
      catch (error) {
        if (signal.aborted) break;
        this.log.warn('Không kiểm tra được nguồn truyện', { url: book.sourceUrl, error });
        entry = { kind: 'error' };
      }
      if (signal.aborted || this.reading()) { this.deferred = true; break; }
      const result = this.library.recordCheck(book.id, book.sourceUrl, entry);
      if (!result) continue;
      checked += 1;
      failed += Number(result.failed);
      if (result.added) updated.push(book.id);
    }
    if (checked) this.publish(updated, this.library.summary());
    return { checked, updated: updated.length, failed, paused: Boolean(signal.aborted) };
  }
}

module.exports = { ChapterMonitor, updatePreferences, updateIntervals };
