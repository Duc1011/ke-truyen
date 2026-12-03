const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtemp, mkdir, readFile, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { createServer } = require('node:http');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { _electron } = require('playwright-core');
const { fixture, listenFixture } = require('./fixtures');
const { Library } = require('../src/library');
const { isAdRequest, cosmeticRules } = require('../src/reader-format');
const { siteFor } = require('../src/sites');
const { inspectPage } = require('../src/inspect-page');
const { collectPageChapters, chapterAreaSelector } = require('../src/chapter-catalog');
const { exportLibrary, importLibrary } = require('../src/library-transfer');
const { ChapterMonitor } = require('../src/chapter-monitor');
const { bookmarkLinks, protocolLink } = require('../src/quick-add');
const { ReadingClock, readingStatistics } = require('../src/reading-stats');
const { logger } = require('../src/logger');

const project = path.join(__dirname, '..');
const executablePath = require('electron');
const cases = path.join(project, 'test-results');

async function launch(data) {
  const desktop = await _electron.launch({
    executablePath, args: [project], timeout: 25000,
    env: { ...process.env, KE_TRUYEN_TEST: '1', KE_TRUYEN_TEST_DATA: data },
  });
  const shell = await desktop.firstWindow();
  shell.setDefaultTimeout(8000);
  await shell.getByRole('heading', { name: 'Thư viện', exact: true }).waitFor();
  return { desktop, shell };
}

const click = (shell, action) => shell.locator('[data-action="' + action + '"]').first().click();
const waitText = (shell, message, { timeout, ...options } = {}) => shell.getByText(message, options).first().waitFor({ timeout });
const field = (shell, name) => shell.locator('[name="' + name + '"]');
async function paste(shell, url) { await field(shell, 'url').fill(url); await field(shell, 'url').press('Enter'); }
async function submit(shell, name) { await shell.locator('[data-form="' + name + '"] button[type=submit]').click(); }
async function openDetails(shell, title = 'Đèn phố mưa') {
  await shell.getByRole('button', { name: title, exact: true }).click();
  await shell.getByRole('heading', { name: title, exact: true }).waitFor();
}

async function inReader(desktop, script) {
  return desktop.evaluate((_electron, code) => globalThis.keTruyenTest.web().executeJavaScript(code), script);
}

test('Cho phép TruyenQQ tải yêu cầu của trang mà vẫn lọc quảng cáo trên nguồn khác', () => {
  const request = { url: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', resourceType: 'script' };
  const chapterURL = 'https://truyenqq.com.vn/cuon-truyen/chapter-51';
  assert.equal(isAdRequest({ ...request, frame: { top: { url: chapterURL } } }), false);
  assert.equal(isAdRequest({ ...request, frame: null, initiatorOrigin: 'https://www.truyenqq.com.vn' }), false);
  assert.equal(isAdRequest({ ...request, referrer: chapterURL }), false);
  assert.equal(isAdRequest({ ...request, frame: null, initiatorOrigin: 'https://truyenqq.com.vn.example.test' }), true);
  assert.equal(isAdRequest({ ...request, frame: null, referrer: 'https://example.test/chapter-1' }), true);
  assert.equal(isAdRequest({ ...request, resourceType: 'mainFrame' }), false);
});

test('Quy tắc TruyenQQ là dữ liệu và chỉ khớp đúng tên miền', () => {
  const url = 'https://www.truyenqq.com.vn/truyen/chapter-51';
  const data = siteFor(url);
  assert.deepEqual(JSON.parse(JSON.stringify(data)), data);
  assert.equal(new RegExp(data.chapterUrlPattern, 'i').exec(new URL(url).pathname)[1], '51');
  assert.match(cosmeticRules(url), /\.productafs/);
  assert.doesNotMatch(cosmeticRules('https://truyenqq.com.vn.example.test/truyen/chapter-51'), /\.productafs/);
  assert.equal(siteFor('https://unknown.test').keepAdRequests, false);
  assert.deepEqual(siteFor('https://unknown.test').chapterAreas, []);
});

function legacyDatabase(file) {
  const legacy = new DatabaseSync(file);
  legacy.exec(`
    CREATE TABLE books (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL,
      description TEXT NOT NULL, cover_url TEXT NOT NULL, cover BLOB,
      source_url TEXT NOT NULL, chapters TEXT NOT NULL, progress TEXT,
      problem TEXT, created_at INTEGER NOT NULL, read_at INTEGER
    );
    CREATE TABLE links (url TEXT PRIMARY KEY, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE);
  `);
  return legacy;
}

test('Dữ liệu cũ bỏ chương lẫn từ bộ được đề xuất và quay lại chương đã dán', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ke-truyen-mixed-catalog-'));
  const file = path.join(directory, 'thu-vien.sqlite');
  const start = 'https://example.test/truyen-tranh/bo-dang-doc/chuong-1';
  const unrelated = 'https://example.test/truyen-tranh/bo-goi-y/chuong-733';
  const valid = { label: 'Chương 1', url: start };
  const wrong = { label: 'Chương 733', url: unrelated };
  const legacy = legacyDatabase(file);
  const id = 1;
  legacy.prepare('INSERT INTO books(id, title, author, description, cover_url, source_url, chapters, progress, created_at) ' +
    "VALUES (?, 'Bộ đang đọc', '', '', '', ?, ?, ?, ?)").run(id, start, JSON.stringify([valid, wrong]), JSON.stringify(wrong), Date.now());
  const addLink = legacy.prepare('INSERT INTO links(url, book_id) VALUES (?, ?)');
  addLink.run(start, id);
  addLink.run(unrelated, id);
  legacy.close();
  const fixed = new Library(file);
  try {
    const book = fixed.get(id);
    assert.deepEqual(book.chapters, [valid]);
    assert.deepEqual(book.progress, { ...valid, position: null });
    assert.equal(fixed.find([unrelated]), null);
    assert.ok(fixed.db.prepare('PRAGMA user_version').get().user_version >= 2);
    const original = new DatabaseSync(path.join(directory, 'thu-vien.backup-v0.sqlite'), { readOnly: true });
    try {
      assert.deepEqual(JSON.parse(original.prepare('SELECT progress FROM books WHERE id = ?').get(id).progress), wrong);
    } finally { original.close(); }
    fixed.db.prepare('UPDATE books SET chapters = ? WHERE id = ?').run(JSON.stringify([valid, wrong]), id);
  } finally { fixed.db.close(); }
  const reopened = new Library(file);
  try {
    assert.equal(reopened.get(id).chapters.length, 2, 'Migration chỉ chạy một lần');
  } finally { reopened.db.close(); }
});

