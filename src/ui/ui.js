const api = window.shelf;
const host = document.querySelector('#app');
const toast = document.querySelector('#toast');
const state = { screen: 'library', tab: 'all', query: '', books: [], theme: 'light' };
const demoCover = 'assets/bia-mau.webp';
const messages = {
  gone: 'Link cũ không còn hoạt động',
  offline: 'Bạn đang mất kết nối mạng',
  timeout: 'Trang mất quá nhiều thời gian để phản hồi',
  login: 'Trang yêu cầu đăng nhập',
  blocked: 'Trang đang từ chối truy cập',
  unavailable: 'Hiện không kết nối được với nguồn truyện',
  error: 'Không thể mở trang lúc này',
};
const paths = {
  brand: '<path d="M3 18V5h5a4 4 0 0 1 4 4v11a4 4 0 0 0-4-2H3Zm18 0V5h-5a4 4 0 0 0-4 4v11a4 4 0 0 1 4-2h5Z"/><path d="M6 9h2m8 0h2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.4"/><path d="m16 16 4 4"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 6 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.8 1.8m2.2 4.2a4 4 0 0 0-6 0l-3.3 3.3a4 4 0 0 0 5.7 5.7l1.8-1.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  prev: '<path d="m15 6-6 6 6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19"/>',
  moon: '<path d="M20.5 15A8.8 8.8 0 0 1 9 3.5 8.8 8.8 0 1 0 20.5 15Z"/>',
  edit: '<path d="m14 6 4 4M4 20l5-.8L20 8a2.8 2.8 0 0 0-4-4L5 15Z"/>',
  reload: '<path d="M20 7v5h-5M4 17v-5h5m-4-3a8 8 0 0 1 13-3l2 3m-16 6 2 3a8 8 0 0 0 13-3"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  status: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3h.01"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};

const icon = (name, className = '') => '<svg class="icon ' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const button = (action, caption, glyph, kind = 'button', data = '') =>
  '<button type="button" class="' + kind + '" data-action="' + action + '" ' + data + '>' +
  (glyph ? icon(glyph) : '') + '<span>' + escape(caption) + '</span></button>';
const domain = url => {
  try { return url.startsWith('ke-truyen-mau:') ? 'Truyện mẫu' : new URL(url).hostname; }
  catch { return ''; }
};
const cover = book => book.hasCover ?
  '<img src="ke-truyen-cover://book/' + book.id + '?v=' + encodeURIComponent(book.coverUrl) + '" alt="">' :
  '<div class="no-cover">' + icon('brand') + '</div>';

function sidebar() {
  return '<aside class="sidebar">' +
    '<button class="brand" data-action="home" title="Kệ Truyện"><span class="brand-icon"><img src="assets/icon.svg" alt="">' +
    '</span><span>Kệ Truyện</span></button>' +
    '<nav aria-label="Điều hướng thư viện">' +
    button('home', 'Thư viện', 'grid', 'nav-button ' + (state.tab === 'all' ? 'selected' : '')) +
    button('reading', 'Đang đọc', 'clock', 'nav-button ' + (state.tab === 'reading' ? 'selected' : '')) +
    '</nav><div class="sidebar-bottom">' +
    button('theme', state.theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối', state.theme === 'dark' ? 'sun' : 'moon', 'nav-button') +
    '</div></aside>';
}

function pasteBox(action, placeholder, value = '') {
  return '<form class="paste-form ' + (action === 'add' ? 'hero-form' : '') + '" data-form="' + action + '">' +
    '<label class="paste-field">' + icon('link') + '<span class="sr-only">' + escape(placeholder) + '</span>' +
    '<input type="text" inputmode="url" spellcheck="false" autocomplete="off" name="url" placeholder="' +
    escape(placeholder) + '" value="' + escape(value) + '" required></label>' +
    '<button type="submit" class="button primary">' + icon(action === 'add' ? 'plus' : 'right') +
    '<span>' + (action === 'add' ? 'Thêm truyện' : 'Xem trước') + '</span></button></form>';
}

function statusBox(problem, details = false) {
  if (!problem) return '';
  return '<div class="status-box ' + (problem.kind === 'gone' ? 'is-gone' : '') + '" role="status">' + icon('status') +
    '<span>' + escape(messages[problem.kind]) + '</span>' +
    (details && problem.kind === 'gone' ? button('replace', 'Dán link mới', 'link', 'text-button') : '') +
    (details && problem.kind !== 'gone' ? button('check', 'Thử lại', 'reload', 'text-button') : '') +
    '</div>';
}

function bookCard(book) {
  return '<article class="book-card">' +
    '<button class="cover-button" type="button" data-action="details" data-id="' + book.id + '" aria-label="Mở ' + escape(book.title) + '">' +
    cover(book) + '</button><div class="book-info"><h3><button type="button" data-action="details" data-id="' + book.id + '">' +
    escape(book.title) + '</button></h3><p class="book-progress">' + escape(book.progress?.label || 'Chưa đọc chương nào') + '</p>' +
    (book.problem ? '<p class="book-status ' + (book.problem.kind === 'gone' ? 'is-gone' : '') + '">' +
      icon('status') + escape(messages[book.problem.kind]) + '</p>' : '') +
    '<div class="book-actions">' +
    button('card-read', 'Đọc tiếp', 'right', 'text-button', 'data-id="' + book.id + '"') +
    (book.problem ? button(book.problem.kind === 'gone' ? 'card-replace' : 'card-check',
      book.problem.kind === 'gone' ? 'Dán link mới' : 'Thử lại', '', 'text-button', 'data-id="' + book.id + '"') : '') +
    '</div></div></article>';
}

function normalized(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLocaleLowerCase('vi');
}

function shelfContent() {
  const source = state.tab === 'reading' ? state.books.filter(book => book.readAt).sort((a, b) => b.readAt - a.readAt) : state.books;
  const filtered = source.filter(book => normalized(book.title).includes(normalized(state.query.trim())));
  const heading = state.tab === 'reading' ? 'Đọc gần đây' : 'Tất cả truyện';
  const empty = state.query.trim() ? '<div class="empty compact">' + icon('search') +
    '<div><h3>Không tìm thấy truyện</h3><p>Thử tìm bằng một phần tên truyện.</p></div></div>' :
    '<div class="empty"><div class="empty-icon">' + icon(state.tab === 'reading' ? 'clock' : 'brand') +
    '</div><div><h3>' + (state.tab === 'reading' ? 'Bạn chưa đọc truyện nào' : 'Kệ truyện đang trống') +
    '</h3><p>' + (state.tab === 'reading' ? 'Truyện sẽ xuất hiện ở đây sau khi bạn mở đọc.' : 'Những truyện bạn lưu sẽ xuất hiện ở đây.') + '</p></div></div>';
  return '<div class="section-head"><h2>' + heading + '</h2><span>' + filtered.length + ' truyện</span></div>' +
    (filtered.length ? '<div class="book-grid">' + filtered.map(bookCard).join('') + '</div>' : empty) +
    (!source.length && !state.query && state.tab === 'all' ?
      '<div class="demo-row"><img src="' + demoCover + '" alt=""><div><h3>Đèn qua phố</h3><p>Truyện mẫu có sẵn để thử trình đọc.</p></div>' +
      button('demo', 'Mở truyện mẫu', 'right', 'button secondary') + '</div>' : '');
}

function libraryScreen() {
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner">' +
    '<header class="top"><h1>' + (state.tab === 'reading' ? 'Đang đọc' : 'Thư viện') + '</h1>' +
    '<label class="search">' + icon('search') + '<input id="query" type="search" aria-label="Tìm truyện theo tên" placeholder="Tìm truyện theo tên" value="' +
    escape(state.query) + '"><kbd>Ctrl K</kbd></label></header>' +
    '<section class="hero" aria-labelledby="add-title"><div class="hero-content"><div class="hero-icon">' + icon('link') +
    '</div><h2 id="add-title">Thêm truyện bằng link</h2><p>Lưu truyện từ nguồn bạn đọc và mở lại đúng chương đang dở.</p>' +
    pasteBox('add', 'Dán link truyện hoặc chương') + '</div></section>' +
    '<section id="shelf-content" class="shelf">' + shelfContent() + '</section></div></main></div>';
}

function chapterList(book) {
  if (!book.chapters.length) return '<p class="muted">Nguồn này chưa có danh sách chương.</p>';
  return '<div class="chapter-list">' + book.chapters.map((chapter, index) =>
    '<button type="button" data-action="chapter" data-index="' + index + '"><span>' + escape(chapter.label) + '</span>' +
    (chapter.url === book.progress?.url ? '<small>Đọc gần nhất</small>' : '') + icon('chevron') + '</button>').join('') + '</div>';
}

function chapterCount(chapters, total) {
  return (total > chapters.length ? chapters.length + '/' + total : chapters.length) + ' chương';
}

function incompleteCatalogue(incomplete) {
  return incomplete ? '<p class="muted catalogue-note">Nguồn còn chương chưa tải.</p>' : '';
}

function detailsScreen() {
  const book = state.book;
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    button('home', 'Quay lại thư viện', 'back', 'text-button back-link') +
    '<div class="details-head"><div class="detail-cover">' + cover(book) + '</div><div class="detail-text">' +
    '<div class="origin">' + icon('link') + escape(domain(book.sourceUrl)) + '</div>' +
    '<h1>' + escape(book.title) + '</h1>' + (book.author ? '<p class="author">' + escape(book.author) + '</p>' : '') +
    (book.description ? '<p class="description">' + escape(book.description) + '</p>' : '') +
    '<p class="detail-progress">' + icon('clock') + escape(book.progress?.label || 'Chưa đọc chương nào') + '</p>' +
    '<div class="row actions">' + button('read', 'Đọc tiếp', 'right', 'button primary') +
    button('replace', 'Đổi link', 'link', 'button secondary') + button('edit', 'Sửa thông tin', 'edit', 'button secondary') + '</div>' +
    '</div></div>' + statusBox(book.problem, true) +
    '<section class="detail-section"><div class="section-head"><h2>Danh sách chương</h2><span>' +
    chapterCount(book.chapters, book.catalogue?.total) + '</span>' +
    button('refresh-chapters', 'Làm mới danh sách', 'reload', 'text-button chapter-refresh') + '</div>' +
    incompleteCatalogue(book.catalogue?.incomplete) + chapterList(book) + '</section><div class="source-line"><div><strong>Link nguồn</strong><p>' +
    escape(book.sourceUrl) + '</p></div>' + button('check', 'Kiểm tra link', 'reload', 'text-button') + '</div></div></main></div>';
}

function fields(data, adding) {
  const list = (data.chapters || []).map(chapter => chapter.label + ' | ' + chapter.url).join('\n');
  return '<label>Tên truyện <span class="required">*</span><input name="title" required maxlength="220" value="' +
    escape(data.title) + '" placeholder="Nhập tên truyện"></label><label>Tác giả<input name="author" maxlength="220" value="' +
    escape(data.author) + '" placeholder="Thêm tên tác giả"></label><label>Mô tả<textarea name="description" rows="3" maxlength="4000" placeholder="Thêm mô tả">' +
    escape(data.description) + '</textarea></label><label>Link ảnh bìa<input name="coverUrl" type="text" inputmode="url" value="' +
    escape(data.coverUrl) + '" placeholder="Dán link ảnh bìa"></label>' +
    (adding ? '<details class="chapter-editor" ' + (list ? 'open' : '') + '><summary>Danh sách chương (' +
      (data.chapters?.length || 0) + ')</summary><label>Mỗi dòng theo mẫu Tên chương | URL<textarea name="chapters" rows="4" spellcheck="false">' +
      escape(list) + '</textarea></label></details>' : '');
}

function dialogScreen() {
  const book = state.book;
  const edit = state.screen === 'edit';
  const replace = state.screen === 'replace';
  const heading = edit ? 'Sửa thông tin' : replace ? 'Đổi link nguồn' : 'Chọn chương tương ứng';
  const manual = '<form class="stack" data-form="choose"><label>Link chương tương ứng<input name="url" type="text" inputmode="url" required placeholder="https://…"></label>' +
    '<label>Tên chương<input name="chapter" maxlength="220" required value="' + escape(book.progress?.label) + '"></label>' +
    '<button class="button primary" type="submit">' + icon('right') + 'Mở chương này</button></form>';
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    button('back-details', 'Quay lại chi tiết', 'back', 'text-button back-link') +
    '<section class="editor panel"><h1>' + heading + '</h1>' +
    (edit ? '<p class="muted">' + escape(book.title) + '</p><form data-form="edit" class="stack">' + fields(book, false) +
      '<button class="button primary" type="submit">' + icon('check') + 'Lưu thông tin</button></form>' :
      replace ? '<p class="muted">Dán địa chỉ nguồn mới cho <strong>' + escape(book.title) + '</strong>.</p>' +
        pasteBox('replace', 'Dán link truyện hoặc chương mới', state.replacement || '') :
        '<p class="muted">Chương đã lưu <strong>' + escape(book.progress?.label) +
        '</strong>. Hãy chọn chương tương ứng ở nguồn mới.</p>' + chapterList(book) + manual) +
    '<p id="form-error" class="inline-error" role="alert" hidden></p></section></div></main></div>';
}

function previewBody() {
  const data = state.preview;
  if (!data) return '<p class="muted loading"><span class="spinner"></span>Đang tải thông tin và danh sách chương…</p>';
  let problem = '';
  if (data.kind !== 'ok') {
    const title = data.kind === 'gone' ? 'Trang trả về 404 hoặc 410' : messages[data.kind];
    problem = '<div class="status-box">' + icon('status') + '<span>' + escape(title) + '</span></div>';
  }
  if (!data.editable) return problem + button('retry-preview', 'Thử lại', 'reload', 'button secondary');
  if (state.replace) {
    return problem + '<div class="preview-result"><p class="muted">Tên trên nguồn mới</p><h2>' + escape(data.title || 'Chưa nhận diện được tên truyện') +
      '</h2><p>' + escape(domain(data.sourceUrl)) + '</p><p>' + chapterCount(data.chapters, data.chapterCount) + '</p></div>' +
      incompleteCatalogue(data.catalogueIncomplete) +
      '<p class="muted">Thông tin và tiến độ của <strong>' + escape(state.book.title) + '</strong> sẽ được giữ.' +
      (state.book.progress ? ' Chương đã lưu là <strong>' + escape(state.book.progress.label) + '</strong>.' : '') +
      '</p><form data-form="save-preview"><button type="submit" class="button primary">' + icon('check') + 'Xác nhận đổi link</button></form>';
  }
  return problem + incompleteCatalogue(data.catalogueIncomplete) +
    (!data.title ? '<p class="muted">Hãy nhập tên truyện để lưu trang này.</p>' : '') +
    '<form class="stack" data-form="save-preview"><img id="preview-cover" class="preview-cover" alt="Ảnh bìa tìm thấy" ' +
      (state.previewCover ? 'src="' + escape(state.previewCover) + '"' : 'hidden') + '>' +
    fields(data, true) + '<button type="submit" class="button primary">' + icon('check') + 'Lưu truyện</button></form>';
}

function previewScreen() {
  return '<div class="browser-layout preview-layout"><header class="reader-top">' +
    button('cancel-preview', state.replace ? 'Quay lại đổi link' : 'Thư viện', 'back', 'button plain') +
    '<div class="web-address">' + icon('link') + '<span id="web-address">' + escape(state.preview?.url || state.url) + '</span></div></header>' +
    '<div class="preview-columns"><aside class="preview-panel"><div class="preview-heading"><h1>' +
    (state.replace ? 'Xem trước link mới' : 'Thêm truyện') + '</h1><p>' +
    (state.replace ? 'Kiểm tra trang trước khi xác nhận.' : 'Kiểm tra thông tin trước khi lưu.') +
    '</p></div><div id="preview-body">' + previewBody() + '</div><p id="form-error" class="inline-error" role="alert" hidden></p></aside>' +
    '<div id="web-surface" class="web-surface" aria-label="Trang xem trước"></div></div></div>';
}

function readerToolbar() {
  const book = state.book;
  const selected = book.chapters.findIndex(chapter => chapter.url === state.url);
  const browse = book.chapters.length ? '<div class="chapter-controls">' +
    button('previous', 'Chương trước', 'prev', 'icon-button', 'title="Chương trước" aria-label="Chương trước"' + (selected < 1 ? ' disabled' : '')) +
    '<select id="reader-chapter" aria-label="Chọn chương"><option value=""' + (selected < 0 ? ' selected' : '') +
    '>Chọn chương</option>' + book.chapters.map((chapter, index) => '<option value="' + index + '"' +
      (index === selected ? ' selected' : '') + '>' + escape(chapter.label) + '</option>').join('') + '</select>' +
    button('next', 'Chương sau', 'chevron', 'icon-button', 'title="Chương sau" aria-label="Chương sau"' +
      (selected < 0 || selected === book.chapters.length - 1 ? ' disabled' : '')) + '</div>' : '';
  return '<header class="reader-top">' + button('home', 'Thư viện', 'back', 'button plain') +
    '<div class="reader-title"><strong>' + escape(book.title) + '</strong><span>' + escape(domain(state.url)) + '</span></div>' +
    browse + button('retry-read', 'Tải lại', 'reload', 'icon-button', 'title="Tải lại" aria-label="Tải lại"') +
    button('toggle-mark', 'Chỉnh tiến độ', 'edit', 'button secondary', state.problem || state.loading ? 'disabled' : '') + '</header>';
}

function readerStatus() {
  const problem = state.problem;
  if (state.loading) return '<div class="read-notice loading"><span class="spinner"></span>Đang tải trang…</div>';
  if (problem) return '<div class="read-notice problem" role="status">' + icon('status') + escape(messages[problem.kind]) + ' ' +
    (problem.kind === 'gone' ? button('replace', 'Dán link mới', 'link', 'text-button') :
      button('retry-read', 'Thử lại', 'reload', 'text-button')) + '</div>';
  const text = state.chapter ? 'Đã lưu ' + state.chapter : 'Có thể lưu chương bằng nút Chỉnh tiến độ.';
  return '<div class="read-notice"><span id="saved-progress">' + escape(text) + '</span></div>';
}

function markRow() {
  return state.mark ? '<form class="mark-row" data-form="mark"><label for="mark-chapter">Chương đang đọc</label>' +
    '<input id="mark-chapter" name="chapter" value="' + escape(state.chapter || state.book.progress?.label) + '" required maxlength="220">' +
    '<button type="submit" class="button primary">' + icon('check') + 'Lưu tiến độ</button>' +
    button('toggle-mark', 'Đóng', 'close', 'icon-button', 'aria-label="Đóng chỉnh tiến độ"') +
    '<span id="form-error" class="inline-error" role="alert" hidden></span></form>' : '';
}

function readerScreen() {
  return '<div class="browser-layout"><div id="reader-controls">' + readerToolbar() + readerStatus() +
    '<div id="mark-controls">' + markRow() + '</div></div><div id="web-surface" class="web-surface" aria-label="Trang đọc truyện"></div></div>';
}

let observer;
function refreshBounds() {
  const el = document.querySelector('#web-surface');
  if (!el) return;
  const { x, y, width, height } = el.getBoundingClientRect();
  void api.bounds({ x, y, width, height });
}

function render() {
  observer?.disconnect();
  const screens = {
    library: libraryScreen, details: detailsScreen, replace: dialogScreen, choose: dialogScreen,
    edit: dialogScreen, preview: previewScreen, reader: readerScreen,
  };
  host.innerHTML = screens[state.screen]();
  document.documentElement.dataset.theme = state.theme;
  const surface = document.querySelector('#web-surface');
  if (surface) {
    observer = new ResizeObserver(refreshBounds);
    observer.observe(surface);
    requestAnimationFrame(refreshBounds);
  }
}

async function call(action, ...args) {
  const result = await api[action](...args);
  if (result?.error) throw new Error(result.error);
  return result;
}

function note(text, bad = false) {
  clearTimeout(note.timer);
  toast.hidden = false;
  toast.textContent = text;
  toast.className = bad ? 'error' : '';
  note.timer = setTimeout(() => { toast.hidden = true; }, 3500);
}

function showError(error) {
  const field = document.querySelector('#form-error');
  if (!field) return note(error.message, true);
  field.hidden = false;
  field.textContent = error.message;
}

function updateBook(book) {
  if (!book) return;
  if (state.book?.id === book.id) state.book = book;
  state.books = [book, ...state.books.filter(item => item.id !== book.id)];
}

async function showLibrary(tab = 'all') {
  await call('leave');
  state.books = await call('list');
  state.tab = tab;
  state.query = '';
  state.screen = 'library';
  render();
}

function showDetails(book) {
  if (!book) return;
  updateBook(book);
  state.book = book;
  state.screen = 'details';
  render();
}

async function openPreview(url, replace = false, demo = false) {
  state.replace = replace;
  state.demo = demo;
  state.origin = url;
  state.preview = null;
  state.previewCover = null;
  state.url = url || 'Truyện mẫu';
  state.screen = 'preview';
  render();
  try {
    const result = await call('preview', url, replace ? state.book.id : null, demo);
    if (result.duplicate) {
      showDetails(result.duplicate);
      note('Truyện này đã có trong thư viện.');
    }
  } catch (error) {
    if (replace) {
      state.replacement = url;
      state.screen = 'replace';
      render();
    } else {
      state.screen = 'library';
      render();
      const field = document.querySelector('[data-form=add] input');
      field.value = url;
      field.focus();
    }
    showError(error);
  }
}

async function openReader(book, url, label) {
  if (!book) return;
  if (!url && book.progress && !book.progress.url) {
    state.book = book;
    state.screen = 'choose';
    render();
    return;
  }
  const target = url || book.progress?.url || book.sourceUrl;
  if (!/^(https?:\/\/|ke-truyen-mau:\/\/thu-vien\/)/i.test(target)) throw new Error('Hãy nhập địa chỉ chương hợp lệ.');
  state.book = book;
  state.target = target;
  state.assigned = label;
  state.url = target;
  state.loading = true;
  state.problem = null;
  state.mark = false;
  state.chapter = '';
  state.screen = 'reader';
  render();
  const result = await call('read', book.id, target, label);
  if (result.choose) {
    state.book = result.book;
    state.screen = 'choose';
    render();
  }
}

function showReplacement(book) {
  state.book = book;
  state.replacement = '';
  state.screen = 'replace';
  render();
  document.querySelector('[data-form=replace] input').focus();
}

async function checkBook(book) {
  if (!book) return;
  const checked = await call('check', book.id);
  updateBook(checked);
  if (state.screen === 'details' && state.book.id === book.id) render();
  if (state.screen === 'library') document.querySelector('#shelf-content').innerHTML = shelfContent();
  note(checked.problem ? messages[checked.problem.kind] : 'Link đang hoạt động.');
}

async function refreshBookChapters(book, control) {
  const label = control.querySelector('span');
  control.disabled = true;
  label.textContent = 'Đang tải chương…';
  try {
    const updated = await call('refreshChapters', book.id);
    updateBook(updated);
    if (state.screen === 'details' && state.book.id === book.id) render();
    note(updated.catalogue?.incomplete ? 'Đã lưu các chương tìm được. Nguồn còn chương chưa tải.' :
      'Đã cập nhật ' + chapterCount(updated.chapters) + '.');
  } finally {
    if (control.isConnected) {
      control.disabled = false;
      label.textContent = 'Làm mới danh sách';
    }
  }
}

async function action(target) {
  const id = Number(target.dataset.id);
  const book = state.books.find(item => item.id === id) || state.book;
  const selected = state.book?.chapters.findIndex(chapter => chapter.url === state.url);
  switch (target.dataset.action) {
    case 'home': return showLibrary();
    case 'reading': return showLibrary('reading');
    case 'theme':
      state.theme = await call('theme', state.theme === 'dark' ? 'light' : 'dark');
      return render();
    case 'details': return showDetails(book);
    case 'back-details': return showDetails(state.book);
    case 'card-read': case 'read': return openReader(book);
    case 'demo': return openPreview('', false, true);
    case 'retry-preview': return openPreview(state.origin, state.replace, state.demo);
    case 'cancel-preview':
      await call('leave');
      if (state.replace) {
        state.replacement = state.origin;
        state.screen = 'replace';
        return render();
      }
      return showLibrary();
    case 'replace': case 'card-replace':
      await call('leave');
      return showReplacement(book);
    case 'edit':
      state.screen = 'edit';
      return render();
    case 'check': case 'card-check': return checkBook(book);
    case 'refresh-chapters': return refreshBookChapters(book, target);
    case 'chapter': {
      const chapter = book.chapters[Number(target.dataset.index)];
      return openReader(book, chapter.url, state.screen === 'choose' ? chapter.label : undefined);
    }
    case 'previous': case 'next': {
      const change = target.dataset.action === 'next' ? 1 : -1;
      const chapter = book.chapters[selected + change];
      if (chapter) return openReader(book, chapter.url);
      return;
    }
    case 'retry-read': return openReader(book, state.problem?.url || state.url || state.target, state.assigned);
    case 'toggle-mark':
      state.mark = !state.mark;
      document.querySelector('#mark-controls').innerHTML = markRow();
      if (state.mark) document.querySelector('#mark-chapter').focus();
      return refreshBounds();
  }
}

function formValues(form) {
  const data = Object.fromEntries(new FormData(form));
  if ('chapters' in data) {
    data.chapters = data.chapters.split('\n').filter(line => line.trim()).map(line => {
      const separator = line.lastIndexOf('|');
      const label = line.slice(0, separator).trim();
      const url = line.slice(separator + 1).trim();
      if (separator < 1 || !label || !/^(https?:\/\/|ke-truyen-mau:\/\/thu-vien\/)/i.test(url)) {
        throw new Error('Mỗi chương cần có tên và địa chỉ, phân cách bằng dấu |.');
      }
      try { new URL(url); }
      catch { throw new Error('Có link chương không hợp lệ.'); }
      return { label, url };
    });
  }
  return data;
}

async function submit(form) {
  const data = formValues(form);
  const submitter = form.querySelector('button[type=submit]');
  if (submitter) submitter.disabled = true;
  try {
    switch (form.dataset.form) {
      case 'add': return await openPreview(data.url);
      case 'replace': return await openPreview(data.url, true);
      case 'save-preview': {
        const done = await call('save', data);
        showDetails(done.book);
        note(done.duplicate ? 'Truyện này đã có trong thư viện.' : state.replace ? 'Đã cập nhật link nguồn.' : 'Đã lưu truyện.');
        return;
      }
      case 'edit': {
        const done = await call('edit', state.book.id, data);
        showDetails(done);
        note('Đã lưu thông tin.');
        return;
      }
      case 'choose': return await openReader(state.book, data.url.trim(), data.chapter);
      case 'mark': {
        const book = await call('mark', data.chapter);
        updateBook(book);
        state.chapter = book.progress.label;
        state.mark = false;
        const controls = document.querySelector('#reader-controls');
        controls.innerHTML = readerToolbar() + readerStatus() + '<div id="mark-controls"></div>';
        refreshBounds();
        return;
      }
    }
  } finally { if (submitter?.isConnected) submitter.disabled = false; }
}

host.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target) void action(target).catch(showError);
});
host.addEventListener('submit', event => {
  event.preventDefault();
  void submit(event.target).catch(showError);
});
host.addEventListener('input', event => {
  if (event.target.id !== 'query') return;
  state.query = event.target.value;
  document.querySelector('#shelf-content').innerHTML = shelfContent();
});
host.addEventListener('change', event => {
  if (event.target.id !== 'reader-chapter' || event.target.value === '') return;
  const chapter = state.book.chapters[Number(event.target.value)];
  void openReader(state.book, chapter.url).catch(showError);
});
document.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key.toLowerCase() === 'k' && state.screen === 'library') {
    event.preventDefault();
    document.querySelector('#query').focus();
  }
});

