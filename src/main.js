const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, Notification, protocol, session, shell, Tray } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Library, undoDuration } = require('./library');
const { BrowserPage, fetchCover, decodeCover, coverMime } = require('./browser');
const { DEMO_URL, address, chaptersBefore, chapterMatch, chaptersOf, linkKey, seriesChapters, shortText, sortChapters } = require('./model');
const { demoPage } = require('./demo');
const { isAdRequest } = require('./reader-format');
const { completeCatalogue } = require('./chapter-catalog');
const { logger } = require('./logger');
const { exportLibrary, importLibrary, librarySorts, shelfFilters } = require('./library-transfer');
const { defaultReader, readerValues, readerCSS, editFocused, scrollReader, shortcutFor } = require('./reader-controls');
const { ChapterMonitor, updatePreferences, updateIntervals } = require('./chapter-monitor');
const { bookmarklet, httpLink, protocolLink, bookmarkLinks, uniqueLinks } = require('./quick-add');
const { ReadingClock, readingStatistics } = require('./reading-stats');

const testing = process.env.KE_TRUYEN_TEST === '1' && !app.isPackaged;
const testNetwork = testing ? require('../test/network') : null;
const windowsAppId = process.platform === 'win32' && !testing ? 'Duc1011.KeTruyen' : null;
app.setName('Kệ Truyện');
if (windowsAppId) app.setAppUserModelId(windowsAppId);
if (testing && process.env.KE_TRUYEN_TEST_DATA) app.setPath('userData', process.env.KE_TRUYEN_TEST_DATA);
protocol.registerSchemesAsPrivileged([
  { scheme: 'ke-truyen-mau', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'ke-truyen-cover', privileges: { standard: true, secure: true } },
]);

let window;
let library;
let webSession;
let active;
let leaving = false;
let surface;
let log;
let monitor;
let tray;
let readingClock;
let quitting = false;
let rendererReady = false;
let pendingProtocol = process.argv.map(protocolLink).find(Boolean) || '';
let importingBookmarks = false;
let positionWrites = 0;
const catalogueContents = new Set();
const notifications = new Set();
const skippedClipboard = new Set();

function send(event, value) {
  if (window && !window.isDestroyed()) window.webContents.send('app:update', event, value);
}

function digestLink(url) {
  return createHash('sha256').update(linkKey(url)).digest('hex');
}

function suggestClipboard(text) {
  if (!rendererReady || !library.setting('clipboardSuggestions', undefined, true)) return;
  const url = httpLink(text ?? clipboard.readText());
  if (url && !skippedClipboard.has(digestLink(url)) && !library.hasLink(url)) send('clipboard-link', url);
}

function openProtocol(args) {
  const url = args.map(protocolLink).find(Boolean);
  if (!url) return;
  if (rendererReady) send('protocol-link', url);
  else pendingProtocol = url;
}

function sizeBrowser() {
  if (!active?.page || !window || window.isDestroyed()) return;
  if (!surface) {
    active.page.view.setVisible(false);
    return;
  }
  const [width, height] = window.getContentSize();
  const x = Math.min(width, Math.max(0, surface.x));
  const y = Math.min(height, Math.max(0, surface.y));
  active.page.view.setBounds({ x, y, width: Math.min(width - x, surface.width), height: Math.min(height - y, surface.height) });
  active.page.view.setVisible(surface.width > 0 && surface.height > 0);
}

function detach() {
  const current = active;
  active = undefined;
  if (!current) return;
  if (current.mode === 'read') readingClock?.stop();
  stopPrefetch(current);
  window.contentView.removeChildView(current.page.view);
  current.page.close();
}

function showBrowser(state, onResult, onStart) {
  state.page = new BrowserPage(webSession, onResult, onStart, true, log);
  active = state;
  window.contentView.addChildView(state.page.view);
  sizeBrowser();
}

function sameUrl(left, right) {
  return Boolean(left && right && linkKey(left) === linkKey(right));
}

function sameSite(left, right) {
  const a = new URL(left);
  const b = new URL(right);
  return a.protocol === b.protocol && a.host === b.host;
}

async function lookupSession(operation, signal) {
  let browser;
  let browserId;
  const abort = () => browser?.close();
  const scan = async (url, timeout) => {
    if (signal?.aborted) return { kind: 'cancelled' };
    if (!browser) {
      browser = new BrowserPage(webSession, undefined, undefined, false, log);
      browserId = browser.web.id;
      catalogueContents.add(browserId);
      if (testNetwork) await testNetwork.prepare(browser.web);
    }
    if (signal?.aborted) return { kind: 'cancelled' };
    const result = await browser.load(url, timeout);
    if (result.kind !== 'ok' && result.kind !== 'cancelled') log?.warn('Không quét được trang: ' + result.kind, { url });
    return result;
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    return await operation(scan);
  } finally {
    signal?.removeEventListener('abort', abort);
    if (browser) {
      catalogueContents.delete(browserId);
      browser.close();
    }
  }
}

function lookup(url) {
  return lookupSession(scan => scan(url));
}

async function gatherChapterList(series, reader, isCurrent, scan) {
  const catalogue = await completeCatalogue(series, scan, isCurrent);
  if (catalogue.kind !== 'ok') return catalogue;
  const usable = chapter => chapter?.kind === 'ok' && chapter.hasChapterPicker && chapter.chapters.length > 1 &&
    sameUrl(chapter.sourceUrl, catalogue.sourceUrl);
  let chapters = seriesChapters(catalogue.sourceUrl,
    [...catalogue.chapters, ...(usable(reader) ? reader.chapters : [])]);
  const first = catalogue.firstChapter || chapters[0]?.url;
  if (isCurrent() && first && !usable(reader) && (catalogue.chapterCount > chapters.length ||
      (catalogue.firstChapter && !catalogue.chapterCount && chapters.length < 3))) {
    const chapter = await scan(first, 8000);
    if (usable(chapter)) chapters = seriesChapters(catalogue.sourceUrl, [...chapters, ...chapter.chapters]);
  }
  return { ...catalogue, chapters: sortChapters(chapters),
    catalogueIncomplete: catalogue.chapterCount ? catalogue.chapterCount > chapters.length : catalogue.catalogueIncomplete };
}