test('Migration 7 bổ sung 149 dấu đọc cho truyện cũ ở Chương 150 và bỏ qua danh sách không rõ số', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ke-truyen-unread-migration-'));
  const file = path.join(directory, 'thu-vien.sqlite');
  const legacy = legacyDatabase(file);
  const source = 'https://example.test/tac-pham';
  const chapters = Array.from({ length: 200 }, (_, index) => ({
    label: 'Chương ' + (200 - index), url: source + '/ch/' + (200 - index),
  }));
  const progress = chapters[50];
  const unknown = [
    { label: 'Mở đầu', url: source + '/mo-dau' }, { label: 'Giữa truyện', url: source + '/phan-giua' },
  ];
  const mixed = [{ label: 'Tập 1', url: source + '/tap-1' }, { label: 'Quyển 1', url: source + '/quyen-1' }, ...chapters.slice(49, 52)];
  const insert = legacy.prepare("INSERT INTO books(title, author, description, cover_url, source_url, chapters, progress, created_at) VALUES ('Truyện', '', '', '', ?, ?, ?, ?)");
  insert.run(source, JSON.stringify(chapters), JSON.stringify(progress), Date.now());
  insert.run(source, JSON.stringify(unknown), JSON.stringify(unknown[1]), Date.now());
  insert.run(source, JSON.stringify(mixed), JSON.stringify(progress), Date.now());
  legacy.close();
  const library = new Library(file);
  try {
    assert.equal(library.db.prepare('PRAGMA user_version').get().user_version, 7);
    const book = library.get(1);
    assert.equal(book.unreadCount, 51);
    assert.equal(book.readIndexes.includes(50), false);
    assert.equal(book.readIndexes.length, 149);
    assert.equal(library.db.prepare("SELECT count(*) AS total FROM read_chapters WHERE book_id = 1 AND origin = 'manual'").get().total, 149);
    assert.deepEqual(library.get(2).readIndexes, []);
    assert.equal(library.get(2).unreadCount, 2);
    assert.deepEqual(library.get(3).readIndexes, [4]);
  } finally { library.db.close(); }
});

test('Xuất và nhập thư viện, gộp theo tiến độ mới hơn và dọn truyện đã xoá', async () => {
  const original = new Library(':memory:');
  const imported = new Library(':memory:');
  const sourceUrl = 'https://example.test/truyen';
  const chapters = [{ label: 'Chương 1', url: sourceUrl + '/chuong-1' }, { label: 'Chương 2', url: sourceUrl + '/chuong-2' }];
  const cover = await readFile(path.join(project, 'src', 'ui', 'assets', 'icon.png'));
  try {
    const book = original.create({ title: 'Đèn qua phố' }, { url: sourceUrl, sourceUrl, chapters }, cover).book;
    original.edit(book.id, { ...book, note: 'Đọc khi rảnh', rating: 4 }, cover);
    original.status(book.id, 'plan');
    original.addSource(book.id, 'https://mirror.test/truyen');
    original.saveProgress(book.id, chapters[1], { y: 800, range: 1600, page: 2 });
    original.markRead(book.id, [chapters[0].url]);
    original.setting('librarySort', 'title');
    const exported = JSON.stringify(exportLibrary(original, true));
    assert.deepEqual(importLibrary(imported, exported), { added: 1, updated: 0, skipped: 0 });
    const restored = imported.summary()[0];
    const details = imported.get(restored.id);
    assert.equal(details.note, 'Đọc khi rảnh');
    assert.equal(details.rating, 4);
    assert.equal(details.status, 'plan');
    assert.deepEqual(details.chapters, chapters);
    assert.deepEqual(details.progress, original.get(book.id).progress);
    assert.deepEqual(details.readIndexes, [0]);
    assert.equal(details.unreadCount, 1);
    assert.deepEqual(Buffer.from(imported.getCover(restored.id)), cover);
    assert.equal(details.sources[0].url, 'https://mirror.test/truyen');
    assert.equal(imported.setting('librarySort'), 'title');
    imported.db.prepare('UPDATE books SET read_at = ? WHERE id = ?').run(Date.now() + 1000, restored.id);
    imported.edit(restored.id, { ...details, title: 'Tiến độ mới hơn' }, cover);
    assert.deepEqual(importLibrary(imported, exported), { added: 0, updated: 1, skipped: 0 });
    assert.equal(imported.get(restored.id).title, 'Tiến độ mới hơn');
    imported.remove(restored.id);
    assert.equal(imported.summary().length, 0);
    assert.equal(imported.find([sourceUrl]), null);
    assert.equal(imported.undoRemove(restored.id).title, 'Tiến độ mới hơn');
    imported.remove(restored.id);
    imported.purgeDeleted(Date.now());
    assert.equal(imported.db.prepare('SELECT count(*) AS count FROM links').get().count, 0);
    assert.equal(imported.db.prepare('SELECT count(*) AS count FROM sources').get().count, 0);
  } finally { original.db.close(); imported.db.close(); }
});

test('150 dấu đọc thủ công không tăng biểu đồ, đọc thật nâng loại và JSON giữ đúng nguồn', () => {
  const original = new Library(':memory:');
  const imported = new Library(':memory:');
  const url = 'https://example.test/tac-pham';
  const chapters = Array.from({ length: 150 }, (_, index) => ({
    label: 'Chương ' + (index + 1), url: url + '/ch/' + (index + 1),
  }));
  const lastWeek = library => readingStatistics(library).weeks.at(-1).chapters;
  try {
    const { book } = original.create({ title: 'Truyện dài' }, { url, sourceUrl: url, chapters }, null);
    original.markRead(book.id, chapters.map(chapter => chapter.url), true, 'manual');
    assert.equal(lastWeek(original), 0);
    assert.equal(original.get(book.id).unreadCount, 0);
    const manualTime = Date.now() - 10000;
    original.db.prepare('UPDATE read_chapters SET read_at = ? WHERE book_id = ?').run(manualTime, book.id);
    original.markRead(book.id, [chapters[0].url], true, 'reading');
    assert.equal(lastWeek(original), 1);
    const upgraded = original.exportReadChapters(book.id).find(row => row.url === chapters[0].url);
    assert.equal(upgraded.origin, 'reading');
    assert.ok(upgraded.readAt > manualTime);
    assert.equal(original.markRead(book.id, [chapters[0].url], true, 'manual'), false);
    const exported = exportLibrary(original);
    assert.equal(exported.version, 1);
    importLibrary(imported, JSON.stringify(exported));
    const restoredId = imported.summary()[0].id;
    assert.deepEqual(imported.exportReadChapters(restoredId), original.exportReadChapters(book.id));
    assert.equal(lastWeek(imported), 1);
    const legacy = exported.books[0].readChapters.find(row => row.url === chapters[1].url);
    delete legacy.origin;
    legacy.readAt = Date.now();
    importLibrary(imported, JSON.stringify(exported));
    assert.equal(imported.exportReadChapters(restoredId).find(row => row.url === chapters[1].url).origin, 'reading');
    assert.equal(lastWeek(imported), 2);
  } finally { original.db.close(); imported.db.close(); }
});

test('Theo dõi theo trạng thái, tạm dừng khi đọc và giãn lịch sau lỗi', async () => {
  const library = new Library(':memory:');
  try {
    for (const title of ['follow', 'plan']) {
      const url = 'https://example.test/' + title;
      const book = library.create({ title }, { url, sourceUrl: url, chapters: [] }, null).book;
      if (title === 'plan') library.status(book.id, 'plan');
    }
    let reading = false;
    const scans = [];
    const monitor = new ChapterMonitor(library, {
      scan: async book => { scans.push(book.title); return { kind: 'unavailable' }; },
      reading: () => reading, publish: () => {}, log: { warn: () => {} }, automatic: false,
    });
    assert.equal((await monitor.run()).failed, 1);
    assert.equal((await monitor.run()).checked, 0);
    assert.deepEqual(scans, ['follow']);
    reading = true;
    assert.equal((await monitor.run(true)).paused, true);
    assert.equal(library.summary().find(book => book.title === 'follow').problem, null);
  } finally { library.db.close(); }
});

