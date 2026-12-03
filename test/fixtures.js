const { createServer } = require('node:http');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const artwork = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'assets', 'bia-mau.webp'));
const chapterTitles = ['Mưa đầu mùa', 'Nhịp cầu đá', 'Buổi sớm'];

async function fixture({ host, offset = 0, name = 'Đèn phố mưa' } = {}) {
  const state = { oldBroken: false, replies: [] };
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    state.replies.push(pathname);
    res.setHeader('cache-control', 'no-store');
    const html = (content, status = 200) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
      .end('<!doctype html><html lang="vi"><meta charset="utf-8"><title>Trang kiểm thử</title>' + content);
    const label = number => 'Chương ' + number + ' · ' + chapterTitles[number - offset - 1];
    if (pathname === '/mat') return html('<h1>Đã xóa nội dung</h1>', 404);
    if (pathname === '/login') return html('<main><h1>Đăng nhập</h1><form><input type="password"></form></main>');
    if (pathname === '/tai-cham') return;
    if (pathname === '/trang-thu-cong') return html('<h1>Trang không có dữ liệu truyện</h1><p>Kéo xuống để đọc.</p><div style="height:3200px"></div>');
    if (pathname === '/bia.webp') return res.writeHead(200, { 'content-type': 'image/webp' }).end(artwork);
    if (state.oldBroken) return html('<h1>Nguồn cũ đã gỡ nội dung</h1>', 404);
    if (pathname === '/truyen') {
      const meta = {
        '@context': 'https://schema.org', '@type': 'ComicSeries', name, image: '/bia.webp',
        description: 'Một chuyến đi qua phố nhỏ trong cơn mưa.', author: { '@type': 'Person', name: 'An Nguyên' },
      };
      return html('<script type="application/ld+json">' + JSON.stringify(meta) + '</script><main><h1>' + name +
        '</h1><ul data-chapters>' + [1, 2, 3].map(index => '<li><a href="/chuong/' + (index + offset) + '">' +
          label(index + offset) + '</a></li>').join('') + '</ul></main>');
    }
    const number = Number(pathname.match(/^\/chuong\/(\d+)$/)?.[1]);
    if (number > offset && number <= offset + 3) {
      const next = number < offset + 3 ? '<a id="next" href="/chuong/' + (number + 1) + '">Chương tiếp theo</a>' : '';
      return html('<link rel="up" href="/truyen"><style>body{margin:0;background:#21192a;color:#fff}section{height:800px}a{color:#ffc5b2}</style>' +
        '<main><h1>' + label(number) + '</h1>' + next + [1, 2, 3, 4, 5].map(page =>
        '<section data-page-number="' + page + '">Trang ' + page + '</section>').join('') + '</main>');
    }
    return html('<h1>Không tìm thấy</h1>', 404);
  });
  server.listen(0, host === 'localhost' ? '::' : '127.0.0.1');
  await once(server, 'listening');
  return { state, origin: 'http://' + (host || '127.0.0.1') + ':' + server.address().port,
    close: () => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); } };
}

module.exports = { fixture };
