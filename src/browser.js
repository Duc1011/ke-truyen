const { WebContentsView } = require('electron');
const { address, comicRoute, linkKey, seriesChapters, shortText, sortChapters } = require('./model');
const { inspectPage, getPosition, setPosition } = require('./inspect-page');
const { cosmeticRules, cleanChapterImage } = require('./reader-format');
const { chapterAreaSelector, collectPageChapters } = require('./chapter-catalog');
const { siteFor } = require('./sites');

function networkProblem(error) {
  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED/.test(error)) return 'offline';
  if (/TIMED_OUT/.test(error)) return 'timeout';
  if (/CONNECTION_REFUSED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|PROXY_CONNECTION_FAILED/.test(error)) return 'unavailable';
  if (/INVALID_AUTH_CREDENTIALS|MISSING_AUTH_CREDENTIALS/.test(error)) return 'login';
  return 'error';
}

function httpProblem(code) {
  if (code === 404 || code === 410) return 'gone';
  if (code === 401 || code === 407) return 'login';
  if (code === 403 || code === 429) return 'blocked';
  return code >= 400 ? 'unavailable' : '';
}

function metadata(raw) {
  const url = address(raw.url);
  const base = address(raw.base) || url;
  const canon = address(raw.canonical, base);
  const source = address(raw.source, base);
  const sameHost = canon && new URL(canon).host === new URL(url).host;
  const chapter = shortText(raw.chapter);
  const route = comicRoute(url);
  const firstLink = address(raw.firstChapter, base);
  const firstRoute = comicRoute(firstLink);
  const chapters = seriesChapters(url, (raw.chapters || []).map(entry => ({ label: entry.label, url: address(entry.url, base) })));
  if (chapter && !chapters.some(entry => linkKey(entry.url) === linkKey(url))) chapters.push({ label: chapter, url });
  return {
    url, chapter, chapters: sortChapters(chapters),
    reading: raw.reading,
    hasChapterPicker: raw.hasChapterPicker,
    chapterCount: raw.chapterCount,
    nextPage: raw.nextPage,
    catalogueIncomplete: raw.catalogueIncomplete,
    firstChapter: route && firstRoute?.seriesUrl === route.seriesUrl && firstRoute.chapter ? firstLink :
      chapters.some(entry => linkKey(entry.url) === linkKey(firstLink)) ? firstLink : '',
    sourceUrl: route?.seriesUrl || (raw.reading ? source || url : sameHost ? canon : url),
    title: shortText(raw.title), author: shortText(raw.author),
    description: shortText(raw.description, 4000), coverUrl: address(raw.coverUrl, base),
  };
}

