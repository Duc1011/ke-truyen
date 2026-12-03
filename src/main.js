const { app, BrowserWindow, ipcMain, protocol, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Library } = require('./library');
const { BrowserPage, fetchCover, decodeCover } = require('./browser');
const { DEMO_URL, address, chaptersOf, linkKey, seriesChapters, shortText, sortChapters } = require('./model');
const { demoPage } = require('./demo');
const { isAdRequest } = require('./reader-format');
const { completeCatalogue } = require('./chapter-catalog');

const testing = process.env.KE_TRUYEN_TEST === '1' && !app.isPackaged;
const testNetwork = testing ? require('../test/network') : null;
const windowsAppId = app.isPackaged && process.platform === 'win32' ? 'Duc1011.KeTruyen' : null;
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

function send(event, value) {
  if (window && !window.isDestroyed()) window.webContents.send('app:update', event, value);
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
  window.contentView.removeChildView(current.page.view);
  current.page.close();
}

function showBrowser(state, onResult, onStart) {
  state.page = new BrowserPage(webSession, onResult, onStart, true);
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

async function lookup(url, timeout = 15000) {
  const browser = new BrowserPage(webSession, undefined, undefined, false, Math.min(15000, timeout));
  try {
    if (testNetwork) await testNetwork.prepare(browser.web);
    return await browser.load(url);
  }
  finally { browser.close(); }
}

async function gatherChapterList(series, reader, isCurrent = () => true) {
  const catalogue = await completeCatalogue(series, lookup, isCurrent);
  if (catalogue.kind !== 'ok') return catalogue;
  const usable = chapter => chapter?.kind === 'ok' && chapter.hasChapterPicker && chapter.chapters.length > 1 &&
    sameUrl(chapter.sourceUrl, catalogue.sourceUrl);
  let chapters = seriesChapters(catalogue.sourceUrl,
    [...catalogue.chapters, ...(usable(reader) ? reader.chapters : [])]);
  const first = catalogue.firstChapter || chapters[0]?.url;
  if (isCurrent() && first && !usable(reader) && (catalogue.chapterCount > chapters.length ||
      (catalogue.firstChapter && !catalogue.chapterCount && chapters.length < 3))) {
    const chapter = await lookup(first, 8000);
    if (usable(chapter)) chapters = seriesChapters(catalogue.sourceUrl, [...chapters, ...chapter.chapters]);
  }
  return { ...catalogue, chapters: sortChapters(chapters),
    catalogueIncomplete: catalogue.chapterCount ? catalogue.chapterCount > chapters.length : catalogue.catalogueIncomplete };
}

async function cacheCover(url, referrer) {
  if (url === 'ke-truyen-mau://thu-vien/bia.webp') {
    const bytes = await fs.promises.readFile(path.join(__dirname, 'ui', 'assets', 'bia-mau.webp'));
    return decodeCover(window.webContents, { bytes, type: 'image/webp' });
  }
  return decodeCover(window.webContents, await fetchCover(webSession, url, referrer));
}

async function flushReader(state = active) {
  if (state?.mode !== 'read' || !state.chapter || state.restoring || !state.page.ready) return;
  try {
    const chapter = state.chapter;
    const position = await state.page.position();
    if (active !== state || chapter !== state.chapter || !sameUrl(state.page.web.getURL(), chapter.url) || !position) return;
    const moved = position.y > 0 || state.lastY > 0;
    state.lastY = position.y;
    if (!moved) return;
    const snapshot = JSON.stringify(position);
    if (state.lastPosition === snapshot) return;
    state.lastPosition = snapshot;
    library.saveProgress(state.id, chapter, position);
    send('position', position);
  } catch { /* The page can close or navigate between samples. */ }
}

async function leaveBrowser() {
  await flushReader();
  detach();
  surface = null;
}

function readResult(state, result) {
  if (active !== state) return;
  let book = library.get(state.id);
  const known = book.chapters.find(item => sameUrl(item.url, result.url) || sameUrl(item.url, result.requested));
  const expected = sameUrl(result.requested, state.target) || sameUrl(book.sourceUrl, result.requested) ||
    sameUrl(book.progress?.url, result.requested) || Boolean(known);
  if (result.kind !== 'ok') {
    const problem = { kind: result.kind, url: result.requested || state.target };
    if (expected) library.setProblem(state.id, problem, problem.url);
    state.problem = problem;
    state.currentUrl = address(result.url) || state.target;
    send('reader', { url: state.currentUrl, problem, book: library.get(state.id), chapter: '', loading: false });
    return;
  }
  if (expected) library.setProblem(state.id, null, result.requested);
  state.problem = null;
  state.currentUrl = result.url;
  if (expected && sameSite(book.sourceUrl, result.sourceUrl)) {
    if (!result.reading && sameUrl(book.sourceUrl, result.requested)) {
      if (result.chapters.length) book = library.mergeChapterList(book.id, book.sourceUrl, result.chapters, result.sourceUrl, result) || book;
      if (result.nextPage) void refreshChapterList(book, () => active === state, result).then(refreshed => {
        if (refreshed && active === state) send('chapter-list', refreshed);
      }).catch(() => {});
    } else if (result.reading) {
      const matchesSavedSource = sameUrl(book.sourceUrl, result.sourceUrl) ||
        sameUrl(book.sourceUrl, result.requested) || library.find([result.sourceUrl])?.id === book.id;
      if (matchesSavedSource && result.hasChapterPicker && result.chapters.length > 1) {
        const chapters = result.chapters.filter(chapter => sameSite(result.sourceUrl, chapter.url));
        book = library.mergeChapterList(book.id, book.sourceUrl, chapters, result.sourceUrl) || book;
      } else if (matchesSavedSource && (book.chapters.length <= 1 || book.catalogue?.incomplete) && !sameUrl(result.sourceUrl, result.url)) {
        void completeChapterList(state, book, result).catch(() => {});
      }
    }
  }
  let label = book.chapters.find(item => sameUrl(item.url, result.url) || sameUrl(item.url, result.requested))?.label ||
    (sameUrl(result.sourceUrl, book.sourceUrl) ? result.chapter : '');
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
  send('reader', { url: result.url, problem: null, book: library.get(state.id), chapter: label, loading: false });
}

async function completeChapterList(state, book, chapter) {
  const series = await lookup(chapter.sourceUrl);
  if (series.kind !== 'ok' || series.reading || !sameUrl(series.sourceUrl, chapter.sourceUrl) || active !== state) return;
  const catalogue = await gatherChapterList(series, chapter, () => active === state);
  if (!catalogue.chapters.some(item => sameUrl(item.url, chapter.url))) return;
  const entries = catalogue.chapters.filter(item => sameSite(series.sourceUrl, item.url));
  const refreshed = library.mergeChapterList(book.id, book.sourceUrl, entries, series.sourceUrl, catalogue);
  if (refreshed && active === state) send('chapter-list', refreshed);
}

async function refreshChapterList(book, isCurrent = () => true, initial) {
  const first = initial || await lookup(book.sourceUrl);
  if (first.kind !== 'ok' || !isCurrent()) return null;
  const series = first.reading && !sameUrl(first.sourceUrl, first.url) && sameSite(first.sourceUrl, first.url) ?
    await lookup(first.sourceUrl) : first;
  if (series.kind !== 'ok' || !sameSite(book.sourceUrl, series.sourceUrl) || !isCurrent()) return null;
  const catalogue = await gatherChapterList(series, first.reading ? first : null, isCurrent);
  if (!catalogue.chapters.length || !isCurrent()) return null;
  return library.mergeChapterList(book.id, book.sourceUrl, catalogue.chapters, catalogue.sourceUrl, catalogue);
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
  } catch { /* The page can be changed while images are loading. */ }
  finally { if (serial === state.page.serial) state.restoring = false; }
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
  let draft = { ...result, input };
  const isCurrent = () => active === state && state.page.serial === result.serial;
  if (result.reading && !sameUrl(result.sourceUrl, result.url)) {
    const series = await lookup(result.sourceUrl);
    if (!isCurrent()) return;
    if (series.kind === 'ok' && !series.reading) {
      const catalogue = await gatherChapterList(series, result, isCurrent);
      if (!isCurrent()) return;
      draft = {
        ...draft, sourceUrl: series.sourceUrl, title: series.title || result.title, author: series.author || result.author,
        description: series.description || result.description, coverUrl: series.coverUrl || result.coverUrl,
        chapters: sortChapters(chaptersOf([...catalogue.chapters, ...result.chapters])),
        chapterCount: catalogue.chapterCount, catalogueIncomplete: catalogue.catalogueIncomplete,
      };
    } else {
      draft.sourceUrl = result.url;
    }
  } else if (!result.reading) {
    draft = { ...await gatherChapterList(result, null, isCurrent), input };
    if (!isCurrent()) return;
  }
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
  send('preview', { ...draft, editable: true });
  const cover = await state.coverPromise;
  if (cover && active === state && state.draft === draft) send('preview-cover', 'data:image/png;base64,' + cover.toString('base64'));
}

