const { readFile } = require('node:fs/promises');
const path = require('node:path');

const assets = path.join(__dirname, 'ui', 'assets');
const chapters = ['Một ngọn đèn trong mưa', 'Bên kia cầu đá', 'Khi trời hửng sáng'];
const paragraphs = [
  'Khi chiếc đèn cuối cùng sáng lên, phố ven sông như gần thêm một chút.',
  'Qua cầu đá, cậu nghe tiếng nước chạm vào thành thuyền.',
  'Mưa tạnh. Ở đầu ngõ, có người vẫn để đèn chờ.',
];

function html(title, content) {
  return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>' + title + '</title><style>body{background:#191724;color:#f4e5de;font:17px/1.65 "Segoe UI",system-ui,sans-serif;margin:0}' +
    'main{max-width:760px;margin:0 auto;padding:36px 24px}h1{font-size:clamp(28px,4.5vw,44px);font-weight:650;line-height:1.2;margin:.35em 0}' +
    'a{color:#ffc4b6}img{width:100%;display:block;border-radius:8px}figure{margin:24px 0 42px}' +
    'figcaption{color:#dbcbc8;text-align:center;padding:14px}nav{display:flex;gap:20px;flex-wrap:wrap}li{padding:6px}' +
    'header{display:flex;gap:30px;align-items:center;flex-wrap:wrap}header img{width:180px}header div{flex:1;min-width:240px}</style>' +
    '<main>' + content + '</main></html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function demoPage(request) {
  const { pathname } = new URL(request.url);
  if (pathname === '/bia.webp' || pathname === '/pho.webp') {
    const image = await readFile(path.join(assets, pathname === '/bia.webp' ? 'bia-mau.webp' : 'pho-den.webp'));
    return new Response(image, { headers: { 'Content-Type': 'image/webp' } });
  }
  if (pathname === '/den-qua-pho') {
    const metadata = {
      '@context': 'https://schema.org', '@type': 'ComicSeries', name: 'Đèn qua phố',
      author: { '@type': 'Person', name: 'Kệ Truyện' },
      description: 'Một người lữ hành đến phố ven sông trong đêm mưa, mang theo một chiếc đèn và lời hẹn.',
      image: '/bia.webp',
    };
    return html(metadata.name, '<script type="application/ld+json">' + JSON.stringify(metadata) + '</script>' +
      '<header><img src="/bia.webp" alt="Bìa Đèn qua phố"><div><small>TRUYỆN MẪU</small><h1>Đèn qua phố</h1><p>' +
      metadata.description + '</p></div></header><h2>Danh sách chương</h2><ol data-chapters>' +
      chapters.map((title, i) => '<li><a href="/chuong-' + (i + 1) + '">Chương ' + (i + 1) + ' · ' + title + '</a></li>').join('') + '</ol>');
  }
  const index = Number(pathname.match(/^\/chuong-([1-3])$/)?.[1]) - 1;
  if (Number.isInteger(index) && chapters[index]) {
    const title = 'Chương ' + (index + 1) + ' · ' + chapters[index];
    return html(title, '<a rel="up" href="/den-qua-pho">Đèn qua phố</a><h1>' + title + '</h1>' +
      paragraphs.map((line, i) => '<figure data-page-number="' + (i + 1) + '"><img alt="Phố ven sông trong đêm" src="' +
      (i % 2 ? '/bia.webp' : '/pho.webp') + '"><figcaption>' + line + '</figcaption></figure>').join('') +
      '<nav><a href="/den-qua-pho">Danh sách chương</a>' +
      (index < 2 ? '<a href="/chuong-' + (index + 2) + '">Chương tiếp theo</a>' : '') + '</nav>');
  }
  return new Response('Không tìm thấy', { status: 404 });
}

module.exports = { demoPage };