api.subscribe((type, payload) => {
  if (type === 'duplicate' && state.screen === 'preview') {
    showDetails(payload);
    note('Truyện này đã có trong thư viện.');
  }
  if (type === 'preview-loading' && state.screen === 'preview') {
    state.url = payload;
    state.preview = null;
    state.previewCover = null;
    document.querySelector('#web-address').textContent = payload;
    document.querySelector('#preview-body').innerHTML = previewBody();
  }
  if (type === 'preview' && state.screen === 'preview') {
    state.preview = payload;
    document.querySelector('#web-address').textContent = payload.url || state.url;
    document.querySelector('#preview-body').innerHTML = previewBody();
  }
  if (type === 'preview-cover' && state.screen === 'preview') {
    state.previewCover = payload;
    const image = document.querySelector('#preview-cover');
    if (image) {
      image.src = payload;
      image.hidden = false;
    }
  }
  if (type === 'reader' && state.screen === 'reader') {
    updateBook(payload.book);
    state.url = payload.url || state.target;
    state.loading = payload.loading;
    state.problem = payload.problem;
    state.chapter = payload.chapter;
    state.mark = false;
    document.querySelector('#reader-controls').innerHTML = readerToolbar() + readerStatus() + '<div id="mark-controls"></div>';
    refreshBounds();
  }
  if (type === 'chapter-list' && state.screen === 'reader' && state.book.id === payload.id) {
    updateBook(payload);
    document.querySelector('#reader-controls .reader-top').outerHTML = readerToolbar();
    refreshBounds();
  }
  if (type === 'position' && state.screen === 'reader' && payload.page) {
    const label = document.querySelector('#saved-progress');
    if (label && state.chapter) label.textContent = 'Đã lưu ' + state.chapter + ' · Trang ' + payload.page;
  }
});

call('init').then(data => {
  Object.assign(state, data);
  render();
}).catch(error => { host.textContent = 'Không mở được thư viện. ' + error.message; });