async function cacheCover(url, referrer) {
  if (url === 'ke-truyen-mau://thu-vien/bia.webp') {
    const bytes = await fs.promises.readFile(path.join(__dirname, 'ui', 'assets', 'bia-mau.webp'));
    return decodeCover(window.webContents, { bytes, type: 'image/webp' }, log);
  }
  return decodeCover(window.webContents, await fetchCover(webSession, url, referrer, log), log);
}

function writeCheckpoint(state) {
  const pending = state.pendingPosition;
  if (!pending || pending.snapshot === state.lastPosition) return;
  try {
    if (library.saveProgress(state.id, pending.chapter, pending.position)) {
      if (testing) positionWrites += 1;
      send('position', pending.position);
    }
    state.lastPosition = pending.snapshot;
  } catch (error) {
    log?.warn('Không lưu được vị trí đọc', { url: pending.chapter.url, error });
  }
}

async function flushReader(state = active, force = true) {
  if (state?.mode !== 'read' || !state.chapter || state.restoring || !state.page.ready) return;
  const chapter = state.chapter;
  const serial = state.page.serial;
  try {
    const sampled = await state.page.position();
    if (active !== state || chapter !== state.chapter || serial !== state.page.serial ||
        !sameUrl(state.page.web.getURL(), chapter.url) || !sampled) return;
    const { viewport, autoScrolling, pendingImages, ...position } = sampled;
    readingClock?.sample(state.id, chapter.url, position.y, window.isFocused() && window.isVisible() &&
      !window.isMinimized() && Boolean(surface?.height));
    const next = assessReader(state, position, viewport, autoScrolling, pendingImages);
    const moved = position.y > 0 || state.lastY > 0;
    state.lastY = position.y;
    if (!moved) return next;
    const snapshot = JSON.stringify(position);
    const now = Date.now();
    if (state.pendingPosition?.snapshot !== snapshot) state.pendingPosition = { snapshot, position, chapter, time: now };
    if (force || now - state.pendingPosition.time >= 1000) writeCheckpoint(state);
    return next;
  } catch (error) {
    if (active === state && serial === state.page.serial && !state.page.web.isDestroyed()) {
      log?.warn('Không lấy được vị trí đọc', { url: chapter.url, error });
      if (force) writeCheckpoint(state);
    }
  }
}

async function leaveBrowser() {
  await flushReader();
  detach();
  if (window.isFullScreen()) window.setFullScreen(false);
  surface = null;
  monitor?.resume();
}

function readerPreferences(id) {
  const global = { ...defaultReader, ...readerValues(library.setting('reader')) };
  const local = library.readerOverride(id);
  return { global, values: { ...global, ...readerValues(local) }, override: Boolean(local) };
}

async function applyReaderStyle(state) {
  const web = state.page.web;
  const revision = (state.styleRevision || 0) + 1;
  state.styleRevision = revision;
  const serial = state.page.serial;
  const old = state.cssKey;
  state.cssKey = null;
  try {
    if (old) await web.removeInsertedCSS(old).catch(() => {});
    if (active !== state || web.isDestroyed() || state.styleRevision !== revision || state.page.serial !== serial) return;
    web.setZoomFactor(state.prefs.zoom);
    const css = readerCSS(state.prefs);
    if (!css) return;
    const key = await web.insertCSS(css, { cssOrigin: 'user' });
    if (!web.isDestroyed()) {
      if (active === state && state.styleRevision === revision && state.page.serial === serial) state.cssKey = key;
      else await web.removeInsertedCSS(key).catch(() => {});
    }
  } catch (error) {
    if (active === state && !web.isDestroyed()) log?.warn('Không áp dụng được thiết lập đọc', { error });
  }
}

function stopPrefetch(state) {
  if (!state.prefetchPage) return;
  clearTimeout(state.prefetchTimer);
  state.prefetchPage.close();
  state.prefetchPage = null;
}

function prefetchNext(state) {
  if (!state.prefs.prefetch || !state.nextChapter || state.prefetched === state.nextChapter.url) return;
  stopPrefetch(state);
  const page = new BrowserPage(webSession, undefined, undefined, false, log);
  const url = state.nextChapter.url;
  state.prefetchPage = page;
  state.prefetched = url;
  page.timeout = 60000;
  state.prefetchTimer = setTimeout(() => stopPrefetch(state), 60000);
  void page.web.loadURL(url).catch(() => {
    if (active === state && state.prefetchPage === page && !page.web.isDestroyed()) log?.warn('Không tải trước được chương', { url });
  }).finally(() => { if (state.prefetchPage === page) stopPrefetch(state); });
}

function recordCurrentChapter(state) {
  if (!state.chapter || state.markedCurrent) return;
  const book = library.get(state.id);
  if (!book) return;
  const target = state.backup ? chapterMatch(state.chapter, book.chapters)?.url || state.chapter.url : state.chapter.url;
  state.markedCurrent = true;
  if (library.markRead(state.id, [target], true, 'reading')) {
    const updated = library.get(state.id);
    send('chapter-read', { id: updated.id, unreadCount: updated.unreadCount, readIndexes: updated.readIndexes });
  }
}

