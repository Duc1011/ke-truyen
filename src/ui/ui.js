const api = window.shelf;
const host = document.querySelector('#app');
const toast = document.querySelector('#toast');
const undoToasts = document.querySelector('#undo-toasts');
const quickToast = document.querySelector('#quick-add-toast');
const chapterPageSize = 100;
const state = { screen: 'library', tab: 'all', query: '', books: [], theme: 'light', chapterQuery: '', chapterStart: 0, chapterLimit: chapterPageSize };
const demoCover = 'assets/bia-mau.webp';
const statuses = { following: 'Đang theo dõi', plan: 'Muốn đọc', completed: 'Đã đọc xong', dropped: 'Bỏ dở' };
const sortModes = { read: 'Đọc gần đây', title: 'Tên A–Z', added: 'Ngày thêm', new: 'Có chương mới' };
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
const options = (choices, selected) => Object.entries(choices).map(([value, title]) =>
  '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>' + escape(title) + '</option>').join('');
const domain = url => {
  try { return url.startsWith('ke-truyen-mau:') ? 'Truyện mẫu' : new URL(url).hostname; }
  catch { return ''; }
};
const cover = book => book.hasCover ?
  '<img src="ke-truyen-cover://book/' + book.id + '?v=' + book.coverVersion + '" alt="" loading="lazy" decoding="async" width="460" height="690">' :
  '<div class="no-cover">' + icon('brand') + '</div>';

function sidebar() {
  const currentTab = ['settings', 'statistics', 'bookmarks'].includes(state.screen) ? '' : state.tab;
  return '<aside class="sidebar">' +
    '<button class="brand" data-action="home" title="Kệ Truyện"><span class="brand-icon"><img src="assets/icon.svg" alt="">' +
    '</span><span>Kệ Truyện</span></button>' +
    '<nav aria-label="Điều hướng thư viện">' +
    button('home', 'Thư viện', 'grid', 'nav-button ' + (currentTab === 'all' ? 'selected' : '')) +
    button('reading', 'Đang đọc', 'clock', 'nav-button ' + (currentTab === 'reading' ? 'selected' : '')) +
    button('updates', 'Có cập nhật', 'reload', 'nav-button ' + (currentTab === 'updates' ? 'selected' : '')) +
    button('statistics', 'Thống kê', 'list', 'nav-button ' + (state.screen === 'statistics' ? 'selected' : '')) +
    '<label class="sidebar-filter">Trạng thái<select id="shelf-filter" aria-label="Lọc theo trạng thái">' +
    options({ all: 'Tất cả trạng thái', ...statuses }, state.shelfFilter) + '</select></label>' +
    '</nav><div class="sidebar-bottom">' +
    button('settings', 'Cài đặt', '', 'nav-button ' + (state.screen === 'settings' ? 'selected' : '')) +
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
    (book.unreadCount ? '<p class="book-progress">Còn ' + book.unreadCount + ' chương chưa đọc</p>' : '') +
    (book.newChapters ? '<p class="new-chapters">' + book.newChapters + ' chương mới</p>' : '') +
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
  const source = state.tab === 'reading' ? state.books.filter(book => book.readAt).sort((a, b) => b.readAt - a.readAt) :
    state.tab === 'updates' ? state.books.filter(book => book.newChapters) : state.books;
  const filter = state.tab === 'updates' ? 'all' : state.shelfFilter || 'all';
  const query = normalized(state.query.trim());
  const filtered = source.filter(book => (filter === 'all' || book.status === filter) && normalized(book.title).includes(query));
  const byRead = (left, right) => (right.readAt || right.createdAt) - (left.readAt || left.createdAt) || right.id - left.id;
  const sorting = {
    read: byRead, title: (left, right) => left.title.localeCompare(right.title, 'vi') || byRead(left, right),
    added: (left, right) => right.createdAt - left.createdAt || right.id - left.id,
    new: (left, right) => (right.newChapters || 0) - (left.newChapters || 0) || byRead(left, right),
  };
  if (state.tab === 'all') filtered.sort(sorting[state.shelfSort] || byRead);
  if (state.tab === 'updates') filtered.sort(sorting.new);
  const heading = state.tab === 'reading' ? 'Đọc gần đây' : state.tab === 'updates' ? 'Truyện có chương mới' : 'Tất cả truyện';
  const empty = state.query.trim() ? '<div class="empty compact">' + icon('search') +
    '<div><h3>Không tìm thấy truyện</h3><p>Thử tìm bằng một phần tên truyện.</p></div></div>' :
    '<div class="empty"><div class="empty-icon">' + icon(state.tab === 'reading' ? 'clock' : 'brand') +
    '</div><div><h3>' + (state.tab === 'reading' ? 'Bạn chưa đọc truyện nào' : state.tab === 'updates' ? 'Chưa có chương mới' : 'Kệ truyện đang trống') +
    '</h3>' + (state.tab === 'updates' ? '' : '<p>' + (state.tab === 'reading' ? 'Truyện sẽ xuất hiện ở đây sau khi bạn mở đọc.' :
      'Những truyện bạn lưu sẽ xuất hiện ở đây.') + '</p>') + '</div></div>';
  return '<div class="section-head"><h2>' + heading + '</h2><span>' + filtered.length + ' truyện</span>' +
    (state.tab === 'all' ? '<label class="shelf-sort"><span class="sr-only">Sắp xếp thư viện</span><select id="shelf-sort">' +
      options(sortModes, state.shelfSort) + '</select></label>' : '') + '</div>' +
    (filtered.length ? '<div class="book-grid">' + filtered.map(bookCard).join('') + '</div>' : empty) +
    (!source.length && !state.query && state.tab === 'all' ?
      '<div class="demo-row"><img src="' + demoCover + '" alt=""><div><h3>Đèn qua phố</h3><p>Truyện mẫu có sẵn để thử trình đọc.</p></div>' +
      button('demo', 'Mở truyện mẫu', 'right', 'button secondary') + '</div>' : '');
}

function libraryScreen() {
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner">' +
    '<header class="top"><h1>' + (state.tab === 'reading' ? 'Đang đọc' : state.tab === 'updates' ? 'Có cập nhật' : 'Thư viện') + '</h1>' +
    (state.tab !== 'reading' ? button('check-updates', 'Kiểm tra ngay', 'reload', 'button secondary') : '') +
    '<label class="search">' + icon('search') + '<input id="query" type="search" aria-label="Tìm truyện theo tên" placeholder="Tìm truyện theo tên" value="' +
    escape(state.query) + '"><kbd>Ctrl K</kbd></label></header>' +
    '<section class="hero" aria-labelledby="add-title"><div class="hero-content"><div class="hero-icon">' + icon('link') +
    '</div><h2 id="add-title">Thêm truyện bằng link</h2><p>Lưu truyện từ nguồn bạn đọc và mở lại đúng chương đang dở.</p>' +
    pasteBox('add', 'Dán link truyện hoặc chương') + '</div></section>' +
    '<section id="shelf-content" class="shelf">' + shelfContent() + '</section></div></main></div>';
}