function configureSession() {
  webSession = session.fromPartition('persist:reader');
  webSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  webSession.setPermissionCheckHandler(() => false);
  webSession.on('will-download', event => event.preventDefault());
  webSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    callback({ cancel: isAdRequest(details) });
  });
  webSession.protocol.handle('ke-truyen-mau', demoPage);
  session.defaultSession.protocol.handle('ke-truyen-cover', request => {
    const { hostname, pathname } = new URL(request.url);
    const cover = hostname === 'book' && /^\/\d+$/.test(pathname) ? library.getCover(pathname.slice(1)) : null;
    return cover ? new Response(cover, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } }) :
      new Response(null, { status: 404 });
  });
}

function routes() {
  const api = {
    init: () => ({ books: library.list(), theme: library.theme() }),
    list: () => library.list(),
    theme: (_event, value) => library.theme(value),
    leave: () => leaveBrowser(),
    bounds: (_event, value) => {
      surface = value && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(value[key])) ?
        Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Math.max(0, Math.round(value[key]))])) : null;
      sizeBrowser();
    },
    preview: async (_event, input, id, demo) => {
      const url = demo ? DEMO_URL : address(typeof input === 'string' ? input.trim() : '');
      if (!url) throw new Error('Hãy dán một địa chỉ bắt đầu bằng https:// hoặc http://.');
      if (id && !library.get(id)) throw new Error('Mục truyện này không còn trong thư viện.');
      await flushReader();
      detach();
      const existing = !id && library.find([url]);
      if (existing) return { duplicate: existing };
      const state = { mode: id ? 'replace' : 'add', id, input: url };
      showBrowser(state, result => void previewResult(state, result).catch(() => {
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
      if (!draft || !['add', 'replace'].includes(state.mode)) throw new Error('Hãy tải trang trước khi lưu.');
      if (state.mode === 'replace') {
        if (draft.kind !== 'ok') throw new Error('Hãy thử lại khi mở được link mới.');
        const book = library.replace(state.id, draft);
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
    read: async (_event, id, target, assigned) => {
      const book = library.get(id);
      if (!book) throw new Error('Không tìm thấy truyện.');
      if (!target && book.progress && !book.progress.url) return { choose: true, book };
      const url = address(target || book.progress?.url || book.sourceUrl);
      if (!url) throw new Error('Hãy nhập địa chỉ chương hợp lệ.');
      await flushReader();
      detach();
      const state = { mode: 'read', id: book.id, target: url, assigned: shortText(assigned) };
      showBrowser(state, result => readResult(state, result), () => {
        state.chapter = null;
        state.currentUrl = null;
        state.restoring = false;
        state.lastPosition = '';
        send('reader', { url: state.page.requested, loading: true, book: library.get(book.id) });
      });
      library.touched(book.id);
      if (testNetwork) await testNetwork.prepare(state.page.web);
      void state.page.load(url);
      return { book, url };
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
      await flushReader(state);
      return library.get(state.id);
    },
  };
  for (const [route, handler] of Object.entries(api)) {
    ipcMain.handle('app:' + route, async (event, ...args) => {
      if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return null;
      try { return await handler(event, ...args); }
      catch (error) { return { error: error.message }; }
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
  if (windowsAppId) {
    window.setAppDetails({
      appId: windowsAppId,
      appIconPath: path.join(__dirname, 'ui', 'assets', 'icon.ico'),
      relaunchCommand: '"' + process.execPath + '"',
      relaunchDisplayName: app.getName(),
    });
  }
  window.removeMenu();
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.on('resize', sizeBrowser);
  window.on('close', event => {
    if (leaving) return;
    event.preventDefault();
    Promise.race([flushReader(), new Promise(resolve => setTimeout(resolve, 550))]).finally(() => {
      if (leaving || window.isDestroyed()) return;
      leaving = true;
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
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    library = new Library(path.join(app.getPath('userData'), 'thu-vien.sqlite'));
    configureSession();
    routes();
    createWindow();
    setInterval(() => void flushReader(), 450).unref();
    if (testing) globalThis.keTruyenTest = {
      web: () => active?.page.web,
      setOffline: testNetwork.setOffline,
    };
  }).catch(error => {
    console.error(error);
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