function readingPageStable(state, range, pendingImages) {
  if (pendingImages) {
    state.rangeSample = null;
    return false;
  }
  const now = performance.now();
  const baseline = state.rangeSample;
  if (!baseline || Math.abs(range - baseline.range) > baseline.range * 0.01) {
    state.rangeSample = { range, since: now, matches: 0 };
    return false;
  }
  baseline.matches += 1;
  return baseline.matches >= 2 && now - baseline.since >= 1800;
}

function assessReader(state, position, viewport, autoScrolling, pendingImages) {
  if (state.autoScrolling !== autoScrolling) {
    state.autoScrolling = autoScrolling;
    send('auto-scroll', autoScrolling);
  }
  const ratio = position.range > 0 ? position.y / position.range : 0;
  if (ratio >= 0.3) prefetchNext(state);
  const stable = readingPageStable(state, position.range, pendingImages);
  if (stable && ratio >= 0.9) recordCurrentChapter(state);
  const next = stable && state.nextChapter && position.range > 0 && position.range - position.y < viewport ? state.nextChapter : null;
  if (state.offeredNext !== next?.url) {
    state.offeredNext = next?.url;
    send('reader-end', next);
  }
  return next;
}

function pointerReader(event, mouse) {
  const state = active;
  if (state?.mode !== 'read' || !window.isFullScreen() || mouse.type !== 'mouseMove') return;
  const showControls = mouse.y <= 14;
  if (state.chromeVisible === showControls) return;
  state.chromeVisible = showControls;
  send('reader-fullscreen', { active: true, controls: showControls });
}

async function handleShortcut(web, event, input, fromPage) {
  const action = shortcutFor(input);
  const state = active;
  if (!action || (state?.mode !== 'read' && action !== 'paste-link')) return;
  if (!['previous', 'next'].includes(action)) event.preventDefault();
  try {
    const editing = fromPage ? await state.page.run(editFocused) :
      await web.executeJavaScript('(' + editFocused.toString() + ')()');
    if (!editing && state === active) send('reader-shortcut', action);
  } catch (error) {
    if (state === active && !web.isDestroyed()) log?.warn('Không áp dụng được phím tắt', { error });
  }
}

function readResult(state, result) {
  if (active !== state) return;
  let book = library.get(state.id);
  if (!book) return;
  book = readerBook(state, book);
  const sourceUrl = state.backup?.url || book.sourceUrl;
  const known = book.chapters.find(item => sameUrl(item.url, result.url) || sameUrl(item.url, result.requested));
  const expected = sameUrl(result.requested, state.target) || sameUrl(sourceUrl, result.requested) ||
    sameUrl(book.progress?.url, result.requested) || Boolean(known);
  if (result.kind !== 'ok') {
    const problem = { kind: result.kind, url: result.requested || state.target };
    if (expected && state.backup) library.sourceResult(state.id, state.backup.id, problem.kind);
    else if (expected) library.setProblem(state.id, problem, problem.url);
    state.problem = problem;
    state.currentUrl = address(result.url) || state.target;
    sendReader(state, result.requested, { problem, chapter: '', loading: false });
    return;
  }
  if (expected && !state.backup) library.setProblem(state.id, null, result.requested);
  state.problem = null;
  state.currentUrl = result.url;
  if (!state.backup && expected && sameSite(book.sourceUrl, result.sourceUrl)) {
    if (!result.reading && sameUrl(book.sourceUrl, result.requested)) {
      if (result.chapters.length) book = library.mergeChapterList(book.id, book.sourceUrl, result.chapters, result.sourceUrl, result) || book;
      if (result.nextPage) void refreshChapterList(book, () => active === state, result).then(refreshed => {
        if (refreshed && active === state) sendChapterList(state, refreshed);
      }).catch(error => log?.warn('Không cập nhật được danh sách chương', { url: result.url, error }));
    } else if (result.reading) {
      const matchesSavedSource = sameUrl(book.sourceUrl, result.sourceUrl) ||
        sameUrl(book.sourceUrl, result.requested) || library.find([result.sourceUrl])?.id === book.id;
      if (matchesSavedSource && result.hasChapterPicker && result.chapters.length > 1) {
        const chapters = result.chapters.filter(chapter => sameSite(result.sourceUrl, chapter.url));
        book = library.mergeChapterList(book.id, book.sourceUrl, chapters, result.sourceUrl) || book;
      } else if (matchesSavedSource && (book.chapters.length <= 1 || book.catalogue?.incomplete) && !sameUrl(result.sourceUrl, result.url)) {
        void completeChapterList(state, book, result).catch(error =>
          log?.warn('Không bổ sung được danh sách chương', { url: result.url, error }));
      }
    }
  }
  let label = book.chapters.find(item => sameUrl(item.url, result.url) || sameUrl(item.url, result.requested))?.label ||
    (sameUrl(result.sourceUrl, sourceUrl) || (state.backup && expected && result.reading && sameSite(sourceUrl, result.url)) ? result.chapter : '');
  if (sameUrl(book.progress?.url, result.url)) label = book.progress.label;
  if (state.assigned && sameUrl(state.target, result.requested) &&
      (sameUrl(state.target, result.url) || result.reading)) label = state.assigned;
  if (label) {
    state.chapter = { label, url: result.url };
    state.lastY = 0;
    const saved = book.progress?.position;
    state.restoring = Boolean(saved && sameUrl(saved.url, result.url) && (saved.y > 0 || saved.page));
    library.saveProgress(state.id, state.chapter, null);
    if (state.restoring) void restoreReader(state, saved, result.serial);
  }
  state.requestedUrl = result.requested;
  sendReader(state, result.requested, { problem: null, chapter: label, loading: false });
}

function chapterIndex(book, url, requested) {
  return book.chapters.findIndex(chapter => sameUrl(chapter.url, url) || sameUrl(chapter.url, requested));
}