function chapterList(book, chapters = book.chapters.map((chapter, index) => ({ chapter, index }))) {
  if (!book.chapters.length) return '<p class="muted">Nguồn này chưa có danh sách chương.</p>';
  if (!chapters.length) return '<p class="muted">Không tìm thấy chương khớp.</p>';
  const done = new Set(book.readIndexes || []);
  return '<div class="chapter-list">' + chapters.map(({ chapter, index }) =>
    '<button type="button" data-action="chapter" data-index="' + index + '"' + (done.has(index) ? ' class="chapter-read"' : '') + '><span>' +
    (done.has(index) ? icon('check') + '<span class="sr-only">Đã đọc </span> ' : '') + escape(chapter.label) + '</span>' +
    (index === book.progressIndex ? '<small>Đọc gần nhất</small>' : '') + icon('chevron') + '</button>').join('') + '</div>';
}

function visibleChapters(book) {
  const query = normalized(state.chapterQuery.trim());
  const matches = book.chapters.map((chapter, index) => ({ chapter, index }))
    .filter(({ chapter }) => !query || normalized(chapter.label).includes(query));
  return state.newestFirst ? matches.reverse() : matches;
}

function chapterPage(book) {
  const matches = visibleChapters(book);
  const end = state.chapterStart + state.chapterLimit;
  return chapterList(book, matches.slice(state.chapterStart, end)) +
    (end < matches.length ? button('more-chapters', 'Xem thêm', 'plus', 'button secondary chapter-more') : '');
}

function chapterPanel(book) {
  if (!book.chapters.length) return chapterList(book);
  return '<div class="chapter-filters"><label class="search">' + icon('search') +
    '<input id="chapter-query" type="search" aria-label="Tìm chương" placeholder="Tìm chương" value="' + escape(state.chapterQuery) + '"></label>' +
    button('chapter-order', 'Mới nhất trước', '', 'button secondary', 'aria-pressed="' + state.newestFirst + '"') +
    button('chapter-jump', 'Tới chương đang đọc', '', 'button secondary', book.progressIndex < 0 ? 'disabled' : '') +
    '</div><p class="muted catalogue-note">Nhấp chuột phải lên chương để đánh dấu đã đọc.</p><div id="chapter-menu" hidden></div>' +
    '<div id="chapter-page">' + chapterPage(book) + '</div>';
}

function refreshChapterPage() {
  const page = document.querySelector('#chapter-page');
  if (page) page.innerHTML = chapterPage(state.book);
}

function resetChapterPage() {
  state.chapterStart = 0;
  state.chapterLimit = chapterPageSize;
}

function chapterCount(chapters, total) {
  return (total > chapters.length ? chapters.length + '/' + total : chapters.length) + ' chương';
}

function incompleteCatalogue(incomplete) {
  return incomplete ? '<p class="muted catalogue-note">Nguồn còn chương chưa tải.</p>' : '';
}

function backupSources(book) {
  const entries = book.sources || [];
  const rows = entries.map((source, index) => {
    const data = 'data-source="' + source.id + '" ';
    return '<li><div><strong>' + escape(domain(source.url)) + '</strong><small>' +
      escape(source.url) + '</small>' + (source.lastError ? '<small>' + escape(messages[source.lastError]) + '</small>' : '') +
      '</div><div class="row">' +
      button('source-up', 'Lên', '', 'button secondary', data + (index === 0 ? 'disabled' : '')) +
      button('source-down', 'Xuống', '', 'button secondary', data + (index === entries.length - 1 ? 'disabled' : '')) +
      button('remove-source', 'Xoá nguồn', '', 'button secondary', data) + '</div></li>';
  });
  return '<section class="detail-section"><div class="section-head"><h2>Nguồn dự phòng</h2>' +
    button('add-source', 'Thêm nguồn', 'plus', 'text-button chapter-refresh') + '</div>' +
    (rows.length ? '<ul class="source-list">' + rows.join('') + '</ul>' : '<p class="muted">Bạn có thể thêm nguồn để dùng khi link chính gặp lỗi.</p>') +
    (rows.length && ['gone', 'unavailable'].includes(book.problem?.kind) ?
      button('backup-read', 'Đọc ở nguồn dự phòng', 'right', 'button secondary chapter-more') : '') + '</section>';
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
    (book.chapters.length ? '<p class="muted">Còn ' + book.unreadCount + ' chương chưa đọc</p>' : '') +
    '<div class="detail-settings"><label>Trạng thái<select id="book-status">' + options(statuses, book.status) + '</select></label>' +
    (book.rating ? '<span class="muted">Điểm ' + book.rating + '/5</span>' : '') + '</div>' +
    (book.note ? '<p class="book-note">' + escape(book.note) + '</p>' : '') +
    '<div class="row actions">' + button('read', 'Đọc tiếp', 'right', 'button primary') +
    button('replace', 'Đổi link', 'link', 'button secondary') + button('edit', 'Sửa thông tin', 'edit', 'button secondary') + '</div>' +
    '</div></div>' + statusBox(book.problem, true) +
    '<section class="detail-section"><div class="section-head"><h2>Danh sách chương</h2><span>' +
    chapterCount(book.chapters, book.catalogue?.total) + '</span>' +
    button('refresh-chapters', 'Làm mới danh sách', 'reload', 'text-button chapter-refresh') + '</div>' +
    incompleteCatalogue(book.catalogue?.incomplete) + chapterPanel(book) + '</section><div class="source-line"><div><strong>Link nguồn</strong><p>' +
    escape(book.sourceUrl) + '</p></div>' + button('check', 'Kiểm tra link', 'reload', 'text-button') + '</div>' +
    backupSources(book) + button('ask-remove', 'Xoá truyện', '', 'button secondary danger chapter-more') + '</div></main></div>';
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
      escape(list) + '</textarea></label></details>' :
      '<label>Ghi chú<textarea name="note" rows="4" maxlength="2000">' + escape(data.note) + '</textarea></label>' +
      '<label>Điểm<select name="rating">' +
      options({ 0: 'Chưa chấm điểm', 1: '1/5', 2: '2/5', 3: '3/5', 4: '4/5', 5: '5/5' }, String(data.rating || 0)) +
      '</select></label>');
}

function dialogScreen() {
  const book = state.book;
  const edit = state.screen === 'edit';
  const replace = state.screen === 'replace';
  const source = state.screen === 'source';
  const choices = state.fallback ? { ...book, chapters: state.fallback.chapters, progressIndex: -1 } : book;
  const heading = edit ? 'Sửa thông tin' : replace ? 'Đổi link nguồn' : source ? 'Thêm nguồn dự phòng' : 'Chọn chương tương ứng';
  const manual = '<form class="stack" data-form="choose"><label>Link chương tương ứng<input name="url" type="text" inputmode="url" required placeholder="https://…"></label>' +
    '<label>Tên chương<input name="chapter" maxlength="220" required value="' + escape(book.progress?.label) + '"></label>' +
    '<button class="button primary" type="submit">' + icon('right') + 'Mở chương này</button></form>';
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    button('back-details', 'Quay lại chi tiết', 'back', 'text-button back-link') +
    '<section class="editor panel"><h1>' + heading + '</h1>' +
    (edit ? '<p class="muted">' + escape(book.title) + '</p><form data-form="edit" class="stack">' + fields(book, false) +
      '<button class="button primary" type="submit">' + icon('check') + 'Lưu thông tin</button></form>' :
      replace || source ? '<p class="muted">Dán địa chỉ nguồn cho <strong>' + escape(book.title) + '</strong>.</p>' +
        pasteBox(source ? 'source' : 'replace', 'Dán link truyện hoặc chương mới', state.replacement || '') :
        '<p class="muted">Chương đã lưu <strong>' + escape(book.progress?.label) +
        '</strong>. Hãy chọn chương tương ứng ở nguồn mới.</p>' + chapterList(choices) + manual) +
    '<p id="form-error" class="inline-error" role="alert" hidden></p></section></div></main></div>';
}

