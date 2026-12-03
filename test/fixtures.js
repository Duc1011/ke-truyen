const { createServer } = require('node:http');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const artwork = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'assets', 'bia-mau.webp'));
const chapterTitles = ['Mưa đầu mùa', 'Nhịp cầu đá', 'Buổi sớm'];

async function listenFixture(server, host) {
  const preferred = host === 'localhost' ? '::' : '127.0.0.1';
  try {
    await once(server.listen(0, preferred), 'listening');
  } catch (error) {
    if (preferred !== '::' || !['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(error.code)) throw error;
    await once(server.listen(0, '127.0.0.1'), 'listening');
  }
}

async function fixture({ host, offset = 0, name = 'Đèn phố mưa', chapterPicker = false, zetCatalog = false,
  publicCatalogues = false, slashRedirect = false, siteRuleLayout = false, lazyChapter = false } = {}) {
  const state = { oldBroken: false, temporaryError: false, chapterCount: 3, replies: [] };
  const waitingForImage = new Set();
  let imageReady = false;
  function sendImage(response) {
    response.writeHead(200, { 'content-type': 'image/svg+xml' }).end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1500"><rect width="600" height="1500" fill="#403451"/></svg>');
  }
  state.finishLazyImage = () => {
    imageReady = true;
    for (const response of waitingForImage) sendImage(response);
    waitingForImage.clear();
  };
  const server = createServer((req, res) => {
    const route = new URL(req.url, 'http://localhost');
    const pathname = route.pathname;
    state.replies.push(pathname);
    res.setHeader('cache-control', 'no-store');
    const html = (content, status = 200) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
      .end('<!doctype html><html lang="vi"><meta charset="utf-8"><title>Trang kiểm thử</title>' + content);
    const label = number => 'Chương ' + number + ' · ' + (chapterTitles[number - offset - 1] || 'Ngày mới');
    if (pathname === '/mat') return html('<h1>Đã xóa nội dung</h1>', 404);
    if (pathname === '/login') return html('<main><h1>Đăng nhập</h1><form><input type="password"></form></main>');
    if (pathname === '/tai-cham') return;
    if (pathname === '/trang-thu-cong') return html('<h1>Trang không có dữ liệu truyện</h1><p>Kéo xuống để đọc.</p><div style="height:3200px"></div>');
    if (pathname === '/bia.webp') return res.writeHead(200, { 'content-type': 'image/webp' }).end(artwork);
    if (lazyChapter && pathname === '/anh-tai-them.svg') {
      if (imageReady) sendImage(res);
      else {
        waitingForImage.add(res);
        res.once('close', () => waitingForImage.delete(res));
      }
      return;
    }
    if (state.oldBroken) return html('<h1>Nguồn cũ đã gỡ nội dung</h1>', 404);
    if (state.temporaryError) return html('<h1>Tạm thời không tải được</h1>', 503);
    if (siteRuleLayout && pathname === '/mau-quy-tac') {
      return html('<main><h1>Truyện dùng quy tắc riêng</h1><div class="list-chapter">' +
        '<a href="/mau-quy-tac/chapter-7">Chương 7</a><a href="/mau-quy-tac/chapter-8">Chương 8</a>' +
        '<aside><a href="/goi-y/chapter-999">Chương 999</a></aside></div></main>');
    }
    if (siteRuleLayout && pathname === '/mau-quy-tac/chapter-7') {
      return html('<main><h1>Truyện dùng quy tắc riêng</h1><p>Trang mẫu của chương thứ bảy.</p></main>');
    }
    const catalogueMatch = publicCatalogues && pathname.match(/^\/truyen-tranh\/(tai-them|phan-trang|tai-khi-cuon|trang-loi)$/);
    if (catalogueMatch) {
      const rows = (first, end) => Array.from({ length: end - first }, (_, index) => {
        const value = first + index;
        return '<a href="' + pathname + '/chap-' + (value + 10) + '"><span>Chương ' + value +
          '</span><span>một năm trước</span></a>';
      }).join('');
      const suggestion = '<aside><button id="expand-summary" onclick="document.body.dataset.expanded=1">Xem thêm</button>' +
        '<a href="/truyen-tranh/bo-khac/chap-999">Chương 999</a></aside>';
      const name = 'Danh sách ' + catalogueMatch[1];
      if (catalogueMatch[1] === 'tai-them' || catalogueMatch[1] === 'tai-khi-cuon') {
        const scroll = catalogueMatch[1] === 'tai-khi-cuon';
        const start = 30;
        const batches = [rows(start, 63), rows(63, 97)];
        const more = scroll ? '' : '<button id="more" aria-controls="catalogue">Xem thêm</button>';
        return html('<main><h1>' + name + '</h1>' + suggestion + '<section><div id="catalogue" data-chapter-list ' +
          'data-chapter-count="97"' + (scroll ? ' data-chapter-infinite style="height:70px;overflow:auto"' : '') + '>' +
          '<style>#catalogue a{display:block;height:24px}</style>' + rows(0, start) + '</div>' + more + '</section>' +
          '<script>const list=document.querySelector("#catalogue");const more=document.querySelector("#more");' +
          'const batches=' + JSON.stringify(batches) + ';let waiting=false;' +
          'function load(){if(waiting||!batches.length)return;waiting=true;setTimeout(()=>{' +
          'list.insertAdjacentHTML("beforeend",batches.shift());waiting=false;if(more&&!batches.length)more.remove();},120);}' +
          'if(more)more.onclick=load;else list.addEventListener("scroll",()=>{if(list.scrollTop+list.clientHeight>=list.scrollHeight-2)load();});' +
          '</script></main>');
      }
      const page = Number(route.searchParams.get('page') || 1);
      if (catalogueMatch[1] === 'trang-loi' && page === 3) return html('<h1>Tạm thời không tải được</h1>', 503);
      const numbered = catalogueMatch[1] === 'phan-trang' && page === 2;
      return html((page < 3 && !numbered ? '<link rel="next" href="?page=' + (page + 1) + '">' : '') +
        '<main><h1>' + name + '</h1><section><div data-chapter-list data-chapter-count="6">' +
        rows((page - 1) * 2, page * 2) + '</div>' + (numbered ?
          '<nav class="pagination"><a href="?page=1">1</a><span aria-current="page">2</span><a href="?page=3">3</a></nav>' : '') +
        '</section>' + suggestion + '</main>');
    }
    if (zetCatalog) {
      const series = '/truyen-tranh/truyen-dang-doc';
      const another = '/truyen-tranh/truyen-goi-y/chuong-733';
      const suggestions = '<aside><a href="' + another + '">Chương 733</a></aside>';
      if (pathname === series) return html('<h1>Truyện đang đọc</h1><div id="total-chapters-count"></div>' +
        '<a href="' + series + '/chuong-1">Chương đầu Đọc chương đầu</a>' +
        '<div id="chapters-list-container"></div><script>setTimeout(()=>{' +
        'document.querySelector("#total-chapters-count").textContent="3";' +
        'document.querySelector("#chapters-list-container").innerHTML=' +
        JSON.stringify('<a href="' + series + '/chuong-3">Chương 3 93 lượt xem</a>') + ';},400);</script>' + suggestions);
      if (pathname.startsWith(series + '/chuong-')) {
        const options = [1, 2, 3].map(n => '<option value="' + series + '/chuong-' + n + '">Chương ' + n + '</option>');
        return html('<h1>Truyện đang đọc Manga Chương 1 | Trang mẫu</h1>' +
          '<select data-chapter-dropdown>' + options.join('') + '<option value="' + another +
          '">Chương 733</option></select>' + suggestions);
      }
    }
    if (pathname === '/truyen') {
      const meta = {
        '@context': 'https://schema.org', '@type': 'ComicSeries', name, image: '/bia.webp',
        description: 'Một chuyến đi qua phố nhỏ trong cơn mưa.', author: { '@type': 'Person', name: 'An Nguyên' },
      };
      return html('<script type="application/ld+json">' + JSON.stringify(meta) + '</script><main><h1>' + name +
        '</h1><ul data-chapters>' + Array.from({ length: state.chapterCount }, (_, index) => index + 1).map(index => '<li><a href="/chuong/' + (index + offset) + '">' +
          label(index + offset) + '</a></li>').join('') + '</ul></main>');
    }
    if (slashRedirect && pathname === '/chuong/2') return res.writeHead(302, { Location: '/chuong/2/' }).end();
    const number = Number(pathname.match(/^\/chuong\/(\d+)\/?$/)?.[1]);
    if (lazyChapter && number === offset + 1) {
      return html('<link rel="up" href="/truyen"><style>body{margin:0}section{height:2000px}img{display:block}</style>' +
        '<main><h1>' + label(number) + '</h1><section>Phần đầu chương</section></main>' +
        '<script>window.addEventListener("scroll",()=>{' +
        'if(scrollY+innerHeight < document.documentElement.scrollHeight-15 || document.querySelector("#lazy-image"))return;' +
        'const image=document.createElement("img");image.id="lazy-image";image.src="/anh-tai-them.svg";' +
        'document.querySelector("main").append(image);},{passive:true});</script>');
    }
    if (number > offset && number <= offset + state.chapterCount) {
      const next = number < offset + state.chapterCount ? '<a id="next" href="/chuong/' + (number + 1) + '">Chương tiếp theo</a>' : '';
      const options = chapterPicker ? '<select class="select-reading">' + [3, 2, 1].map(index =>
        '<option value="/chuong/' + (index + offset) + '">' + label(index + offset) + '</option>').join('') + '</select>' : '';
      const promo = chapterPicker ? '<ins class="adsbygoogle" style="display:block;height:180px">Quảng cáo mẫu</ins>' : '';
      const heading = chapterPicker ? '<h1 class="current-book"><a href="/truyen">' + name + ' : ' + label(number) + '</a></h1>' :
        '<h1>' + label(number) + '</h1>';
      return html('<link rel="up" href="/truyen"><style>body{margin:0;background:#21192a;color:#fff}section{height:800px}a{color:#ffc5b2}</style>' +
        '<main>' + heading + options + promo + next + [1, 2, 3, 4, 5].map(page =>
        '<section data-page-number="' + page + '">Trang ' + page + '</section>').join('') + '</main>');
    }
    return html('<h1>Không tìm thấy</h1>', 404);
  });
  await listenFixture(server, host);
  return { state, origin: 'http://' + (host || '127.0.0.1') + ':' + server.address().port,
    close: () => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); } };
}

module.exports = { fixture, listenFixture };