function readerBook(state, book) {
  if (!state.backup) return book;
  const { chapters } = state.backup;
  return { ...book, chapters, progressIndex: chapters.findIndex(chapter => sameUrl(chapter.url, book.progress?.url)) };
}

function sendReader(state, requested, fields) {
  const saved = library.get(state.id);
  if (!saved) return;
  const book = readerBook(state, saved);
  const url = state.currentUrl || requested;
  const index = chapterIndex(book, url, requested);
  state.nextChapter = index < 0 ? null : book.chapters[index + 1];
  send('reader', { book, url, chapterIndex: index, preferences: state.prefs, override: state.override, ...fields });
}

function sendChapterList(state, book) {
  const index = chapterIndex(book, state.currentUrl, state.requestedUrl);
  state.nextChapter = index < 0 ? null : book.chapters[index + 1];
  send('chapter-list', { book, chapterIndex: index });
}

async function completeChapterList(state, book, chapter) {
  return lookupSession(async scan => {
    const series = await scan(chapter.sourceUrl);
    if (series.kind !== 'ok' || series.reading || !sameUrl(series.sourceUrl, chapter.sourceUrl) || active !== state) return;
    const catalogue = await gatherChapterList(series, chapter, () => active === state, scan);
    if (active !== state || !catalogue.chapters.some(item => sameUrl(item.url, chapter.url))) return;
    const entries = catalogue.chapters.filter(item => sameSite(series.sourceUrl, item.url));
    const refreshed = library.mergeChapterList(book.id, book.sourceUrl, entries, series.sourceUrl, catalogue);
    if (refreshed) sendChapterList(state, refreshed);
  });
}

async function refreshChapterList(book, isCurrent = () => true, initial) {
  return lookupSession(async scan => {
    const first = initial || await scan(book.sourceUrl);
    if (first.kind !== 'ok' || !isCurrent()) return null;
    const series = first.reading && !sameUrl(first.sourceUrl, first.url) && sameSite(first.sourceUrl, first.url) ?
      await scan(first.sourceUrl) : first;
    if (series.kind !== 'ok' || !sameSite(book.sourceUrl, series.sourceUrl) || !isCurrent()) return null;
    const catalogue = await gatherChapterList(series, first.reading ? first : null, isCurrent, scan);
    if (!catalogue.chapters.length || !isCurrent()) return null;
    return library.mergeChapterList(book.id, book.sourceUrl, catalogue.chapters, catalogue.sourceUrl, catalogue);
  });
}

function scanForUpdates(book, signal) {
  return lookupSession(async scan => {
    const first = await scan(book.sourceUrl);
    if (first.kind !== 'ok') return first;
    const series = first.reading && !sameUrl(first.sourceUrl, first.url) ? await scan(first.sourceUrl) : first;
    if (series.kind !== 'ok') return series;
    if (!sameSite(book.sourceUrl, series.sourceUrl)) return { kind: 'unavailable' };
    return gatherChapterList(series, first.reading ? first : null, () => !signal.aborted, scan);
  }, signal);
}

function revealWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function publishUpdates(ids, books) {
  send('library-updates', books);
  if (testing || !ids.length || !updatePreferences(library).notifications || !Notification.isSupported()) return;
  const entry = ids.length === 1 ? library.get(ids[0]) : null;
  const notice = new Notification({
    title: 'Kệ Truyện', body: entry ? entry.title + ' có chương mới.' : ids.length + ' truyện có chương mới.',
    icon: path.join(__dirname, 'ui', 'assets', 'icon.png'),
  });
  notifications.add(notice);
  notice.once('click', () => {
    notifications.delete(notice);
    revealWindow();
    send('open-updates', entry?.id || null);
  });
  notice.once('close', () => notifications.delete(notice));
  notice.once('failed', () => notifications.delete(notice));
  notice.show();
}

function configureTray(enabled) {
  if (!enabled) {
    tray?.destroy();
    tray = null;
  } else if (!tray && !testing) {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'ui', 'assets', 'icon.png'));
    tray = new Tray(icon);
    tray.setToolTip('Kệ Truyện');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Mở Kệ Truyện', click: revealWindow },
      { label: 'Kiểm tra chương mới', click: () => {
        void monitor.run(true).catch(error => log.warn('Không kiểm tra được cập nhật', { error }));
      } },
      { label: 'Thoát', click: () => app.quit() },
    ]));
    tray.on('click', revealWindow);
  }
}

function saveUpdatePreferences(values) {
  if (updateIntervals.includes(values?.intervalHours)) {
    library.setting('updateInterval', values.intervalHours);
    monitor.schedule();
  }
  if (typeof values?.notifications === 'boolean') library.setting('updateNotifications', values.notifications);
  if (typeof values?.tray === 'boolean') {
    configureTray(values.tray);
    library.setting('closeToTray', values.tray);
  }
  if (typeof values?.startup === 'boolean' && process.platform === 'win32') {
    if (!testing) app.setLoginItemSettings({
      openAtLogin: values.startup, path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()],
    });
    library.setting('startWithWindows', values.startup);
  }
  return updatePreferences(library);
}

async function availableBackup(book, excluded) {
  for (const entry of book.sources) {
    if (entry.id === excluded) continue;
    const fallback = await lookupSession(async scan => {
      const first = await scan(entry.url);
      if (first.kind !== 'ok') return first;
      if (first.reading) return first;
      return gatherChapterList(first, null, () => Boolean(library.source(book.id, entry.id)), scan);
    });
    if (!library.get(book.id) || !library.source(book.id, entry.id)) continue;
    if (fallback.kind !== 'ok') {
      library.sourceResult(book.id, entry.id, fallback.kind);
      continue;
    }
    const chapters = seriesChapters(fallback.sourceUrl, fallback.chapters);
    library.sourceResult(book.id, entry.id, 'ok', chapters);
    const matched = chapterMatch(book.progress, chapters);
    return { sourceId: entry.id, url: entry.url, matched, chapters };
  }
  throw new Error('Chưa mở được nguồn dự phòng. Hãy thử lại sau.');
}