function settingsScreen() {
  const prefs = state.updatePrefs || {};
  const toggle = (key, caption) => '<label class="settings-field"><input data-update="' + key + '" type="checkbox"' +
    (prefs[key] ? ' checked' : '') + '> ' + caption + '</label>';
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    '<h1>Cài đặt</h1><section class="editor panel settings-panel"><h2>Theo dõi chương mới</h2>' +
    '<label class="settings-field">Kiểm tra tự động<select data-update="intervalHours">' +
    options({ 0: 'Tắt', 3: '3 giờ', 6: '6 giờ', 12: '12 giờ' }, String(prefs.intervalHours ?? 6)) +
    '</select></label>' + toggle('notifications', 'Thông báo Windows') + toggle('tray', 'Thu xuống khay khi đóng cửa sổ') +
    toggle('startup', 'Khởi động cùng Windows') + '<h2>Thêm truyện nhanh</h2>' +
    '<label class="settings-field"><input id="clipboard-setting" type="checkbox"' + (state.clipboardEnabled ? ' checked' : '') +
    '> Gợi ý thêm từ link vừa sao chép</label>' +
    '<a class="bookmarklet" id="bookmarklet" draggable="true" href="' + escape(state.bookmarklet) +
    '">Thêm vào Kệ Truyện</a><p class="muted">Kéo liên kết lên thanh dấu trang của trình duyệt.</p>' +
    '<div class="row actions">' + button('pick-bookmarks', 'Nhập bookmark HTML', '', 'button secondary') +
    button('retry-bookmarks', 'Mở danh sách link nhập lỗi', '', 'button secondary') + '</div><h2>Dữ liệu thư viện</h2>' +
    '<label class="settings-field"><input id="export-covers" type="checkbox"> Kèm ảnh bìa khi xuất</label><div class="row actions">' +
    button('export-library', 'Xuất thư viện', '', 'button secondary') + button('import-library', 'Nhập thư viện', '', 'button secondary') +
    '</div><h2>Nhật ký</h2>' + button('open-logs', 'Mở thư mục nhật ký', '', 'button secondary') + '</section></div></main></div>';
}

function quickPrompt() {
  if (!state.clipboardLink) return '';
  return '<div class="quick-add-prompt"><span>Thêm truyện từ link vừa sao chép?</span>' +
    button('clipboard-add', 'Thêm', 'plus', 'text-button') +
    button('clipboard-skip', 'Bỏ qua', '', 'text-button') + '</div>';
}

function refreshQuickPrompt() {
  const inReader = state.screen === 'reader';
  quickToast.hidden = inReader || !state.clipboardLink;
  quickToast.innerHTML = inReader ? '' : quickPrompt();
  const banner = document.querySelector('#quick-reader-add');
  if (banner) banner.innerHTML = quickPrompt();
  if (inReader) refreshBounds();
}

function bookmarkScreen() {
  const rows = state.bookmarkEntries || [];
  const selected = state.bookmarkSelected || new Set();
  const disabled = state.bookmarkBusy ? ' disabled' : '';
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    button('settings', 'Quay lại cài đặt', 'back', 'text-button back-link') +
    '<h1>Nhập bookmark</h1><p id="bookmark-result" class="muted"> ' + escape(state.bookmarkMessage || '') + '</p>' +
    (rows.length ? '<div class="row actions">' + button('bookmark-all', 'Chọn tất cả', '', 'button secondary', disabled) +
      button('bookmark-none', 'Bỏ chọn', '', 'button secondary', disabled) +
      button('bookmark-import', 'Nhập các link đã chọn', 'plus', 'button primary', state.bookmarkBusy || !selected.size ? 'disabled' : '') +
      '</div><ul class="bookmark-list">' + rows.map((entry, index) => '<li><label><input type="checkbox" data-bookmark="' + index + '"' +
        (selected.has(index) ? ' checked' : '') + disabled + '><span><strong>' + escape(entry.title || domain(entry.url)) + '</strong>' +
        '<small>' + escape(entry.url) + '</small>' + (entry.reason ? '<small>' + escape(messages[entry.reason] || 'Không nhập được link') + '</small>' : '') +
        '</span></label></li>').join('') + '</ul>' : '<p>Không có link mới để nhập.</p>') +
    '</div></main></div>';
}

function durationLabel(seconds) {
  if (seconds < 60) return seconds + ' giây';
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + ' giờ ' + (minutes % 60) + ' phút' : minutes + ' phút';
}

function weeklyChart(weeks) {
  const maximum = Math.max(1, ...weeks.map(week => week.chapters));
  const baseline = 145;
  const bars = weeks.map((week, index) => {
    const x = 38 + 49 * index;
    const height = Math.round(week.chapters * 110 / maximum);
    return '<g><title>Tuần từ ' + escape(week.label) + ', ' + week.chapters + ' chương</title>' +
      '<rect x="' + x + '" y="' + (baseline - Math.max(1, height)) + '" width="25" height="' + Math.max(1, height) +
      '" rx="3"' + (height ? '' : ' class="empty-bar"') + '/><text x="' + (x + 12.5) + '" y="165" text-anchor="middle">' +
      escape(week.label) + '</text>' + (height ? '<text x="' + (x + 12.5) + '" y="' + (baseline - height - 7) +
        '" text-anchor="middle">' + week.chapters + '</text>' : '') + '</g>';
  }).join('');
  return '<svg class="weekly-chart" viewBox="0 0 640 175" role="img" aria-labelledby="weekly-chart-title">' +
    '<title id="weekly-chart-title">Số chương đã đọc từng tuần trong 12 tuần gần nhất</title>' +
    '<line x1="33" y1="145" x2="622" y2="145"/>' + bars + '</svg>';
}