test('Xác thực deep link và đọc bookmark HTML dưới dạng dữ liệu', () => {
  const encoded = encodeURIComponent('https://example.test/truyen?a=1&b=2');
  assert.equal(protocolLink('ke-truyen://add?url=' + encoded), 'https://example.test/truyen?a=1&b=2');
  assert.equal(protocolLink('ke-truyen://add?url=javascript%3Aalert(1)'), '');
  assert.equal(protocolLink('ke-truyen://other?url=' + encoded), '');
  assert.equal(protocolLink('ke-truyen://add?url=' + encoded + '&url=' + encoded), '');
  assert.deepEqual(bookmarkLinks('<DL><DT><A HREF="https://example.test/truyen?a=1&amp;b=2">Đèn &quot;phố&quot;</A>' +
    '<DT><A HREF="https://example.test/truyen?b=2&amp;a=1">Trùng</A>' +
    '<DT><A HREF="javascript:alert(1)"><b>Mã nhúng</b></A></DL>'), [
    { url: 'https://example.test/truyen?a=1&b=2', title: 'Đèn "phố"' },
  ]);
});

test('Thống kê chỉ tính thời gian đọc có cuộn gần đây và bỏ thời gian không có tiêu điểm', () => {
  const library = new Library(':memory:');
  try {
    const sourceUrl = 'https://example.test/thong-ke';
    const chapter = { label: 'Chương 1', url: sourceUrl + '/huong-1' };
    const { book } = library.create({ title: 'Truyện thống kê' }, { sourceUrl, url: sourceUrl, chapters: [chapter] }, null);
    const date = new Date();
    date.setDate(date.getDate() - 1);
    date.setHours(12, 0, 0, 0);
    const base = date.getTime();
    const clock = new ReadingClock(library);
    clock.sample(book.id, chapter.url, 0, true, base);
    clock.sample(book.id, chapter.url, 100, true, base + 1000);
    clock.sample(book.id, chapter.url, 100, true, base + 2000);
    clock.sample(book.id, chapter.url, 100, false, base + 3000);
    clock.sample(book.id, chapter.url, 100, true, base + 30000);
    clock.sample(book.id, chapter.url, 100, true, base + 31000);
    clock.sample(book.id, chapter.url, 100, true, base + 130000);
    clock.stop();
    const previous = new Date(base);
    previous.setDate(previous.getDate() - 1);
    library.db.prepare('INSERT INTO reading_sessions(book_id, url_key, started_at, seconds) VALUES (?, ?, ?, ?)')
      .run(book.id, chapter.url, previous.getTime(), 60);
    library.importReadChapters(book.id, [{ url: chapter.url, readAt: base }]);
    const stats = readingStatistics(library, base + 140000);
    assert.equal(stats.seconds, 62);
    assert.equal(stats.streak, 2);
    assert.equal(stats.weeks.length, 12);
    assert.equal(stats.weeks.at(-1).chapters, 1);
    assert.equal(stats.top[0].title, 'Truyện thống kê');
  } finally { library.db.close(); }
});

test('Nhật ký lưu nguyên nhân lỗi, lược thông tin riêng và giới hạn độ dài', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ke-truyen-log-error-'));
  const log = logger(directory);
  const error = new TypeError('Không mở https://example.test/chuong-2?token=bi-mat#trang-7 và http://other.test/anh?x=1');
  error.stack = 'C:\\Users\\test\\private-stack';
  log.warn('Lỗi tải', { url: 'https://example.test/truyen?q=private#here', error });
  log.error('Lỗi dài', { error: new Error("Không đọc 'C:\\Users\\test\\thu-vien.sqlite' " + 'x'.repeat(220)) });
  const lines = (await readFile(path.join(directory, 'ke-truyen.log'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(lines[0].name, 'TypeError');
  assert.equal(lines[0].message, 'Không mở https://example.test/chuong-2 và http://other.test/anh');
  assert.equal(lines[0].location, 'https://example.test/truyen');
  assert.equal('code' in lines[0], false);
  assert.equal('stack' in lines[0], false);
  assert.equal(lines[1].message.length, 200);
  assert.doesNotMatch(lines[1].message, /thu-vien\.sqlite/);
});

test('Nhật ký vẫn xoay vòng ba file khi ghi lỗi dài', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ke-truyen-log-rotation-'));
  const file = path.join(directory, 'ke-truyen.log');
  await writeFile(file, Buffer.alloc(1024 * 1024, 'a'));
  await writeFile(file + '.1', 'cũ hơn');
  await writeFile(file + '.2', 'cũ nhất');
  logger(directory).error('Mới', { error: new Error('Nguyên nhân mới') });
  assert.equal(JSON.parse(await readFile(file, 'utf8')).message, 'Nguyên nhân mới');
  assert.equal((await readFile(file + '.1')).length, 1024 * 1024);
  assert.equal(await readFile(file + '.2', 'utf8'), 'cũ hơn');
});

test('Máy chủ mẫu dùng IPv4 khi IPv6 không được hỗ trợ hoặc không có địa chỉ', async () => {
  for (const code of ['EAFNOSUPPORT', 'EADDRNOTAVAIL']) {
    const server = createServer();
    const listen = server.listen.bind(server);
    const attempts = [];
    server.listen = (port, host) => {
      attempts.push(host);
      if (host !== '::') return listen(port, host);
      queueMicrotask(() => server.emit('error', Object.assign(new Error(code), { code })));
      return server;
    };
    try {
      await listenFixture(server, 'localhost');
      assert.deepEqual(attempts, ['::', '127.0.0.1']);
      assert.equal(server.address().address, '127.0.0.1');
    } finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
    }
  }
});