async function restoreReader(state, saved, serial) {
  try {
    for (let i = 0; i < 16 && active === state && serial === state.page.serial; i += 1) {
      if (await state.page.restore(saved)) {
        send('position', saved);
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 160));
    }
  } catch (error) {
    if (active === state && serial === state.page.serial) log?.warn('Không khôi phục được vị trí đọc', { url: saved.url, error });
  }
  finally { if (serial === state.page.serial) state.restoring = false; }
}

async function buildDraft(result, input, isCurrent, scan) {
  if (result.reading && !sameUrl(result.sourceUrl, result.url)) {
    const series = await scan(result.sourceUrl);
    if (!isCurrent()) return;
    if (series.kind !== 'ok' || series.reading) return { ...result, input, sourceUrl: result.url };
    const catalogue = await gatherChapterList(series, result, isCurrent, scan);
    return {
      ...result, input, sourceUrl: series.sourceUrl, title: series.title || result.title, author: series.author || result.author,
      description: series.description || result.description, coverUrl: series.coverUrl || result.coverUrl,
      chapters: sortChapters(chaptersOf([...catalogue.chapters, ...result.chapters])),
      chapterCount: catalogue.chapterCount, catalogueIncomplete: catalogue.catalogueIncomplete,
    };
  }
  if (!result.reading) return { ...await gatherChapterList(result, null, isCurrent, scan), input };
  return { ...result, input };
}

async function previewResult(state, result) {
  if (active !== state || result.kind === 'cancelled') return;
  const input = result.requested || state.input;
  if (result.kind !== 'ok') {
    if (state.mode === 'add' && ['login', 'blocked'].includes(result.kind)) {
      state.draft = { ...result, input, url: result.url || input, sourceUrl: input, chapters: [] };
    }
    send('preview', { ...result, input, editable: Boolean(state.draft) });
    return;
  }
  const isCurrent = () => active === state && state.page.serial === result.serial;
  const draft = await lookupSession(scan => buildDraft(result, input, isCurrent, scan));
  if (!draft || !isCurrent()) return;
  if (state.mode === 'add') {
    const existing = library.find([input, result.url, draft.sourceUrl]);
    if (existing) {
      if (draft.chapter && sameUrl(existing.sourceUrl, draft.sourceUrl)) {
        library.rememberChapter(existing.id, { label: draft.chapter, url: draft.url });
      }
      const book = library.get(existing.id);
      await leaveBrowser();
      send('duplicate', book);
      return;
    }
  }
  state.draft = draft;
  state.coverPromise = draft.coverUrl ? cacheCover(draft.coverUrl, draft.sourceUrl) : Promise.resolve(null);
  const markPrevious = Boolean(draft.chapter && chaptersBefore(draft.chapters, { url: draft.url, label: draft.chapter }).length);
  send('preview', { ...draft, editable: true, markPrevious });
  const cover = await state.coverPromise;
  const type = coverMime(cover);
  if (type && active === state && state.draft === draft) send('preview-cover', 'data:' + type + ';base64,' + cover.toString('base64'));
}

async function importBookmarks(records) {
  if (importingBookmarks) throw new Error('Đang nhập bookmark.');
  if (!Array.isArray(records)) throw new Error('Danh sách bookmark không hợp lệ.');
  const entries = uniqueLinks(records);
  const failed = [];
  let added = 0;
  let skipped = 0;
  const alive = () => !quitting && window && !window.isDestroyed();
  importingBookmarks = true;
  try {
    library.setting('bookmarkRetry', entries);
    await lookupSession(async scan => {
      for (const [index, entry] of entries.entries()) {
        if (!alive()) break;
        try {
          if (library.hasLink(entry.url)) skipped += 1;
          else {
            const result = await scan(entry.url);
            if (!alive()) break;
            if (result.kind !== 'ok') failed.push({ ...entry, reason: result.kind });
            else {
              const draft = await buildDraft(result, entry.url, alive, scan);
              if (!draft || !alive()) break;
              const title = draft.title || entry.title;
              if (!title) failed.push({ ...entry, reason: 'error' });
              else if (library.hasLink(draft.sourceUrl)) skipped += 1;
              else {
                const cover = draft.coverUrl ? await cacheCover(draft.coverUrl, draft.sourceUrl) : null;
                if (!alive()) break;
                const result = library.create({ ...draft, title }, draft, cover);
                if (result.duplicate) skipped += 1;
                else added += 1;
              }
            }
          }
        } catch (error) {
          if (!alive()) break;
          log.warn('Không nhập được bookmark', { url: entry.url, error });
          failed.push({ ...entry, reason: 'error' });
        }
        send('bookmark-progress', { done: index + 1, total: entries.length });
      }
    });
    if (alive()) library.setting('bookmarkRetry', failed);
    send('library-updates', library.summary());
    return { added, skipped, failed };
  } finally {
    importingBookmarks = false;
  }
}

function configureSession() {
  webSession = session.fromPartition('persist:reader');
  webSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  webSession.setPermissionCheckHandler(() => false);
  webSession.on('will-download', event => event.preventDefault());
  webSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    const skip = catalogueContents.has(details.webContentsId) && ['image', 'media', 'font'].includes(details.resourceType);
    callback({ cancel: skip || isAdRequest(details) });
  });
  webSession.protocol.handle('ke-truyen-mau', demoPage);
  session.defaultSession.protocol.handle('ke-truyen-cover', request => {
    const { hostname, pathname } = new URL(request.url);
    const cover = hostname === 'book' && /^\/\d+$/.test(pathname) ? library.getCover(pathname.slice(1)) : null;
    const type = coverMime(cover);
    return type ? new Response(cover, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' } }) :
      new Response(null, { status: 404 });
  });
}