function statisticsScreen() {
  const stats = state.statistics;
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    '<h1>Thống kê</h1><div class="stat-cards"><div class="panel"><h2>Tổng thời gian đọc</h2><strong>' + durationLabel(stats.seconds) +
    '</strong></div><div class="panel"><h2>Chuỗi ngày đọc</h2><strong>' + stats.streak + ' ngày</strong></div></div>' +
    '<section class="editor panel stats-panel"><h2>Chương đọc trong 12 tuần</h2>' + weeklyChart(stats.weeks) + '</section>' +
    '<section class="editor panel stats-panel"><h2>Truyện đọc nhiều nhất</h2>' +
    (stats.top.length ? '<ul class="stats-top">' + stats.top.map(book => '<li><strong>' + escape(book.title) + '</strong><span>' +
      durationLabel(book.seconds) + '</span></li>').join('') + '</ul>' : '<p class="muted">Chưa có phiên đọc được ghi nhận.</p>') +
    '</section></div></main></div>';
}

function removalScreen() {
  return '<div class="shell">' + sidebar() + '<main class="main-scroll"><div class="main-inner details-page">' +
    '<section class="editor panel"><h1>Xoá truyện này?</h1><p><strong>' + escape(state.book.title) +
    '</strong> sẽ được gỡ khỏi thư viện. Bạn có 8 giây để hoàn tác.</p><div class="row actions">' +
    button('back-details', 'Huỷ', '', 'button secondary') + button('confirm-remove', 'Xoá truyện', '', 'button primary') +
    '</div></section></div></main></div>';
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
    const addingSource = state.replace === 'source';
    return problem + '<div class="preview-result"><p class="muted">Tên trên nguồn mới</p><h2>' + escape(data.title || 'Chưa nhận diện được tên truyện') +
      '</h2><p>' + escape(domain(data.sourceUrl)) + '</p><p>' + chapterCount(data.chapters, data.chapterCount) + '</p></div>' +
      incompleteCatalogue(data.catalogueIncomplete) +
      '<p class="muted">Thông tin và tiến độ của <strong>' + escape(state.book.title) + '</strong> sẽ được giữ.' +
      (state.book.progress ? ' Chương đã lưu là <strong>' + escape(state.book.progress.label) + '</strong>.' : '') +
      '</p><form data-form="save-preview"><button type="submit" class="button primary">' + icon('check') +
      (addingSource ? 'Lưu nguồn dự phòng' : 'Xác nhận đổi link') + '</button></form>';
  }
  return problem + incompleteCatalogue(data.catalogueIncomplete) +
    (!data.title ? '<p class="muted">Hãy nhập tên truyện để lưu trang này.</p>' : '') +
    '<form class="stack" data-form="save-preview"><img id="preview-cover" class="preview-cover" alt="Ảnh bìa tìm thấy" ' +
      (state.previewCover ? 'src="' + escape(state.previewCover) + '"' : 'hidden') + '>' +
    fields(data, true) + (data.chapter ? '<label class="mark-previous"><input type="checkbox" name="markPrevious"' +
      (data.markPrevious ? ' checked' : '') + '> Đánh dấu các chương trước là đã đọc</label>' : '') +
    '<button type="submit" class="button primary">' + icon('check') + 'Lưu truyện</button></form>';
}

function previewScreen() {
  return '<div class="browser-layout preview-layout"><header class="reader-top">' +
    button('cancel-preview', state.replace ? 'Quay lại đổi link' : 'Thư viện', 'back', 'button plain') +
    '<div class="web-address">' + icon('link') + '<span id="web-address">' + escape(state.preview?.url || state.url) + '</span></div></header>' +
    '<div class="preview-columns"><aside class="preview-panel"><div class="preview-heading"><h1>' +
    (state.replace === 'source' ? 'Xem trước nguồn dự phòng' : state.replace ? 'Xem trước link mới' : 'Thêm truyện') + '</h1><p>' +
    (state.replace ? 'Kiểm tra trang trước khi xác nhận.' : 'Kiểm tra thông tin trước khi lưu.') +
    '</p></div><div id="preview-body">' + previewBody() + '</div><p id="form-error" class="inline-error" role="alert" hidden></p></aside>' +
    '<div id="web-surface" class="web-surface" aria-label="Trang xem trước"></div></div></div>';
}

function readerToolbar() {
  const book = state.book;
  const browse = '<div class="chapter-controls">' +
    button('previous', 'Chương trước', 'prev', 'icon-button', 'title="Chương trước" aria-label="Chương trước"') +
    '<select id="reader-chapter" aria-label="Chọn chương"></select>' +
    button('next', 'Chương sau', 'chevron', 'icon-button', 'title="Chương sau" aria-label="Chương sau"') + '</div>';
  return '<header class="reader-top">' + button('home', 'Thư viện', 'back', 'button plain') +
    '<div class="reader-title"><strong>' + escape(book.title) + '</strong><span>' + escape(domain(state.url)) + '</span></div>' +
    browse + button('retry-read', 'Tải lại', 'reload', 'icon-button', 'title="Tải lại" aria-label="Tải lại"') +
    button('toggle-scroll', 'Cuộn tự động', '', 'button secondary') +
    button('reader-settings', 'Tuỳ chỉnh', '', 'button secondary') +
    button('toggle-mark', 'Chỉnh tiến độ', 'edit', 'button secondary', state.problem || state.loading ? 'disabled' : '') + '</header>';
}

function updateReaderControls() {
  const header = document.querySelector('.reader-top');
  if (!header) return;
  const { chapters } = state.book;
  const selected = state.chapterIndex ?? -1;
  const controls = header.querySelector('.chapter-controls');
  controls.hidden = !chapters.length;
  const select = header.querySelector('#reader-chapter');
  const signature = JSON.stringify([chapters.length, chapters[0]?.url, chapters.at(-1)?.url, chapters.map(chapter => chapter.label)]);
  if (select.dataset.signature !== signature) {
    select.innerHTML = '<option value="">Chọn chương</option>' + chapters.map((chapter, index) =>
      '<option value="' + index + '">' + escape(chapter.label) + '</option>').join('');
    select.dataset.signature = signature;
  }
  select.value = selected < 0 ? '' : String(selected);
  header.querySelector('[data-action=previous]').disabled = selected < 1;
  header.querySelector('[data-action=next]').disabled = selected < 0 || selected >= chapters.length - 1;
  header.querySelector('[data-action=toggle-mark]').disabled = Boolean(state.problem || state.loading);
  const scroll = header.querySelector('[data-action=toggle-scroll]');
  scroll.disabled = Boolean(state.problem || state.loading || !state.chapter);
  scroll.setAttribute('aria-pressed', String(Boolean(state.autoScrolling)));
  scroll.querySelector('span').textContent = state.autoScrolling ? 'Dừng cuộn' : 'Cuộn tự động';
  header.querySelector('.reader-title strong').textContent = state.book.title;
  header.querySelector('.reader-title span').textContent = domain(state.url);
}

function updateReaderStatus() {
  document.querySelector('.reader-notices > .read-notice').outerHTML = readerStatus();
  document.querySelector('#mark-controls').innerHTML = markRow();
}