class BrowserPage {
  constructor(session, onResult = () => {}, onStart = () => {}, visible = false, log) {
    this.view = new WebContentsView({
      webPreferences: { session, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    this.view.setBackgroundColor('#171620');
    this.web = this.view.webContents;
    this.visible = visible;
    this.log = log;
    this.timeout = 15000;
    this.web.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.web.on('will-attach-webview', event => event.preventDefault());
    for (const event of ['will-navigate', 'will-frame-navigate', 'will-redirect']) {
      this.web.on(event, details => { if (!address(details.url)) details.preventDefault(); });
    }
    this.web.on('will-prevent-unload', event => event.preventDefault());
    this.web.on('login', event => {
      event.preventDefault();
      this.finish({ kind: 'login', url: this.requested, reachable: false });
    });
    this.onResult = onResult;
    this.onStart = onStart;
    this.serial = 0;
    this.web.on('did-start-navigation', details => {
      if (!details.isMainFrame || !address(details.url)) return;
      this.requested = details.url;
      this.finalUrl = details.url;
      this.statusCode = 0;
      this.ready = false;
      this.serial += 1;
      this.onStart();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.finish({ kind: 'timeout', url: this.requested });
        this.web.stop();
      }, this.timeout);
    });
    this.web.on('did-navigate', (_event, url, code) => {
      this.statusCode = code;
      this.finalUrl = url;
    });
    if (visible) this.web.on('dom-ready', () => {
      const url = address(this.web.getURL());
      if (url) void this.web.insertCSS(cosmeticRules(url), { cssOrigin: 'user' }).catch(() => {});
    });
    this.web.on('did-finish-load', () => void this.loaded());
    this.web.on('did-navigate-in-page', (_event, url, isMain) => {
      if (isMain && address(url) && this.ready === false) {
        this.finalUrl = url;
        void this.loaded();
      }
    });
    this.web.on('did-fail-load', (_event, code, reason, url, main) => {
      if (main && code !== -3 && !this.ready) this.finish({ kind: networkProblem(reason), url });
    });
    this.web.on('render-process-gone', () => {
      this.ready = false;
      this.finish({ kind: 'error', url: this.requested });
    });
  }

  run(fn, args = []) {
    return this.web.executeJavaScriptInIsolatedWorld(1001, [{
      code: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
    }]);
  }

  async loaded() {
    if (this.ready || this.web.isDestroyed() || !address(this.web.getURL())) return;
    const serial = this.serial;
    const kind = httpProblem(this.statusCode);
    if (kind && kind !== 'blocked') {
      this.finish({ kind, url: this.finalUrl, reachable: true });
      return;
    }
    try {
      const url = this.web.getURL();
      const route = comicRoute(url);
      const rules = siteFor(url);
      const areas = [chapterAreaSelector, ...rules.chapterAreas].join(', ');
      const result = await this.run(inspectPage, [route, areas, rules.chapterUrlPattern, rules.chapterPicker]);
      if (!kind && !result.login && !result.reading) {
        const catalogue = await this.run(collectPageChapters, [route, areas, result.chapterCount, rules.chapterUrlPattern]).catch(error => {
          if (!this.web.isDestroyed() && serial === this.serial) this.log?.warn('Không đọc được danh sách chương', { url: this.finalUrl, error });
          return null;
        });
        if (catalogue) {
          Object.assign(result, catalogue, { chapters: [...catalogue.chapters, ...result.chapters] });
        }
      }
      if (this.visible && result.reading) await cleanChapterImage(this, result.url, serial).catch(() => {});
      if (serial !== this.serial || this.ready || this.web.isDestroyed()) return;
      if (result.login || kind) {
        this.finish({ kind: result.login ? 'login' : kind, url: result.url, reachable: true });
      } else {
        this.finish({ kind: 'ok', ...metadata(result) });
      }
    } catch (error) {
      if (serial === this.serial && !this.ready && !this.web.isDestroyed()) {
        this.log?.warn('Không nhận diện được trang', { url: this.finalUrl, error });
        this.finish({ kind: 'error', url: this.finalUrl });
      }
    }
  }

  finish(result) {
    if (this.ready) return;
    this.ready = true;
    clearTimeout(this.timer);
    const settled = { ...result, requested: this.requested, serial: this.serial };
    this.resolve?.(settled);
    this.resolve = null;
    this.onResult(settled);
  }

  load(url, timeout = 15000) {
    this.resolve?.({ kind: 'cancelled' });
    this.timeout = Math.min(15000, timeout);
    this.requested = url;
    this.ready = false;
    const response = new Promise(resolve => { this.resolve = resolve; });
    this.web.loadURL(url, { extraHeaders: 'Cache-Control: no-cache\n' }).catch(error => {
      if (!this.ready && this.requested === url && !this.web.isDestroyed()) {
        this.finish({ kind: networkProblem(error.message), url });
      }
    });
    return response;
  }

  position() { return this.run(getPosition); }
  restore(position) { return this.run(setPosition, [position]); }

  close() {
    clearTimeout(this.timer);
    this.resolve?.({ kind: 'cancelled' });
    this.resolve = null;
    if (!this.web.isDestroyed()) this.web.close();
  }
}

async function fetchCover(session, url, source, log) {
  if (!address(url)) return null;
  const request = new AbortController();
  const timeout = setTimeout(() => request.abort(), 6500);
  try {
    const response = await session.fetch(url, {
      signal: request.signal,
      headers: source && new URL(url).origin === new URL(source).origin && /^https?:/.test(source) ? { Referer: source } : {},
    });
    const limit = 7_000_000;
    if (!response.ok || !/^image\/(?:png|jpeg|jpg|webp|avif|gif|bmp)(?:[;\s]|$)/i.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length')) > limit || !response.body) return null;
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return { bytes: Buffer.concat(chunks), type: response.headers.get('content-type').split(';')[0].trim() };
  } catch (error) {
    log?.warn('Không tải được ảnh bìa', { url, error });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function coverMime(bytes) {
  if (!bytes) return '';
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(12, bytes.length));
  if (head.length >= 8 && head.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'image/png';
  if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (head.toString('hex', 0, 3) === 'ffd8ff') return 'image/jpeg';
  return '';
}

async function decodeCover(web, asset, log) {
  if (!asset) return null;
  async function thumbnail(data, type) {
    const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type }));
    try {
      const scale = Math.min(1, 460 / image.width, 690 / image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      let encoded = canvas.toDataURL('image/webp', 0.85);
      if (!encoded.startsWith('data:image/webp;')) encoded = canvas.toDataURL('image/png');
      return encoded.split(',')[1];
    } finally { image.close(); }
  }
  try {
    const encoded = await web.executeJavaScriptInIsolatedWorld(1001, [{
      code: '(' + thumbnail.toString() + ')(...' + JSON.stringify([asset.bytes.toString('base64'), asset.type]) + ')',
    }]);
    return encoded ? Buffer.from(encoded, 'base64') : null;
  } catch (error) {
    log?.warn('Không xử lý được ảnh bìa', { error });
    return null;
  }
}

module.exports = { BrowserPage, fetchCover, decodeCover, coverMime };