function routes() {
  const api = {
    init: () => {
      const startupLink = pendingProtocol;
      const first = !rendererReady;
      pendingProtocol = '';
      rendererReady = true;
      if (first && !testing && !startupLink) suggestClipboard();
      return { books: library.summary(), theme: library.theme(), newestFirst: library.setting('chapterNewestFirst', undefined, false),
        shelfSort: library.setting('librarySort', undefined, 'read'), shelfFilter: library.setting('shelfFilter', undefined, 'all'),
        updatePrefs: updatePreferences(library), clipboardEnabled: library.setting('clipboardSuggestions', undefined, true),
        bookmarklet, startupLink };
    },
    list: () => library.summary(),
    get: (_event, id) => library.clearNew(id),
    chapterOrder: (_event, value) => library.setting('chapterNewestFirst', Boolean(value), false),
    librarySort: (_event, value) => library.setting('librarySort', librarySorts.includes(value) ? value : undefined, 'read'),
    shelfFilter: (_event, value) => library.setting('shelfFilter', shelfFilters.includes(value) ? value : undefined, 'all'),
    theme: (_event, value) => library.theme(value),
    status: (_event, id, value) => library.status(Number(id), value),
    updatePreferences: (_event, values) => saveUpdatePreferences(values),
    checkUpdates: () => monitor.run(true),
    statistics: () => readingStatistics(library),
    clipboardPreference: (_event, enabled) => library.setting('clipboardSuggestions', enabled === true, true),
    skipClipboard: (_event, value) => {
      const url = httpLink(value);
      if (!url) return;
      skippedClipboard.add(digestLink(url));
      if (skippedClipboard.size > 20) skippedClipboard.delete(skippedClipboard.values().next().value);
    },
    pickBookmarks: async () => {
      const chosen = await dialog.showOpenDialog(window, {
        title: 'Mở tệp bookmark', properties: ['openFile'],
        filters: [{ name: 'Bookmark HTML', extensions: ['html', 'htm'] }],
      });
      if (chosen.canceled || !chosen.filePaths.length) return null;
      const file = chosen.filePaths[0];
      if ((await fs.promises.stat(file)).size > 20 * 1024 * 1024) throw new Error('Tệp bookmark vượt quá 20 MB.');
      return bookmarkLinks(await fs.promises.readFile(file, 'utf8')).filter(item => !library.hasLink(item.url));
    },
    bookmarkRetries: () => library.setting('bookmarkRetry', undefined, []).filter(item => !library.hasLink(item.url)),
    importBookmarks: (_event, entries) => importBookmarks(entries),
    unreads: (_event, id, index, method) => {
      const book = library.get(id);
      if (!book?.chapters[index] || !['through', 'unmark'].includes(method)) throw new Error('Không tìm thấy chương.');
      const chapters = method === 'through' ? book.chapters.slice(0, index + 1) : [book.chapters[index]];
      library.markRead(book.id, chapters.map(chapter => chapter.url), method === 'through', 'manual');
      return library.get(book.id);
    },
    readerPreferences: async (_event, id, values, scope) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      if (scope === 'global') library.setting('reader', { ...readerValues(library.setting('reader')), ...readerValues(values) });
      if (scope === 'local') library.readerOverride(book.id, { ...readerValues(library.readerOverride(book.id)), ...readerValues(values) });
      if (scope === 'inherit') library.readerOverride(book.id, null);
      const prefs = readerPreferences(book.id);
      const state = active;
      if (state?.mode === 'read' && state.id === book.id) {
        state.prefs = prefs.values;
        state.override = prefs.override;
        if (!state.prefs.prefetch) stopPrefetch(state);
        if (state.page.ready) await applyReaderStyle(state);
      }
      return prefs;
    },
    fullReader: () => {
      if (active?.mode !== 'read') return false;
      window.setFullScreen(!window.isFullScreen());
      return window.isFullScreen();
    },
    confirmAutoNext: async (_event, url) => {
      const state = active;
      if (state?.mode !== 'read' || !state.prefs.autoNext || !sameUrl(state.nextChapter?.url, url)) return false;
      const serial = state.page.serial;
      const next = await flushReader(state, false);
      if (active !== state || state.page.serial !== serial || !state.prefs.autoNext) return false;
      if (sameUrl(next?.url, url)) return true;
      state.offeredNext = undefined;
      return false;
    },
    autoScroll: async (_event, enabled) => {
      const state = active;
      if (state?.mode !== 'read' || !state.page.ready || !state.chapter) return false;
      state.autoScrolling = await state.page.run(scrollReader, [enabled === true ? state.prefs.scrollSpeed : 0]);
      return state.autoScrolling;
    },
    remove: (_event, id) => {
      const expires = library.remove(Number(id));
      setTimeout(() => {
        try { library.purgeDeleted(); }
        catch (error) { log?.warn('Không dọn được truyện đã xoá', { error }); }
      }, undoDuration + 30).unref();
      return expires;
    },
    undoRemove: (_event, id) => library.undoRemove(Number(id)),
    openLogs: async () => {
      const directory = path.join(app.getPath('userData'), 'logs');
      await fs.promises.mkdir(directory, { recursive: true });
      if (await shell.openPath(directory)) throw new Error('Không mở được thư mục nhật ký.');
      return true;
    },
    exportLibrary: async (_event, covers) => {
      const picked = await dialog.showSaveDialog(window, { title: 'Xuất thư viện', defaultPath: 'ke-truyen-thu-vien.json',
        filters: [{ name: 'Thư viện Kệ Truyện', extensions: ['json'] }] });
      if (picked.canceled || !picked.filePath) return null;
      const temporary = picked.filePath + '.' + randomUUID();
      try {
        await fs.promises.writeFile(temporary, JSON.stringify(exportLibrary(library, covers === true), null, 2), { flag: 'wx' });
        await fs.promises.rename(temporary, picked.filePath);
      } finally {
        await fs.promises.rm(temporary, { force: true });
      }
      return true;
    },
    importLibrary: async () => {
      const picked = await dialog.showOpenDialog(window, { title: 'Nhập thư viện', properties: ['openFile'],
        filters: [{ name: 'Thư viện Kệ Truyện', extensions: ['json'] }] });
      if (picked.canceled || !picked.filePaths.length) return null;
      const file = picked.filePaths[0];
      if ((await fs.promises.stat(file)).size > 100 * 1024 * 1024) throw new Error('Tệp thư viện vượt quá 100 MB.');
      const content = await fs.promises.readFile(file, 'utf8');
      try { return importLibrary(library, content); }
      catch (error) {
        if (error instanceof SyntaxError) throw new Error('Tệp thư viện không phải JSON hợp lệ.');
        throw error;
      }
    },
    backupSource: async (_event, id, excluded) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      return availableBackup(book, Number(excluded));
    },
    removeSource: (_event, id, sourceId) => library.removeSource(Number(id), Number(sourceId)),
    moveSource: (_event, id, sourceId, offset) => library.moveSource(Number(id), Number(sourceId), Number(offset)),
    leave: () => leaveBrowser(),
    bounds: (_event, value) => {
      surface = value && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(value[key])) ?
        Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Math.max(0, Math.round(value[key]))])) : null;
      sizeBrowser();
    },
    preview: async (_event, input, id, demo, mode) => {
      const url = demo ? DEMO_URL : address(typeof input === 'string' ? input.trim() : '');
      if (!url) throw new Error('Hãy dán một địa chỉ bắt đầu bằng https:// hoặc http://.');
      if (id && !library.get(id)) throw new Error('Mục truyện này không còn trong thư viện.');
      await flushReader();
      detach();
      if (window.isFullScreen()) window.setFullScreen(false);
      const existing = !id && library.find([url]);
      if (existing) return { duplicate: existing };
      const state = { mode: id ? mode === 'source' ? 'source' : 'replace' : 'add', id, input: url };
      showBrowser(state, result => void previewResult(state, result).catch(error => {
        log?.warn('Không mở được bản xem trước', { url, error });
        if (active === state) send('preview', { kind: 'error', input: url });
      }), () => {
        state.draft = null;
        send('preview-loading', state.page.requested || url);
      });
      if (testNetwork) await testNetwork.prepare(state.page.web);
      void state.page.load(url);
      return { input: url };
    },
    save: async (_event, values) => {
      const state = active;
      const draft = state?.draft;
      if (!draft || !['add', 'replace', 'source'].includes(state.mode)) throw new Error('Hãy tải trang trước khi lưu.');
      if (state.mode !== 'add') {
        if (draft.kind !== 'ok') throw new Error('Hãy thử lại khi mở được link mới.');
        const book = state.mode === 'source' ? library.addSource(state.id, draft.sourceUrl, draft.chapters) : library.replace(state.id, draft);
        await leaveBrowser();
        return { book };
      }
      if (!shortText(values?.title)) throw new Error('Hãy nhập tên truyện trước khi lưu.');
      const coverUrl = address(values.coverUrl);
      if (values.coverUrl && !coverUrl) throw new Error('Địa chỉ ảnh bìa không hợp lệ.');
      const cover = coverUrl && coverUrl === draft.coverUrl && state.coverPromise ? await state.coverPromise :
        await cacheCover(coverUrl, draft.sourceUrl);
      if (state !== active || state.draft !== draft) throw new Error('Trang đã thay đổi. Hãy kiểm tra lại thông tin trước khi lưu.');
      const result = library.create({ ...values, coverUrl }, { ...draft, chapters: chaptersOf(values.chapters) }, cover);
      await leaveBrowser();
      return result;
    },
    edit: async (_event, id, values) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      if (!shortText(values?.title)) throw new Error('Hãy nhập tên truyện trước khi lưu.');
      const coverUrl = address(values.coverUrl);
      if (values.coverUrl && !coverUrl) throw new Error('Địa chỉ ảnh bìa không hợp lệ.');
      const cover = coverUrl === book.coverUrl ? library.getCover(id) : await cacheCover(coverUrl, book.sourceUrl);
      return library.edit(book.id, { ...values, coverUrl }, cover);
    },
    check: async (_event, id) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      const url = book.problem?.url || book.sourceUrl;
      const result = await lookup(url);
      if (library.get(id)?.sourceUrl === book.sourceUrl) {
        library.setProblem(book.id, result.kind === 'ok' ? null : { kind: result.kind, url }, url);
      }
      return library.get(id);
    },
    refreshChapters: async (_event, id) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      const refreshed = await refreshChapterList(book);
      if (!refreshed) throw new Error('Chưa tải được danh sách chương từ nguồn. Hãy thử lại.');
      return refreshed;
    },
    read: async (_event, id, target, assigned, alternate) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      if (!target && book.progress && !book.progress.url) return { choose: true, book };
      const url = address(target || book.progress?.url || book.sourceUrl);
      if (!url) throw new Error('Hãy nhập địa chỉ chương hợp lệ.');
      const backup = alternate ? library.source(book.id, Number(alternate)) : library.sourceForChapter(book.id, url);
      if (alternate && (!backup || !sameSite(url, backup.url))) throw new Error('Hãy chọn chương thuộc nguồn dự phòng.');
      monitor.pause();
      library.clearNew(book.id);
      await flushReader();
      if (active?.mode === 'read' && active.id === book.id && sameUrl(active.nextChapter?.url, url)) recordCurrentChapter(active);
      detach();
      const prefs = readerPreferences(book.id);
      const state = { mode: 'read', id: book.id, target: url, assigned: shortText(assigned), backup,
        prefs: prefs.values, override: prefs.override };
      showBrowser(state, result => readResult(state, result), () => {
        writeCheckpoint(state);
        readingClock?.stop();
        if (sameUrl(state.nextChapter?.url, state.page.requested)) recordCurrentChapter(state);
        stopPrefetch(state);
        state.chapter = null;
        state.currentUrl = null;
        state.restoring = false;
        state.lastPosition = '';
        state.pendingPosition = null;
        state.rangeSample = null;
        state.markedCurrent = false;
        state.offeredNext = undefined;
        state.prefetched = null;
        state.autoScrolling = false;
        state.cssKey = null;
        sendReader(state, state.page.requested, { loading: true });
      });
      state.page.web.on('dom-ready', () => void applyReaderStyle(state));
      state.page.web.on('before-input-event', (event, input) => void handleShortcut(state.page.web, event, input, true));
      state.page.web.on('before-mouse-event', pointerReader);
      library.touched(book.id);
      if (testNetwork) await testNetwork.prepare(state.page.web);
      void state.page.load(url);
      return { url, alternate: backup?.id };
    },
    mark: async (_event, label) => {
      const state = active;
      const name = shortText(label);
      if (!name) throw new Error('Hãy nhập tên hoặc số chương.');
      if (state?.mode !== 'read' || !state.currentUrl || state.problem || !state.page.ready) {
        throw new Error('Hãy mở một chương trước khi lưu tiến độ.');
      }
      state.chapter = { label: name, url: state.currentUrl };
      library.saveProgress(state.id, state.chapter, null);
      state.lastPosition = '';
      state.pendingPosition = null;
      await flushReader(state);
      return readerBook(state, library.get(state.id));
    },
  };
  for (const [route, handler] of Object.entries(api)) {
    ipcMain.handle('app:' + route, async (event, ...args) => {
      if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return null;
      try { return await handler(event, ...args); }
      catch (error) {
        log?.warn('Không thực hiện được thao tác ' + route, { error });
        return { error: error.message };
      }
    });
  }
}