function readerStatus() {
  const problem = state.problem;
  if (state.loading) return '<div class="read-notice loading"><span class="spinner"></span>Đang tải trang…</div>';
  if (problem) return '<div class="read-notice problem" role="status">' + icon('status') + escape(messages[problem.kind]) + ' ' +
    (problem.kind === 'gone' ? button('replace', 'Dán link mới', 'link', 'text-button') :
      button('retry-read', 'Thử lại', 'reload', 'text-button')) +
    (state.book.sources?.length && ['gone', 'unavailable'].includes(problem.kind) ?
      button('backup-read', 'Đọc ở nguồn dự phòng', 'right', 'text-button') : '') + '</div>';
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

function readerPanel() {
  if (!state.readerPanel) return '';
  const close = button('close-reader-panel', 'Đóng', 'close', 'icon-button', 'aria-label="Đóng bảng điều khiển"');
  if (state.readerPanel === 'help') {
    return '<section class="reader-panel"><div class="section-head"><h2>Phím tắt</h2>' + close + '</div><dl class="keyboard-help">' +
      '<dt>← / →</dt><dd>Chương trước / chương sau</dd><dt>F11 / Esc</dt><dd>Toàn màn hình / thoát</dd>' +
      '<dt>F5 / Ctrl+R</dt><dd>Tải lại chương</dd><dt>Ctrl + / − / 0</dt><dd>Thu phóng</dd>' +
      '<dt>Ctrl+L</dt><dd>Dán link mới</dd><dt>F1</dt><dd>Mở bảng phím tắt</dd></dl></section>';
  }
  const prefs = state.readerPrefs || {};
  const checkbox = (key, title) => '<label><input data-pref="' + key + '" type="checkbox"' + (prefs[key] ? ' checked' : '') + '> ' + title + '</label>';
  return '<section class="reader-panel"><div class="section-head"><h2>Tuỳ chỉnh đọc</h2>' + close + '</div><div class="reader-pref-grid">' +
    '<label>Áp dụng<select id="reader-scope">' + options({ global: 'Thiết lập chung', local: 'Riêng truyện này' },
      state.readerOverride ? 'local' : 'global') + '</select></label>' +
    '<label>Thu phóng <output>' + Math.round((prefs.zoom || 1) * 100) + '%</output><input data-pref="zoom" type="range" min="50" max="200" step="5" value="' +
      Math.round((prefs.zoom || 1) * 100) + '"></label>' +
    '<label>Bề rộng ảnh<select data-pref="imageWidth">' + options({
      0: 'Theo website', 480: '480 px', 640: '640 px', 800: '800 px', 1000: '1.000 px', 1280: '1.280 px',
    }, String(prefs.imageWidth || 0)) + '</select></label>' +
    checkbox('night', 'Chế độ ban đêm') + '<label>Mức dịu ánh sáng<input data-pref="warmth" type="range" min="0" max="100" value="' +
      (prefs.warmth ?? 30) + '"></label>' +
    '<label>Tốc độ cuộn<input data-pref="scrollSpeed" type="range" min="40" max="650" value="' + (prefs.scrollSpeed || 155) + '"></label>' +
    checkbox('autoNext', 'Tự mở chương sau') + checkbox('prefetch', 'Tải trước chương sau') +
    '</div><div class="row actions">' + button('fullscreen', 'Toàn màn hình', '', 'button secondary') +
    button('reader-help', 'Phím tắt', '', 'button secondary') + '</div></section>';
}

function readerNext() {
  if (!state.nextChapter) return '';
  return '<div class="read-notice next-reader">' +
    button('end-next', 'Chương sau: ' + state.nextChapter.label, 'right', 'text-button') +
    (state.countdown ? '<small>Mở sau ' + state.countdown + ' giây</small>' +
      button('cancel-next', 'Huỷ', '', 'text-button') : '') + '</div>';
}

function refreshNextNotice() {
  const el = document.querySelector('#next-chapter-notice');
  if (el) el.innerHTML = readerNext();
  refreshBounds();
}

function setNextChapter(chapter) {
  clearInterval(state.nextTimer);
  state.nextTimer = null;
  state.nextChapter = chapter;
  state.countdown = 0;
  if (chapter && state.readerPrefs?.autoNext) {
    state.countdown = 3;
    const timer = setInterval(() => {
      state.countdown -= 1;
      if (state.countdown <= 0) {
        clearInterval(timer);
        void call('confirmAutoNext', chapter.url).then(allowed => {
          if (state.nextTimer !== timer || state.screen !== 'reader') return;
          if (!allowed) return setNextChapter(null);
          return openReader(state.book, chapter.url, undefined, state.alternate, state.autoScrolling);
        }).catch(error => {
          if (state.nextTimer !== timer) return;
          setNextChapter(null);
          showError(error);
        });
      } else refreshNextNotice();
    }, 1000);
    state.nextTimer = timer;
  }
  refreshNextNotice();
}

function refreshReaderPanel() {
  document.querySelector('#reader-panel').innerHTML = readerPanel();
  refreshBounds();
}

function readerScreen() {
  const hidden = state.fullscreen && !state.showReaderControls ? ' hide-reader-controls' : '';
  return '<div class="browser-layout' + hidden + '"><div id="reader-controls">' + readerToolbar() +
    '<div class="reader-notices">' + readerStatus() + '<div id="next-chapter-notice">' + readerNext() + '</div></div>' +
    '<div id="quick-reader-add">' + quickPrompt() + '</div><div id="reader-panel">' + readerPanel() + '</div>' +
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
    edit: dialogScreen, source: dialogScreen, preview: previewScreen, reader: readerScreen,
    settings: settingsScreen, confirmRemove: removalScreen, bookmarks: bookmarkScreen, statistics: statisticsScreen,
  };
  host.innerHTML = screens[state.screen]();
  refreshQuickPrompt();
  if (state.screen === 'reader') updateReaderControls();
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

function offerUndo(book, expires) {
  const message = document.createElement('div');
  const label = document.createElement('span');
  label.textContent = 'Đã xoá ' + book.title;
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'text-button';
  undo.textContent = 'Hoàn tác';
  undo.addEventListener('click', async () => {
    undo.disabled = true;
    try {
      const restored = await call('undoRemove', book.id);
      updateBook(restored);
      if (state.screen === 'library') document.querySelector('#shelf-content').innerHTML = shelfContent();
      note('Đã khôi phục truyện.');
    } catch (error) { showError(error); }
    finally { message.remove(); }
  });
  message.append(label, undo);
  undoToasts.append(message);
  setTimeout(() => message.remove(), Math.max(0, expires - Date.now()));
}

function showError(error) {
  const field = document.querySelector('#form-error');
  if (!field) return note(error.message, true);
  field.hidden = false;
  field.textContent = error.message;
}

function updateBook(book) {
  if (!book) return;
  if (state.book?.id === book.id) state.book = { ...state.book, ...book };
  const { chapters, progressIndex, description, coverUrl, sources, readIndexes, note: bookNote, rating, ...summary } = book;
  if (book.progress) summary.progress = { label: book.progress.label, url: book.progress.url };
  state.books = [summary, ...state.books.filter(item => item.id !== book.id)];
}

async function showLibrary(tab = 'all') {
  setNextChapter(null);
  await call('leave');
  state.books = await call('list');
  state.book = null;
  state.tab = tab;
  state.query = '';
  state.screen = 'library';
  render();
}

async function showDetails(book) {
  if (!book) return;
  if (!book.chapters) book = await call('get', book.id);
  if (!book) return showLibrary();
  updateBook(book);
  state.book = book;
  state.fallback = null;
  state.chapterQuery = '';
  resetChapterPage();
  state.screen = 'details';
  render();
}

async function openPreview(url, replace = false, demo = false) {
  setNextChapter(null);
  state.clipboardLink = '';
  state.replace = replace;
  state.demo = demo;
  state.origin = url;
  state.preview = null;
  state.previewCover = null;
  state.url = url || 'Truyện mẫu';
  state.screen = 'preview';
  render();
  try {
    const result = await call('preview', url, replace ? state.book.id : null, demo, replace === 'source' ? 'source' : undefined);
    if (result.duplicate) {
      await showDetails(result.duplicate);
      note('Truyện này đã có trong thư viện.');
    }
  } catch (error) {
    if (replace) {
      state.replacement = url;
      state.screen = replace === 'source' ? 'source' : 'replace';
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

async function openReader(book, url, label, alternate, continueScroll) {
  if (!book) return;
  if (!book.chapters) book = await call('get', book.id);
  if (!book) return showLibrary();
  if (!url && book.progress && !book.progress.url) {
    state.book = book;
    state.screen = 'choose';
    render();
    return;
  }
  const target = url || book.progress?.url || book.sourceUrl;
  if (!/^(https?:\/\/|ke-truyen-mau:\/\/thu-vien\/)/i.test(target)) throw new Error('Hãy nhập địa chỉ chương hợp lệ.');
  const reuseToolbar = state.screen === 'reader' && state.book?.id === book.id;
  setNextChapter(null);
  state.book = book;
  state.target = target;
  state.assigned = label;
  state.url = target;
  state.loading = true;
  state.problem = null;
  state.mark = false;
  state.chapter = '';
  state.alternate = alternate;
  state.fallback = null;
  state.readerPanel = null;
  state.autoScrolling = false;
  state.continueScroll = continueScroll;
  state.chapterIndex = target === book.progress?.url ? book.progressIndex : -1;
  state.screen = 'reader';
  if (reuseToolbar) {
    updateReaderControls();
    updateReaderStatus();
    refreshReaderPanel();
    refreshBounds();
  } else {
    render();
  }
  const result = await call('read', book.id, target, label, alternate);
  if (result.choose) {
    state.book = result.book;
    state.screen = 'choose';
    render();
  } else if (state.screen === 'reader' && state.book?.id === book.id && state.target === target) {
    state.alternate = result.alternate;
  }
}

function showReplacement(book, source = false) {
  state.book = book;
  state.replacement = '';
  state.screen = source ? 'source' : 'replace';
  render();
  document.querySelector('[data-form=' + (source ? 'source' : 'replace') + '] input').focus();
}

async function readBackup(book, control) {
  control.disabled = true;
  try {
    const fallback = await call('backupSource', book.id, state.alternate);
    if (!control.isConnected) return;
    const { matched, sourceId, url, chapters } = fallback;
    if (matched) return openReader({ ...book, chapters, progressIndex: -1 }, matched.url, matched.label, sourceId);
    if (!book.progress && !chapters.length) return openReader({ ...book, chapters, progressIndex: -1 }, url, undefined, sourceId);
    await call('leave');
    state.book = book;
    state.fallback = fallback;
    state.screen = 'choose';
    render();
  } finally { if (control.isConnected) control.disabled = false; }
}

async function saveReaderPreferences(values, scope) {
  if (state.screen !== 'reader') return;
  const id = state.book.id;
  const previous = state.readerPrefs;
  const prefs = await call('readerPreferences', id, values, scope);
  if (state.screen !== 'reader' || state.book.id !== id) return;
  state.readerPrefs = prefs.values;
  state.readerOverride = prefs.override;
  if (state.nextChapter && previous?.autoNext !== prefs.values.autoNext) setNextChapter(state.nextChapter);
  if (state.autoScrolling && previous?.scrollSpeed !== prefs.values.scrollSpeed) await call('autoScroll', true);
  refreshReaderPanel();
}

async function chooseBookmarkFile(retries) {
  const entries = await call(retries ? 'bookmarkRetries' : 'pickBookmarks');
  if (!entries) return;
  await call('leave');
  state.bookmarkEntries = entries;
  state.bookmarkSelected = new Set();
  state.bookmarkMessage = entries.length ? 'Chọn những link bạn muốn đưa vào thư viện.' : '';
  state.screen = 'bookmarks';
  render();
}

async function saveBookmarks() {
  const selected = state.bookmarkEntries.filter((_, index) => state.bookmarkSelected.has(index));
  if (!selected.length || state.bookmarkBusy) return;
  state.bookmarkBusy = true;
  state.bookmarkMessage = 'Đang nhập 0/' + selected.length + ' link…';
  render();
  try {
    const result = await call('importBookmarks', selected);
    state.bookmarkEntries = result.failed;
    state.bookmarkSelected = new Set(result.failed.map((_, index) => index));
    state.bookmarkMessage = 'Đã thêm ' + result.added + ' · Bỏ qua ' + result.skipped + ' · Gặp lỗi ' + result.failed.length;
    if (state.screen !== 'bookmarks') note(state.bookmarkMessage);
  } finally {
    state.bookmarkBusy = false;
    if (state.screen === 'bookmarks') render();
  }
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
  const book = id && state.book?.id !== id ? state.books.find(item => item.id === id) : state.book;
  switch (target.dataset.action) {
    case 'home': return showLibrary();
    case 'reading': return showLibrary('reading');
    case 'updates': return showLibrary('updates');
    case 'statistics':
      await call('leave');
      state.statistics = await call('statistics');
      state.screen = 'statistics';
      return render();
    case 'check-updates':
      target.disabled = true;
      try {
        const result = await call('checkUpdates');
        if (result.paused) return note('Đang tạm dừng kiểm tra chương.');
        if (!result.checked) return note('Chưa có truyện theo dõi để kiểm tra.');
        return note('Đã kiểm tra ' + result.checked + ' truyện · Có cập nhật ' + result.updated +
          (result.failed ? ' · Nguồn gặp lỗi ' + result.failed : ''));
      } finally { if (target.isConnected) target.disabled = false; }
    case 'settings':
      await call('leave');
      state.screen = 'settings';
      return render();
    case 'open-logs': return call('openLogs');
    case 'clipboard-add': return openPreview(state.clipboardLink);
    case 'clipboard-skip': {
      const url = state.clipboardLink;
      state.clipboardLink = '';
      refreshQuickPrompt();
      return call('skipClipboard', url);
    }
    case 'pick-bookmarks': return chooseBookmarkFile(false);
    case 'retry-bookmarks': return chooseBookmarkFile(true);
    case 'bookmark-all':
      state.bookmarkSelected = new Set(state.bookmarkEntries.map((_, index) => index));
      return render();
    case 'bookmark-none':
      state.bookmarkSelected.clear();
      return render();
    case 'bookmark-import': return saveBookmarks();
    case 'export-library':
      if (await call('exportLibrary', document.querySelector('#export-covers').checked)) note('Đã xuất thư viện.');
      return;
    case 'import-library': {
      const result = await call('importLibrary');
      if (!result) return;
      Object.assign(state, await call('init'));
      render();
      return note('Thêm ' + result.added + ' · Cập nhật ' + result.updated + ' · Bỏ qua ' + result.skipped);
    }
    case 'theme':
      state.theme = await call('theme', state.theme === 'dark' ? 'light' : 'dark');
      return render();
    case 'details': return showDetails(book);
    case 'back-details': return showDetails(await call('get', state.book.id));
    case 'card-read': case 'read': return openReader(book);
    case 'demo': return openPreview('', false, true);
    case 'retry-preview': return openPreview(state.origin, state.replace, state.demo);
    case 'cancel-preview':
      await call('leave');
      if (state.replace) {
        state.replacement = state.origin;
        state.screen = state.replace === 'source' ? 'source' : 'replace';
        return render();
      }
      return showLibrary();
    case 'replace': case 'card-replace':
      await call('leave');
      return showReplacement(book);
    case 'add-source': return showReplacement(book, true);
    case 'backup-read': return readBackup(book, target);
    case 'source-up': case 'source-down':
      return showDetails(await call('moveSource', book.id, Number(target.dataset.source), target.dataset.action === 'source-up' ? -1 : 1));
    case 'remove-source':
      return showDetails(await call('removeSource', book.id, Number(target.dataset.source)));
    case 'ask-remove':
      state.screen = 'confirmRemove';
      return render();
    case 'confirm-remove': {
      const expires = await call('remove', book.id);
      await showLibrary();
      return offerUndo(book, expires);
    }
    case 'edit':
      state.screen = 'edit';
      return render();
    case 'check': case 'card-check': return checkBook(book);
    case 'refresh-chapters': return refreshBookChapters(book, target);
    case 'more-chapters':
      state.chapterLimit += chapterPageSize;
      return refreshChapterPage();
    case 'chapter-order':
      state.newestFirst = await call('chapterOrder', !state.newestFirst);
      target.setAttribute('aria-pressed', String(state.newestFirst));
      resetChapterPage();
      return refreshChapterPage();
    case 'chapter-jump': {
      state.chapterQuery = '';
      document.querySelector('#chapter-query').value = '';
      resetChapterPage();
      const index = book.progressIndex;
      const sortedIndex = state.newestFirst ? book.chapters.length - index - 1 : index;
      state.chapterStart = Math.floor(sortedIndex / chapterPageSize) * chapterPageSize;
      refreshChapterPage();
      document.querySelector('.chapter-list button[data-index="' + index + '"]')?.focus();
      return;
    }
    case 'read-through': case 'unmark-read':
      return showDetails(await call('unreads', book.id, Number(target.dataset.index),
        target.dataset.action === 'read-through' ? 'through' : 'unmark'));
    case 'chapter': {
      const chapters = state.fallback?.chapters || book.chapters;
      const chapter = chapters[Number(target.dataset.index)];
      const alternate = state.fallback?.sourceId;
      return openReader(alternate ? { ...book, chapters, progressIndex: -1 } : book,
        chapter.url, state.screen === 'choose' ? chapter.label : undefined, alternate);
    }
    case 'previous': case 'next': {
      const change = target.dataset.action === 'next' ? 1 : -1;
      if (state.chapterIndex < 0) return;
      const chapter = book.chapters[state.chapterIndex + change];
      if (chapter) return openReader(book, chapter.url, undefined, state.alternate);
      return;
    }
    case 'retry-read': return openReader(book, state.problem?.url || state.url || state.target, state.assigned, state.alternate);
    case 'end-next': {
      const chapter = state.nextChapter;
      if (chapter) return openReader(book, chapter.url, undefined, state.alternate, state.autoScrolling && state.readerPrefs?.autoNext);
      return;
    }
    case 'cancel-next':
      clearInterval(state.nextTimer);
      state.nextTimer = null;
      state.countdown = 0;
      return refreshNextNotice();
    case 'toggle-scroll':
      state.autoScrolling = await call('autoScroll', !state.autoScrolling);
      return updateReaderControls();
    case 'fullscreen':
      state.readerPanel = null;
      refreshReaderPanel();
      return call('fullReader');
    case 'reader-settings':
      state.readerPanel = state.readerPanel === 'settings' ? null : 'settings';
      return refreshReaderPanel();
    case 'reader-help':
      state.readerPanel = state.readerPanel === 'help' ? null : 'help';
      return refreshReaderPanel();
    case 'close-reader-panel':
      state.readerPanel = null;
      return refreshReaderPanel();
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
    data.markPrevious = data.markPrevious === 'on';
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
      case 'source': return await openPreview(data.url, 'source');
      case 'save-preview': {
        const done = await call('save', data);
        await showDetails(done.book);
        note(done.duplicate ? 'Truyện này đã có trong thư viện.' : state.replace === 'source' ?
          'Đã thêm nguồn dự phòng.' : state.replace ? 'Đã cập nhật link nguồn.' : 'Đã lưu truyện.');
        return;
      }
      case 'edit': {
        const done = await call('edit', state.book.id, data);
        await showDetails(done);
        note('Đã lưu thông tin.');
        return;
      }
      case 'choose': return await openReader(state.book, data.url.trim(), data.chapter, state.fallback?.sourceId);
      case 'mark': {
        const book = await call('mark', data.chapter);
        updateBook(book);
        state.chapter = book.progress.label;
        state.mark = false;
        updateReaderStatus();
        refreshBounds();
        return;
      }
    }
  } finally { if (submitter?.isConnected) submitter.disabled = false; }
}

host.addEventListener('click', event => {
  if (event.target.closest('#bookmarklet')) event.preventDefault();
  const target = event.target.closest('[data-action]');
  if (target) void action(target).catch(showError);
});
quickToast.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target) void action(target).catch(showError);
});
host.addEventListener('dragstart', event => {
  if (!event.target.closest('#bookmarklet')) return;
  event.dataTransfer.setData('text/uri-list', state.bookmarklet);
  event.dataTransfer.setData('text/plain', state.bookmarklet);
});
host.addEventListener('contextmenu', event => {
  const target = event.target.closest('.chapter-list [data-action=chapter]');
  const menu = document.querySelector('#chapter-menu');
  if (!target || !menu || state.screen !== 'details') return;
  event.preventDefault();
  const index = Number(target.dataset.index);
  const data = 'data-index="' + index + '"';
  menu.innerHTML = button('read-through', 'Đánh dấu đã đọc tới đây', 'check', 'button secondary', data) +
    (state.book.readIndexes?.includes(index) ? button('unmark-read', 'Bỏ đánh dấu', '', 'button secondary', data) : '');
  menu.hidden = false;
  menu.querySelector('button').focus();
});
host.addEventListener('submit', event => {
  event.preventDefault();
  void submit(event.target).catch(showError);
});
let searchTimer;
host.addEventListener('input', event => {
  if (event.target.id === 'query') {
    state.query = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const content = document.querySelector('#shelf-content');
      if (content) content.innerHTML = shelfContent();
    }, 120);
  } else if (event.target.id === 'chapter-query') {
    state.chapterQuery = event.target.value;
    resetChapterPage();
    refreshChapterPage();
  }
});
host.addEventListener('change', event => {
  const { id, value } = event.target;
  const bookmark = event.target.dataset.bookmark;
  if (bookmark !== undefined) {
    if (event.target.checked) state.bookmarkSelected.add(Number(bookmark));
    else state.bookmarkSelected.delete(Number(bookmark));
    document.querySelector('[data-action=bookmark-import]').disabled = !state.bookmarkSelected.size;
    return;
  }
  const pref = event.target.dataset.pref;
  if (pref) {
    const parsed = event.target.type === 'checkbox' ? event.target.checked : pref === 'zoom' ? Number(value) / 100 : Number(value);
    void saveReaderPreferences({ [pref]: parsed }, state.readerOverride ? 'local' : 'global').catch(showError);
    return;
  }
  const update = event.target.dataset.update;
  if (update) {
    const parsed = event.target.type === 'checkbox' ? event.target.checked : Number(value);
    void call('updatePreferences', { [update]: parsed }).then(prefs => { state.updatePrefs = prefs; }).catch(showError);
    return;
  }
  const handlers = {
    'reader-chapter': () => {
      if (value === '') return;
      const chapter = state.book.chapters[Number(value)];
      return openReader(state.book, chapter.url, undefined, state.alternate);
    },
    'shelf-filter': async () => {
      state.shelfFilter = await call('shelfFilter', value);
      if (state.screen === 'library') document.querySelector('#shelf-content').innerHTML = shelfContent();
      else await showLibrary();
    },
    'shelf-sort': async () => {
      state.shelfSort = await call('librarySort', value);
      if (state.screen === 'library') document.querySelector('#shelf-content').innerHTML = shelfContent();
    },
    'book-status': async () => {
      const updated = await call('status', state.book.id, value);
      updateBook(updated);
      note('Đã cập nhật trạng thái.');
    },
    'reader-scope': () => saveReaderPreferences({}, value === 'local' ? 'local' : 'inherit'),
    'clipboard-setting': async () => {
      state.clipboardEnabled = await call('clipboardPreference', event.target.checked);
      if (!state.clipboardEnabled) {
        state.clipboardLink = '';
        refreshQuickPrompt();
      }
    },
  };
  if (handlers[id]) Promise.resolve(handlers[id]()).catch(showError);
});