test('Kệ Truyện qua giao diện desktop Windows', { timeout: 125000 }, async t => {
  const hosted = await fixture();
  const mirror = await fixture({ host: 'localhost', name: 'Đèn phố mưa ở thư viện mới' });
  const renumbered = await fixture({ offset: 100, name: 'Đèn phố mưa bản đánh số lại' });
  const directory = await mkdtemp(path.join(tmpdir(), 'ke-truyen-test-'));
  await mkdir(cases, { recursive: true });
  let running;
  t.after(async () => {
    await running?.desktop.close().catch(() => {});
    await Promise.all([hosted.close(), mirror.close(), renumbered.close()]);
  });
  running = await launch(directory);
  let { desktop, shell } = running;
  await shell.screenshot({ path: path.join(cases, 'thu-vien-sang.png') });

  await t.test('1. Trích tên, tác giả, mô tả, bìa và 3 chương, lưu và nhận diện bản trùng', async () => {
    await paste(shell, hosted.origin + '/truyen');
    await field(shell, 'title').waitFor();
    assert.equal(await field(shell, 'title').inputValue(), 'Đèn phố mưa');
    assert.equal(await field(shell, 'author').inputValue(), 'An Nguyên');
    assert.equal(await field(shell, 'description').inputValue(), 'Một chuyến đi qua phố nhỏ trong cơn mưa.');
    assert.equal(await field(shell, 'coverUrl').inputValue(), hosted.origin + '/bia.webp');
    assert.match(await field(shell, 'chapters').inputValue(), /Chương 2 · Nhịp cầu đá/);
    assert.equal((await field(shell, 'chapters').inputValue()).split('\n').length, 3);
    await shell.locator('#preview-cover').waitFor();
    assert.equal(await inReader(desktop, 'document.querySelector("h1").textContent'), 'Đèn phố mưa');
    await shell.screenshot({ path: path.join(cases, 'xem-truoc.png') });
    await submit(shell, 'save-preview');
    await shell.getByRole('heading', { name: 'Đèn phố mưa', exact: true }).waitFor();
    await shell.waitForFunction(() => document.querySelector('.detail-cover img')?.naturalWidth > 0);
    await click(shell, 'home');
    await paste(shell, hosted.origin + '/truyen?utm_source=sample');
    await waitText(shell, 'Truyện này đã có trong thư viện.');
    await click(shell, 'home');
    await paste(shell, hosted.origin + '/chuong/2');
    await waitText(shell, 'Truyện này đã có trong thư viện.');
    await click(shell, 'home');
    assert.equal(await shell.locator('.book-card').count(), 1);
  });

  await t.test('2. Mở trang thiếu metadata, nhập tên, lưu và xác nhận chỉnh tiến độ thủ công', async () => {
    await paste(shell, hosted.origin + '/trang-thu-cong');
    await waitText(shell, 'Hãy nhập tên truyện để lưu trang này.');
    for (const name of ['title', 'author', 'description', 'coverUrl', 'chapters']) {
      assert.equal(await field(shell, name).inputValue(), '');
    }
    await field(shell, 'title').fill('Trang tui tự lưu');
    await submit(shell, 'save-preview');
    await click(shell, 'read');
    await waitText(shell, 'Có thể lưu chương bằng nút Chỉnh tiến độ.');
    await click(shell, 'toggle-mark');
    await field(shell, 'chapter').fill('Chương đặc biệt');
    await submit(shell, 'mark');
    await waitText(shell, 'Đã lưu Chương đặc biệt');
    await click(shell, 'home');
    await shell.locator('#query').fill('TRANG TUI TU');
    await waitText(shell, 'Trang tui tự lưu');
    await shell.getByRole('button', { name: 'Đèn phố mưa', exact: true }).waitFor({ state: 'hidden' });
    assert.equal(await shell.locator('.book-card').count(), 1);
    await shell.locator('#query').fill('');
  });

  await t.test('3. Đọc chương 2, lưu vị trí qua đóng và mở lại ứng dụng', async () => {
    await openDetails(shell);
    await shell.getByRole('button', { name: /Chương 1 · Mưa đầu mùa/ }).click();
    await waitText(shell, 'Đã lưu Chương 1 · Mưa đầu mùa');
    await inReader(desktop, 'document.getElementById("next").click()');
    await waitText(shell, 'Đã lưu Chương 2 · Nhịp cầu đá');
    await inReader(desktop, 'window.scrollTo(0, 1220)');
    await waitText(shell, /Trang 2/);
    await desktop.close();
    running = await launch(directory);
    ({ desktop, shell } = running);
    await click(shell, 'reading');
    assert.match(await shell.locator('.book-card').first().innerText(), /Đèn phố mưa/);
    assert.match(await shell.locator('.book-card').last().innerText(), /Chương đặc biệt/);
    await openDetails(shell);
    await click(shell, 'read');
    await waitText(shell, /Đã lưu Chương 2 · Nhịp cầu đá/);
    await waitText(shell, /Trang 2/);
    assert.equal(await inReader(desktop, 'location.pathname'), '/chuong/2');
    assert.equal(await inReader(desktop, 'window.scrollY'), 1220);
  });

  await t.test('4. Nguồn trả 404, thư viện giữ mục truyện và chương cuối', async () => {
    hosted.state.oldBroken = true;
    await click(shell, 'retry-read');
    await waitText(shell, 'Link cũ không còn hoạt động');
    await click(shell, 'home');
    const card = shell.locator('.book-card').filter({ hasText: 'Đèn phố mưa' });
    assert.match(await card.innerText(), /Chương 2 · Nhịp cầu đá/);
    await card.getByRole('button', { name: 'Dán link mới' }).waitFor();
  });

  await t.test('5. Xem trước và đổi tên miền, khớp chương, chọn tay khi lệch số và giữ nguồn nếu link hỏng', async () => {
    await openDetails(shell);
    await click(shell, 'replace');
    await paste(shell, mirror.origin + '/truyen');
    await waitText(shell, 'Đèn phố mưa ở thư viện mới');
    await waitText(shell, 'Chương 2 · Nhịp cầu đá');
    await submit(shell, 'save-preview');
    await waitText(shell, 'Đã cập nhật link nguồn.');
    await waitText(shell, 'An Nguyên');
    await click(shell, 'read');
    await waitText(shell, /Đã lưu Chương 2 · Nhịp cầu đá/);
    assert.equal(await inReader(desktop, 'location.href'), mirror.origin + '/chuong/2');

    await click(shell, 'home');
    await openDetails(shell);
    await click(shell, 'replace');
    await paste(shell, renumbered.origin + '/mat');
    await waitText(shell, 'Trang trả về 404 hoặc 410');
    assert.equal(await shell.getByRole('button', { name: 'Xác nhận đổi link' }).count(), 0);
    await click(shell, 'cancel-preview');
    await click(shell, 'back-details');
    await waitText(shell, mirror.origin + '/truyen');

    await click(shell, 'replace');
    await paste(shell, renumbered.origin + '/truyen');
    await waitText(shell, 'Đèn phố mưa bản đánh số lại');
    await submit(shell, 'save-preview');
    await click(shell, 'read');
    await shell.getByRole('heading', { name: 'Chọn chương tương ứng' }).waitFor();
    await waitText(shell, 'Chương 2 · Nhịp cầu đá', { exact: true });
    await shell.getByRole('button', { name: 'Chương 102 · Nhịp cầu đá' }).click();
    await waitText(shell, 'Đã lưu Chương 102 · Nhịp cầu đá');
    assert.equal(await inReader(desktop, 'location.href'), renumbered.origin + '/chuong/102');
  });

  await t.test('6. Giả lập mất mạng, giữ thư viện, bìa và chương; tải lại thành công khi có mạng', async () => {
    await desktop.evaluate(() => globalThis.keTruyenTest.setOffline(true));
    await click(shell, 'retry-read');
    await waitText(shell, 'Bạn đang mất kết nối mạng');
    await click(shell, 'home');
    await waitText(shell, 'Chương 102 · Nhịp cầu đá', { exact: true });
    await shell.waitForFunction(() => document.querySelector('.book-card img')?.naturalWidth > 0);
    await shell.locator('.book-card').filter({ hasText: 'Đèn phố mưa' }).getByRole('button', { name: 'Thử lại' }).waitFor();
    await openDetails(shell);
    await desktop.evaluate(() => globalThis.keTruyenTest.setOffline(false));
    await click(shell, 'read');
    await waitText(shell, 'Đã lưu Chương 102 · Nhịp cầu đá');
    await click(shell, 'home');
    await click(shell, 'theme');
    assert.equal(await shell.locator('html').getAttribute('data-theme'), 'dark');
    await shell.screenshot({ path: path.join(cases, 'thu-vien-toi.png') });
  });

  await t.test('Bổ sung. Dán chương trước truyện, xác minh đăng nhập, truyện mẫu và chỉnh thông tin', async () => {
    const fresh = await fixture({ name: 'Truyện thêm từ chương' });
    t.after(() => fresh.close());
    await paste(shell, fresh.origin + '/chuong/2');
    await field(shell, 'title').waitFor();
    assert.equal(await field(shell, 'title').inputValue(), 'Truyện thêm từ chương');
    assert.equal((await field(shell, 'chapters').inputValue()).split('\n').length, 3);
    await submit(shell, 'save-preview');
    await waitText(shell, 'Chương 2 · Nhịp cầu đá');
    await click(shell, 'edit');
    await field(shell, 'title').fill('Tên do tôi sửa');
    await submit(shell, 'edit');
    await shell.getByRole('heading', { name: 'Tên do tôi sửa' }).waitFor();
    await click(shell, 'home');
    await paste(shell, fresh.origin + '/login');
    await waitText(shell, 'Trang yêu cầu đăng nhập');
    assert.equal(await field(shell, 'title').inputValue(), '');
    await click(shell, 'cancel-preview');
    await paste(shell, fresh.origin + '/tai-cham');
    await waitText(shell, 'Trang mất quá nhiều thời gian để phản hồi', { exact: true, timeout: 19000 });
    await click(shell, 'cancel-preview');
    const sampleData = await mkdtemp(path.join(tmpdir(), 'ke-truyen-demo-'));
    const sample = await launch(sampleData);
    try {
      await click(sample.shell, 'demo');
      await field(sample.shell, 'title').waitFor();
      assert.equal(await field(sample.shell, 'title').inputValue(), 'Đèn qua phố');
      await sample.shell.locator('#preview-cover').waitFor();
      await submit(sample.shell, 'save-preview');
      await sample.shell.getByRole('button', { name: /Chương 1 · Một ngọn đèn trong mưa/ }).click();
      await waitText(sample.shell, /Đã lưu Chương 1/);
    } finally { await sample.desktop.close(); }
  });

  await t.test('Bổ sung. Bổ sung chương cho thư viện cũ, sắp đúng thứ tự và chỉ ẩn vùng quảng cáo', async () => {
    const hostedPicker = await fixture({ chapterPicker: true });
    t.after(() => hostedPicker.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-old-catalog-'));
    const oldURL = hostedPicker.origin + '/chuong/2';
    const label = 'Chương 2 · Nhịp cầu đá';
    const legacy = new Library(path.join(profile, 'thu-vien.sqlite'));
    try {
      legacy.create({ title: 'Truyện đã lưu một chương' },
        { sourceUrl: oldURL, url: oldURL, input: oldURL, chapter: label, chapters: [{ url: oldURL, label }] }, null);
    } finally { legacy.db.close(); }
    const app = await launch(profile);
    try {
      await click(app.shell, 'card-read');
      await waitText(app.shell, 'Đã lưu ' + label);
      const options = await app.shell.locator('#reader-chapter option').allTextContents();
      assert.deepEqual(options.slice(1), ['Chương 1 · Mưa đầu mùa', label, 'Chương 3 · Buổi sớm']);
      assert.equal(await inReader(app.desktop, 'getComputedStyle(document.querySelector(".adsbygoogle")).display'), 'none');
      assert.notEqual(await inReader(app.desktop, 'getComputedStyle(document.querySelector("[data-page-number]")).display'), 'none');
      await click(app.shell, 'next');
      await waitText(app.shell, 'Đã lưu Chương 3 · Buổi sớm');
      await click(app.shell, 'previous');
      await waitText(app.shell, 'Đã lưu ' + label);
      await click(app.shell, 'home');
      await openDetails(app.shell, 'Truyện đã lưu một chương');
      assert.equal(await app.shell.locator('.chapter-list button').count(), 3);
    } finally { await app.desktop.close(); }
  });

  await t.test('Bổ sung. Mở đúng bộ từ link chương và bỏ chương của bộ được đề xuất', async () => {
    const source = await fixture({ zetCatalog: true });
    t.after(() => source.close());
    const series = source.origin + '/truyen-tranh/truyen-dang-doc';
    const options = [1, 2, 3].map(number => 'Chương ' + number + ' | ' + series + '/chuong-' + number);
    await click(shell, 'home');
    await paste(shell, series);
    await field(shell, 'title').waitFor();
    assert.equal(await field(shell, 'chapters').inputValue(), options.join('\n'));
    await click(shell, 'cancel-preview');
    await paste(shell, series + '/chuong-1');
    await field(shell, 'title').waitFor();
    assert.equal(await field(shell, 'title').inputValue(), 'Truyện đang đọc');
    assert.equal(await field(shell, 'chapters').inputValue(), options.join('\n'));
    await submit(shell, 'save-preview');
    await shell.getByRole('heading', { name: 'Truyện đang đọc', exact: true }).waitFor();
    assert.equal(await shell.locator('.chapter-list button').count(), 3);
    await click(shell, 'read');
    await waitText(shell, 'Đã lưu Chương 1');
    assert.equal(await inReader(desktop, 'location.href'), series + '/chuong-1');
    await click(shell, 'next');
    await waitText(shell, 'Đã lưu Chương 2');
    assert.equal(await inReader(desktop, 'location.href'), series + '/chuong-2');
  });

  await t.test('Bổ sung. Thu đủ chương qua nút tải thêm, cuộn và phân trang', async () => {
    const hosted = await fixture({ publicCatalogues: true });
    t.after(() => hosted.close());
    await click(shell, 'home');
    for (const [slug, count] of [['tai-them', 97], ['tai-khi-cuon', 97], ['phan-trang', 6]]) {
      const source = hosted.origin + '/truyen-tranh/' + slug;
      await paste(shell, source);
      await field(shell, 'title').waitFor();
      const chapters = (await field(shell, 'chapters').inputValue()).split('\n');
      assert.equal(chapters.length, count, slug);
      assert.equal(chapters[0], 'Chương 0 | ' + source + '/chap-10');
      assert.equal(chapters.at(-1), 'Chương ' + (count - 1) + ' | ' + source + '/chap-' + (count + 9));
      assert.equal(await inReader(desktop, 'document.body.dataset.expanded || ""'), '');
      await click(shell, 'cancel-preview');
    }
    await paste(shell, hosted.origin + '/truyen-tranh/trang-loi');
    await waitText(shell, 'Nguồn còn chương chưa tải.');
    assert.equal((await field(shell, 'chapters').inputValue()).split('\n').length, 4);
    await submit(shell, 'save-preview');
    await waitText(shell, '4/6 chương', { exact: true });
    await click(shell, 'refresh-chapters');
    await waitText(shell, 'Đã lưu các chương tìm được. Nguồn còn chương chưa tải.', { exact: true });
    assert.equal(await shell.locator('.chapter-list button').count(), 4);
  });

  await t.test('2.000 chương, chuyển hướng URL và giới hạn số lần ghi khi cuộn', async () => {
    const source = await fixture({ slashRedirect: true });
    t.after(() => source.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-large-catalog-'));
    const database = new Library(path.join(profile, 'thu-vien.sqlite'));
    const chapters = Array.from({ length: 2000 }, (_, index) => ({
      label: 'Chương ' + (index + 1), url: source.origin + '/chuong/' + (index + 1),
    }));
    const series = source.origin + '/truyen';
    try {
      const { book } = database.create({ title: 'Truyện thử 2.000 chương' }, { sourceUrl: series, url: series, chapters }, null);
      database.saveProgress(book.id, chapters[1995], null);
      assert.equal('chapters' in database.summary()[0], false);
    } finally { database.db.close(); }
    const app = await launch(profile);
    try {
      await openDetails(app.shell, 'Truyện thử 2.000 chương');
      const rows = app.shell.locator('.chapter-list button');
      assert.equal(await rows.count(), 100);
      await click(app.shell, 'more-chapters');
      assert.equal(await rows.count(), 200);
      await app.shell.getByRole('searchbox', { name: 'Tìm chương' }).fill('chuong 1996');
      assert.equal(await rows.count(), 1);
      await click(app.shell, 'chapter-order');
      await click(app.shell, 'chapter-jump');
      assert.match(await app.shell.locator(':focus').innerText(), /Chương 1996/);
      await click(app.shell, 'chapter-order');
      await app.shell.getByRole('searchbox', { name: 'Tìm chương' }).fill('chuong 2');
      await app.shell.getByRole('button', { name: 'Chương 2', exact: true }).click();
      await waitText(app.shell, 'Đã lưu Chương 2');
      assert.equal(await inReader(app.desktop, 'location.pathname'), '/chuong/2/');
      assert.equal(await app.shell.locator('#reader-chapter').inputValue(), '1');
      assert.equal(await app.shell.locator('[data-action=next]').isEnabled(), true);
      const writes = () => app.desktop.evaluate(() => globalThis.keTruyenTest.positionWrites());
      const before = await writes();
      await inReader(app.desktop, 'new Promise(resolve => { let i = 0; const timer = setInterval(() => {' +
        'scrollTo(0, 100 + i * 38); if (++i === 50) { clearInterval(timer); resolve(); } }, 100); })');
      const during = (await writes()) - before;
      assert.ok(during <= 1, 'Số lần ghi khi cuộn liên tục: ' + during);
      await waitText(app.shell, /Trang 3/);
      assert.equal((await writes()) - before, 1);
      await click(app.shell, 'next');
      await waitText(app.shell, 'Đã lưu Chương 3');
      console.log('Số lần ghi khi cuộn liên tục 5 giây: ' + during);
    } finally { await app.desktop.close(); }
  });

  await t.test('Quản lý trạng thái, nguồn dự phòng và hoàn tác xoá truyện', async () => {
    const primary = await fixture();
    const backup = await fixture({ host: 'localhost' });
    const offset = await fixture({ host: 'localhost', offset: 100 });
    t.after(() => Promise.all([primary.close(), backup.close(), offset.close()]));
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-management-'));
    const app = await launch(profile);
    const { shell, desktop } = app;
    try {
      await paste(shell, primary.origin + '/chuong/2');
      await field(shell, 'title').waitFor();
      await submit(shell, 'save-preview');
      await click(shell, 'edit');
      await field(shell, 'note').fill('Ghi chú đọc lại');
      await field(shell, 'rating').selectOption('5');
      await submit(shell, 'edit');
      await waitText(shell, 'Ghi chú đọc lại');
      await waitText(shell, 'Điểm 5/5');
      await shell.locator('#book-status').selectOption('completed');
      await waitText(shell, 'Đã cập nhật trạng thái.');
      for (const source of [backup, offset]) {
        await click(shell, 'add-source');
        await field(shell, 'url').fill(source.origin + '/truyen');
        await submit(shell, 'source');
        await shell.getByRole('button', { name: 'Lưu nguồn dự phòng' }).waitFor();
        await submit(shell, 'save-preview');
        await shell.locator('.source-list').getByText(source.origin + '/truyen', { exact: true }).waitFor();
      }
      primary.state.oldBroken = true;
      await click(shell, 'read');
      await waitText(shell, 'Link cũ không còn hoạt động');
      await click(shell, 'backup-read');
      await waitText(shell, /Đã lưu Chương 2/);
      assert.equal(await inReader(desktop, 'location.href'), backup.origin + '/chuong/2');
      await click(shell, 'home');
      await shell.locator('#shelf-filter').selectOption('dropped');
      await shell.locator('.book-card').waitFor({ state: 'hidden' });
      await shell.locator('#shelf-filter').selectOption('completed');
      await openDetails(shell);
      await click(shell, 'remove-source');
      await shell.locator('.source-list').getByText(backup.origin + '/truyen', { exact: true }).waitFor({ state: 'hidden' });
      await click(shell, 'backup-read');
      await waitText(shell, 'Chọn chương tương ứng');
      await shell.getByRole('button', { name: /Chương 102/ }).click();
      await waitText(shell, /Đã lưu Chương 102/);
      assert.equal(await inReader(desktop, 'location.href'), offset.origin + '/chuong/102');
      await click(shell, 'home');
      await openDetails(shell);
      await click(shell, 'ask-remove');
      await click(shell, 'confirm-remove');
      await shell.locator('.book-card').waitFor({ state: 'hidden' });
      await shell.getByRole('button', { name: 'Hoàn tác' }).click();
      await openDetails(shell);
      await waitText(shell, 'Ghi chú đọc lại');
    } finally { await desktop.close(); }
  });

  await t.test('Phím chuyển chương, toàn màn hình và chương đã đọc', async () => {
    const source = await fixture();
    t.after(() => source.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-reader-controls-'));
    const app = await launch(profile);
    const { shell, desktop } = app;
    const press = (key, embedded) => desktop.evaluate(({ BrowserWindow }, { key, embedded }) => {
      const window = BrowserWindow.getAllWindows()[0];
      const web = embedded ? globalThis.keTruyenTest.web() : window.webContents;
      window.focus();
      web.focus();
      web.sendInputEvent({ type: 'keyDown', keyCode: key });
      web.sendInputEvent({ type: 'keyUp', keyCode: key });
    }, { key, embedded });
    try {
      await paste(shell, source.origin + '/truyen');
      await field(shell, 'title').waitFor();
      await submit(shell, 'save-preview');
      await shell.getByRole('button', { name: /Chương 1 · Mưa đầu mùa/ }).click();
      await waitText(shell, /Đã lưu Chương 1/);
      await press('Right', true);
      await waitText(shell, /Đã lưu Chương 2/);
      await press('F11', false);
      await shell.locator('#reader-controls').waitFor({ state: 'hidden' });
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), true);
      await press('Escape', true);
      await shell.locator('#reader-controls').waitFor();
      await press('Left', false);
      await waitText(shell, /Đã lưu Chương 1/);
      await click(shell, 'reader-settings');
      await shell.locator('#reader-scope').evaluate(input => { input.dataset.previous = 'true'; });
      await shell.locator('#reader-scope').selectOption('local');
      await shell.locator('#reader-scope:not([data-previous])').waitFor();
      const height = await inReader(desktop, 'document.querySelector("main").getBoundingClientRect().height');
      await shell.locator('[data-pref=night]').evaluate(input => { input.dataset.previous = 'true'; });
      await shell.locator('[data-pref=night]').check();
      await shell.locator('[data-pref=night]:not([data-previous])').waitFor();
      assert.equal(await inReader(desktop, 'getComputedStyle(document.documentElement).filter'), 'none');
      assert.deepEqual(await inReader(desktop, '(() => { const overlay = getComputedStyle(document.documentElement, "::after");' +
        'return [overlay.position, overlay.pointerEvents, overlay.mixBlendMode]; })()'), ['fixed', 'none', 'multiply']);
      assert.equal(await inReader(desktop, 'document.querySelector("main").getBoundingClientRect().height'), height);
      await click(shell, 'close-reader-panel');
      await click(shell, 'toggle-scroll');
      await waitText(shell, 'Dừng cuộn');
      assert.equal(await inReader(desktop, 'new Promise(resolve => { let elapsed = 0; const timer = setInterval(() => {' +
        'if(window.scrollY > 0 || ++elapsed >= 40){clearInterval(timer);resolve(window.scrollY > 0);}},25);})'), true);
      await inReader(desktop, 'window.dispatchEvent(new WheelEvent("wheel"))');
      await waitText(shell, 'Cuộn tự động');
      const point = await inReader(desktop, '(() => { window.scrollTo(0,0); const next = document.getElementById("next");' +
        'const {left,top,width,height}=next.getBoundingClientRect();const x=Math.round(left+width/2),y=Math.round(top+height/2);' +
        'return {x,y,hit:document.elementFromPoint(x,y)?.id}; })()');
      assert.equal(point.hit, 'next');
      await desktop.evaluate((_electron, point) => {
        const web = globalThis.keTruyenTest.web();
        web.focus();
        const { x, y } = point;
        for (const type of ['mouseDown', 'mouseUp']) web.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
      }, point);
      await waitText(shell, /Đã lưu Chương 2/);
      await click(shell, 'reader-settings');
      await shell.locator('[data-pref=night]').evaluate(input => { input.dataset.previous = 'true'; });
      await shell.locator('[data-pref=night]').uncheck();
      await shell.locator('[data-pref=night]:not([data-previous])').waitFor();
      assert.equal(await inReader(desktop, 'getComputedStyle(document.documentElement, "::after").content'), 'none');
      await click(shell, 'home');
      await openDetails(shell);
      assert.equal(await shell.locator('.chapter-list .chapter-read').count(), 1);
      const second = shell.locator('.chapter-list [data-index="1"]');
      await second.click({ button: 'right' });
      await click(shell, 'read-through');
      await shell.locator('.chapter-list .chapter-read').nth(1).waitFor();
      await second.click({ button: 'right' });
      await click(shell, 'unmark-read');
      await shell.locator('.chapter-list .chapter-read').nth(1).waitFor({ state: 'hidden' });
    } finally { await desktop.close(); }
  });

  await t.test('Phát hiện chương mới một lần và giữ tiến độ khi nguồn lỗi', async () => {
    const source = await fixture();
    t.after(() => source.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-updates-'));
    const app = await launch(profile);
    const { shell, desktop } = app;
    try {
      await paste(shell, source.origin + '/chuong/2');
      await field(shell, 'title').waitFor();
      await submit(shell, 'save-preview');
      await click(shell, 'home');
      source.state.chapterCount = 4;
      await click(shell, 'check-updates');
      await waitText(shell, '1 chương mới', { exact: true });
      await click(shell, 'check-updates');
      await waitText(shell, 'Đã kiểm tra 1 truyện · Có cập nhật 0');
      assert.equal(await shell.locator('.new-chapters').innerText(), '1 chương mới');
      await click(shell, 'updates');
      await shell.getByRole('heading', { name: 'Có cập nhật', exact: true }).waitFor();
      await openDetails(shell);
      assert.equal(await shell.locator('.chapter-list button').count(), 4);
      await click(shell, 'home');
      await shell.locator('.new-chapters').waitFor({ state: 'hidden' });
      source.state.temporaryError = true;
      await click(shell, 'check-updates');
      await waitText(shell, /Nguồn gặp lỗi 1/);
      assert.equal(await shell.locator('.book-status').count(), 0);
      source.state.oldBroken = true;
      await click(shell, 'check-updates');
      await waitText(shell, 'Link cũ không còn hoạt động');
      assert.match(await shell.locator('.book-card').innerText(), /Chương 2/);
    } finally { await desktop.close(); }
  });

  await t.test('Gợi ý clipboard, mở deep link để xem trước và nhập bookmark có chọn', async () => {
    const first = await fixture();
    const second = await fixture({ name: 'Truyện từ bookmark' });
    t.after(() => Promise.all([first.close(), second.close()]));
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-quick-add-'));
    const file = path.join(profile, 'bookmark.html');
    const firstUrl = first.origin + '/truyen';
    const secondUrl = second.origin + '/truyen';
    await writeFile(file, '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><A HREF="' + firstUrl + '">Đã có</A>' +
      '<DT><A HREF="' + secondUrl + '">Truyện thứ hai</A><DT><A HREF="' + second.origin + '/mat">Link hỏng</A>' +
      '<DT><A HREF="javascript:alert(1)">Bỏ qua JavaScript</A></DL>');
    const app = await launch(profile);
    const { shell, desktop } = app;
    try {
      const suggest = url => desktop.evaluate((_electron, text) => globalThis.keTruyenTest.suggestClipboard(text), url);
      await suggest(firstUrl);
      await waitText(shell, 'Thêm truyện từ link vừa sao chép?');
      await click(shell, 'clipboard-skip');
      await suggest(firstUrl);
      await shell.locator('#quick-add-toast').waitFor({ state: 'hidden' });
      const link = 'ke-truyen://add?url=' + encodeURIComponent(firstUrl);
      await desktop.evaluate(({ app }, target) => { app.emit('second-instance', {}, [target]); }, link);
      await field(shell, 'title').waitFor();
      await click(shell, 'cancel-preview');
      await shell.getByRole('heading', { name: 'Thư viện', exact: true }).waitFor();
      assert.equal(await shell.locator('.book-card').count(), 0);
      await desktop.evaluate(({ app }, target) => { app.emit('second-instance', {}, [target]); }, link);
      await field(shell, 'title').waitFor();
      await submit(shell, 'save-preview');
      await shell.getByRole('heading', { name: 'Đèn phố mưa', exact: true }).waitFor();
      await desktop.evaluate(({ dialog }, selected) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
      }, file);
      await click(shell, 'settings');
      await click(shell, 'pick-bookmarks');
      await shell.getByRole('heading', { name: 'Nhập bookmark' }).waitFor();
      assert.equal(await shell.locator('.bookmark-list input').count(), 2);
      await click(shell, 'bookmark-all');
      await click(shell, 'bookmark-import');
      await waitText(shell, 'Đã thêm 1 · Bỏ qua 0 · Gặp lỗi 1');
      assert.equal(await shell.locator('.bookmark-list input').count(), 1);
      await click(shell, 'settings');
      await click(shell, 'retry-bookmarks');
      await waitText(shell, 'Link hỏng');
      await click(shell, 'home');
      await shell.getByRole('button', { name: 'Truyện từ bookmark', exact: true }).waitFor();
    } finally { await desktop.close(); }
  });

  await t.test('Hiển thị biểu đồ 12 tuần và truyện đọc nhiều ở giao diện sáng và tối', async () => {
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-statistics-ui-'));
    const library = new Library(path.join(profile, 'thu-vien.sqlite'));
    const url = 'ke-truyen-mau://thu-vien/chuong-1';
    const series = 'ke-truyen-mau://thu-vien/den-qua-pho';
    try {
      const { book } = library.create({ title: 'Truyện có thống kê' },
        { url: series, sourceUrl: series, chapters: [{ label: 'Chương 1', url }] }, null);
      library.db.prepare('INSERT INTO reading_sessions(book_id, url_key, started_at, seconds) VALUES (?, ?, ?, ?)')
        .run(book.id, url, Date.now(), 120);
      library.markRead(book.id, [url]);
    } finally { library.db.close(); }
    const app = await launch(profile);
    try {
      await click(app.shell, 'statistics');
      await app.shell.getByRole('heading', { name: 'Thống kê', exact: true }).waitFor();
      assert.equal(await app.shell.locator('.weekly-chart rect').count(), 12);
      await app.shell.getByText('Truyện có thống kê', { exact: true }).waitFor();
      await waitText(app.shell, '2 phút', { exact: true });
      await click(app.shell, 'theme');
      await app.shell.locator('html[data-theme=dark]').waitFor();
      assert.equal(await app.shell.locator('.weekly-chart rect').count(), 12);
      await app.shell.screenshot({ path: path.join(cases, 'thong-ke-toi.png') });
    } finally { await app.desktop.close(); }
  });

  await t.test('Quy tắc dữ liệu hoạt động trong isolated world trên trang mẫu', async () => {
    const source = await fixture({ siteRuleLayout: true });
    t.after(() => source.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-site-rules-'));
    const app = await launch(profile);
    const { shell, desktop } = app;
    const rules = siteFor('https://www.truyenqq.com.vn');
    const areas = [chapterAreaSelector, ...rules.chapterAreas].join(', ');
    const run = (fn, args) => desktop.evaluate((_electron, code) =>
      globalThis.keTruyenTest.web().executeJavaScriptInIsolatedWorld(1001, [{ code }]),
    '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')');
    try {
      const series = source.origin + '/mau-quy-tac';
      await paste(shell, series);
      await field(shell, 'title').waitFor();
      const catalogue = await run(collectPageChapters, [null, areas, 0, rules.chapterUrlPattern]);
      assert.deepEqual(catalogue.chapters.map(chapter => chapter.label), ['Chương 7', 'Chương 8']);
      await click(shell, 'cancel-preview');
      await shell.getByRole('heading', { name: 'Thư viện', exact: true }).waitFor();
      await paste(shell, series + '/chapter-7');
      await field(shell, 'title').waitFor();
      const metadata = await run(inspectPage, [null, areas, rules.chapterUrlPattern, rules.chapterPicker]);
      assert.equal(metadata.chapter, 'Chương 7');
      assert.equal(metadata.source, series);
    } finally { await desktop.close(); }
  });

  await t.test('Thêm truyện từ Chương 3 hỗ trợ bật hoặc bỏ đánh dấu hai chương trước', async () => {
    const first = await fixture();
    const second = await fixture({ name: 'Truyện bỏ đánh dấu' });
    t.after(() => Promise.all([first.close(), second.close()]));
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-unread-preview-'));
    const { shell, desktop } = await launch(profile);
    try {
      for (const [source, mark] of [[first, true], [second, false]]) {
        await paste(shell, source.origin + '/chuong/3');
        await field(shell, 'markPrevious').waitFor();
        assert.equal(await field(shell, 'markPrevious').isChecked(), true);
        if (!mark) await field(shell, 'markPrevious').uncheck();
        await submit(shell, 'save-preview');
        await waitText(shell, 'Còn ' + (mark ? 1 : 3) + ' chương chưa đọc');
        const marked = await shell.locator('.chapter-list .chapter-read').evaluateAll(rows => rows.map(row => row.dataset.index));
        assert.deepEqual(marked, mark ? ['0', '1'] : []);
        await click(shell, 'home');
        await shell.getByRole('heading', { name: 'Thư viện', exact: true }).waitFor();
      }
    } finally { await desktop.close(); }
  });

  await t.test('Trang thêm ảnh gần cuối chỉ đánh dấu và tự mở chương sau khi ổn định', async () => {
    const source = await fixture({ lazyChapter: true });
    t.after(() => source.close());
    const profile = await mkdtemp(path.join(tmpdir(), 'ke-truyen-lazy-chapter-'));
    const { shell, desktop } = await launch(profile);
    let db;
    try {
      await paste(shell, source.origin + '/truyen');
      await field(shell, 'title').waitFor();
      await submit(shell, 'save-preview');
      await shell.getByRole('button', { name: /Chương 1 · Mưa đầu mùa/ }).click();
      await waitText(shell, /Đã lưu Chương 1/);
      await click(shell, 'reader-settings');
      const setting = shell.locator('[data-pref=autoNext]');
      await setting.evaluate(input => { input.dataset.previous = 'true'; });
      await setting.check();
      await shell.locator('[data-pref=autoNext]:not([data-previous])').waitFor();
      await click(shell, 'close-reader-panel');
      db = new DatabaseSync(path.join(profile, 'thu-vien.sqlite'), { readOnly: true });
      const marks = () => db.prepare('SELECT count(*) AS total FROM read_chapters').get().total;
      const initialHeight = await inReader(desktop, 'document.documentElement.scrollHeight');
      await inReader(desktop, 'window.scrollTo(0, document.documentElement.scrollHeight)');
      assert.equal(await inReader(desktop, 'new Promise(resolve => {' +
        'const limit = Date.now()+2000;const poll=setInterval(()=>{if(document.querySelector("#lazy-image") || Date.now()>limit){' +
        'clearInterval(poll);resolve(Boolean(document.querySelector("#lazy-image")));}},25);})'), true);
      await shell.waitForTimeout(4600);
      assert.equal(await shell.locator('[data-action=end-next]').count(), 0);
      assert.equal(await inReader(desktop, 'location.pathname'), '/chuong/1');
      assert.equal(marks(), 0);
      source.state.finishLazyImage();
      const loadedHeight = await inReader(desktop, 'new Promise(resolve => {const image=document.querySelector("#lazy-image");' +
        'if(image.complete)resolve(document.documentElement.scrollHeight);else image.addEventListener("load",()=>resolve(document.documentElement.scrollHeight),{once:true});' +
        'setTimeout(()=>resolve(0),2500);})');
      assert.ok(loadedHeight > initialHeight);
      await inReader(desktop, 'window.scrollTo(0, document.documentElement.scrollHeight)');
      await shell.locator('[data-action=end-next]').waitFor();
      await waitText(shell, /Mở sau [123] giây/);
      assert.equal(marks(), 1);
      await waitText(shell, /Đã lưu Chương 2/);
      assert.equal(await inReader(desktop, 'location.pathname'), '/chuong/2');
    } finally {
      source.state.finishLazyImage();
      db?.close();
      await desktop.close();
    }
  });
});
