const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtemp, mkdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { fixture } = require('./fixtures');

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
});