function shortcut(actionName) {
  if (actionName === 'paste-link') {
    const ready = state.screen === 'library' ? Promise.resolve() : showLibrary();
    return ready.then(() => document.querySelector('[data-form=add] input')?.focus());
  }
  if (state.screen !== 'reader') return;
  if (actionName.startsWith('zoom-')) {
    const previous = state.readerPrefs?.zoom || 1;
    const target = actionName === 'zoom-reset' ? 1 : previous + (actionName === 'zoom-in' ? 0.1 : -0.1);
    const zoom = Math.max(0.5, Math.min(2, Math.round(target * 100) / 100));
    return saveReaderPreferences({ zoom }, state.readerOverride ? 'local' : 'global');
  }
  if (actionName === 'escape-reader') {
    if (state.fullscreen) return call('fullReader');
    if (state.readerPanel) {
      state.readerPanel = null;
      return refreshReaderPanel();
    }
    if (state.mark) {
      state.mark = false;
      updateReaderStatus();
      return refreshBounds();
    }
    return;
  }
  if (actionName === 'fullscreen' || actionName === 'reader-help') return action({ dataset: { action: actionName } });
  const target = document.querySelector('.reader-top [data-action="' + actionName + '"]');
  if (target && !target.disabled) return action(target);
}
document.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key.toLowerCase() === 'k' && state.screen === 'library') {
    event.preventDefault();
    document.querySelector('#query').focus();
  }
});