function createWindow() {
  window = new BrowserWindow({
    title: 'Kệ Truyện', width: 1270, height: 840, minWidth: 750, minHeight: 610,
    show: false, backgroundColor: '#f8f5ef', autoHideMenuBar: true,
    icon: path.join(__dirname, 'ui', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  if (windowsAppId && app.isPackaged) {
    window.setAppDetails({
      appId: windowsAppId,
      appIconPath: process.execPath,
      appIconIndex: 0,
      relaunchCommand: '"' + process.execPath + '"',
      relaunchDisplayName: app.getName(),
    });
  }
  window.removeMenu();
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('before-input-event', (event, input) => void handleShortcut(window.webContents, event, input, false));
  window.webContents.on('before-mouse-event', pointerReader);
  for (const [event, enabled] of [['enter-full-screen', true], ['leave-full-screen', false]]) {
    window.on(event, () => {
      if (active?.mode === 'read') active.chromeVisible = !enabled;
      send('reader-fullscreen', { active: enabled, controls: !enabled });
    });
  }
  window.on('resize', sizeBrowser);
  window.on('blur', () => readingClock?.pause());
  window.on('hide', () => readingClock?.pause());
  window.on('show', () => { if (active?.mode === 'read') monitor.pause(); });
  window.on('focus', () => { if (!testing) suggestClipboard(); });
  window.on('close', event => {
    if (leaving) return;
    event.preventDefault();
    Promise.race([flushReader(), new Promise(resolve => setTimeout(resolve, 550))]).finally(() => {
      if (leaving || window.isDestroyed()) return;
      if (tray && !quitting) {
        window.hide();
        monitor.resume();
        return;
      }
      leaving = true;
      if (active?.mode === 'read') writeCheckpoint(active);
      detach();
      window.close();
    });
  });
  window.once('ready-to-show', () => window.show());
  void window.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

if (!testing && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, args) => {
    revealWindow();
    openProtocol(args);
  });
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(() => {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    log = logger(path.join(app.getPath('userData'), 'logs'));
    library = new Library(path.join(app.getPath('userData'), 'thu-vien.sqlite'), log);
    readingClock = new ReadingClock(library, log);
    monitor = new ChapterMonitor(library, {
      scan: scanForUpdates, reading: () => window?.isVisible() && active?.mode === 'read',
      publish: publishUpdates, log, automatic: !testing,
    });
    configureSession();
    routes();
    createWindow();
    if (!testing && !app.commandLine.hasSwitch('user-data-dir')) {
      const registered = app.isPackaged ? app.setAsDefaultProtocolClient('ke-truyen') :
        app.setAsDefaultProtocolClient('ke-truyen', process.execPath, [app.getAppPath()]);
      if (!registered) log.warn('Không đăng ký được liên kết Kệ Truyện');
    }
    try { configureTray(updatePreferences(library).tray); }
    catch (error) { log.warn('Không mở được khay hệ thống', { error }); }
    monitor.schedule(30000);
    setInterval(() => void flushReader(active, false), 1000).unref();
    if (testing) globalThis.keTruyenTest = {
      web: () => active?.page.web,
      setOffline: testNetwork.setOffline,
      positionWrites: () => positionWrites,
      suggestClipboard,
    };
  }).catch(error => {
    console.error(error);
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