api.subscribe((type, payload) => {
  if (type === 'duplicate' && state.screen === 'preview') {
    void showDetails(payload).catch(showError);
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
    if (state.loading) setNextChapter(null);
    state.problem = payload.problem;
    state.chapter = payload.chapter;
    state.chapterIndex = payload.chapterIndex;
    state.readerPrefs = payload.preferences;
    state.readerOverride = payload.override;
    state.mark = false;
    updateReaderControls();
    updateReaderStatus();
    if (!state.loading && !state.problem && state.continueScroll) {
      state.continueScroll = false;
      void call('autoScroll', true).then(value => {
        state.autoScrolling = value;
        updateReaderControls();
      }).catch(showError);
    }
    refreshBounds();
  }
  if (type === 'chapter-list' && state.screen === 'reader' && state.book.id === payload.book.id) {
    updateBook(payload.book);
    state.chapterIndex = payload.chapterIndex;
    updateReaderControls();
    refreshBounds();
  }
  if (type === 'position' && state.screen === 'reader' && payload.page) {
    const label = document.querySelector('#saved-progress');
    if (label && state.chapter) label.textContent = 'Đã lưu ' + state.chapter + ' · Trang ' + payload.page;
  }
  if (type === 'chapter-read') {
    const summary = state.books.find(book => book.id === payload.id);
    if (summary) summary.unreadCount = payload.unreadCount;
    if (state.book?.id === payload.id) Object.assign(state.book, { unreadCount: payload.unreadCount, readIndexes: payload.readIndexes });
  }
  if (type === 'reader-end' && state.screen === 'reader') setNextChapter(payload);
  if (type === 'auto-scroll' && state.screen === 'reader') {
    state.autoScrolling = payload;
    updateReaderControls();
  }
  if (type === 'reader-fullscreen') {
    state.fullscreen = payload.active;
    state.showReaderControls = payload.controls;
    document.querySelector('.browser-layout')?.classList.toggle('hide-reader-controls', payload.active && !payload.controls);
    refreshBounds();
  }
  if (type === 'reader-shortcut') Promise.resolve(shortcut(payload)).catch(showError);
  if (type === 'library-updates') {
    state.books = payload;
    if (state.screen === 'library') document.querySelector('#shelf-content').innerHTML = shelfContent();
  }
  if (type === 'open-updates') {
    void showLibrary(payload ? 'all' : 'updates').then(async () => {
      if (payload) await showDetails(state.books.find(book => book.id === payload));
    }).catch(showError);
  }
  if (type === 'clipboard-link') {
    if (state.screen !== 'preview') {
      state.clipboardLink = payload;
      refreshQuickPrompt();
    }
  }
  if (type === 'protocol-link') void openPreview(payload).catch(showError);
  if (type === 'bookmark-progress') {
    state.bookmarkMessage = 'Đang nhập ' + payload.done + '/' + payload.total + ' link…';
    const label = document.querySelector('#bookmark-result');
    if (label) label.textContent = state.bookmarkMessage;
  }
});

call('init').then(data => {
  const { startupLink, ...initial } = data;
  Object.assign(state, initial);
  render();
  if (startupLink) return openPreview(startupLink);
}).catch(error => { host.textContent = 'Không mở được thư viện. ' + error.message; });
