function inspectPage() {
  const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const meta = name => document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]')?.content || '';
  const value = element => element?.getAttribute('content') || element?.getAttribute('href') || element?.textContent || '';
  const url = element => element?.getAttribute('href') || element?.getAttribute('src') || element?.getAttribute('content') || '';
  const root = document.querySelector('main, [role=main], article') || document.body;
  const heading = text(root?.querySelector('h1')?.textContent);
  const chapterPattern = /^(?:chương|chapter|chap\.?|ch\.|tập|episode|quyển|volume)\s*#?\s*\d/i;
  const array = field => Array.isArray(field) ? field : field ? [field] : [];
  const structured = [];
  function add(value) {
    for (const item of array(value)) {
      if (!item || typeof item !== 'object' || structured.length >= 100) continue;
      structured.push(item);
      add(item['@graph']);
      add(item.mainEntity);
    }
  }
  for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 20)) {
    if (script.textContent.length > 500_000) continue;
    try { add(JSON.parse(script.textContent)); } catch { /* Some sites include invalid JSON. */ }
  }
  const is = (item, pattern) => array(item?.['@type']).some(type => typeof type === 'string' && pattern.test(type.split('/').pop()));
  const entityUrl = item => typeof item === 'string' ? item : item?.url || item?.['@id'] || '';
  const entities = structured.filter(item => is(item, /^(Book|ComicSeries|CreativeWorkSeries|ComicStory|Manga)$/i));
  const comic = entities.find(item => is(item, /^(Book|ComicSeries|Manga)$/i)) || entities[0];
  const chapter = structured.find(item => is(item, /^(Chapter|Episode|ComicIssue)$/i));
  const parent = chapter?.isPartOf || chapter?.partOfSeries || comic?.isPartOf;
  const parentLink = document.querySelector('link[rel~=up][href], a[rel~=up][href], a[itemprop~=isPartOf][href], [itemprop~=isPartOf] a[href]');
  const markedChapter = text(value(root?.querySelector('[data-chapter-title], [itemprop=chapterName]')));
  const chapterLabel = text(chapter?.name) || markedChapter || (chapterPattern.test(heading) ? heading : '');
  const reading = Boolean(chapter || chapterLabel);
  const author = parsed => array(parsed).map(entry => text(typeof entry === 'string' ? entry : entry?.name)).filter(Boolean).join(', ');
  const ogType = meta('og:type').toLowerCase();
  const chapterArea = root?.querySelector('[data-chapters], .chapter-list, #chapter-list, #chapters, ol.chapters, ul.chapters');
  const links = [...(chapterArea || root || document).querySelectorAll('a[href]')].slice(0, 2500)
    .map(link => ({ url: url(link), label: text(link.getAttribute('title')) || text(link.textContent) }))
    .filter(link => chapterPattern.test(link.label) || (chapterArea && /^\d+(?:[.,]\d+)?[a-z]?$/i.test(link.label)));
  const parts = array(comic?.hasPart).filter(item => is(item, /^(Chapter|Episode|ComicIssue)$/i) || chapterPattern.test(text(item?.name)))
    .map(item => ({ url: entityUrl(item), label: text(item?.name) }));
  const bookPage = Boolean(!reading && (comic || ogType === 'book' || chapterArea || links.length > 1));
  const bookEntity = reading ? (typeof parent === 'object' ? parent : comic) : comic;
  const img = array(bookEntity?.image)[0];
  const authorOnPage = value(root?.querySelector('a[rel=author], [itemprop=author] [itemprop=name], [itemprop=author]'));
  const password = Boolean(document.querySelector('input[type=password]'));
  const authPath = /(?:^|\/)(?:login|log-in|signin|sign-in|dang-nhap|connexion|auth)(?:[/.]|$)/i.test(location.pathname);
  const authHeading = /^(?:đăng nhập|log[ -]?in|sign[ -]?in|authentication required)\b/i.test(heading);
  return {
    url: location.href,
    base: document.baseURI,
    canonical: url(document.querySelector('link[rel=canonical]')),
    login: password && (authPath || authHeading || !root?.querySelector('h1') && !comic),
    source: reading ? entityUrl(parent) || url(parentLink) || (comic !== chapter ? entityUrl(comic) : '') : '',
    chapter: chapterLabel,
    reading,
    title: text(bookEntity?.name) || (bookPage ? heading || meta('og:title') : ''),
    author: author(bookEntity?.author) || (bookPage ? text(authorOnPage) || meta('author') : ''),
    description: text(bookEntity?.description) || (bookPage ?
      text(value(root?.querySelector('[itemprop=description]'))) || meta('og:description') || meta('description') : ''),
    coverUrl: (typeof img === 'string' ? img : img?.contentUrl || img?.url) ||
      (bookPage ? url(root?.querySelector('[itemprop=image]')) || meta('og:image') : ''),
    chapters: [...parts, ...links],
  };
}

function getPosition() {
  const root = document.scrollingElement;
  if (!root || document.readyState !== 'complete') return null;
  const range = Math.max(0, root.scrollHeight - root.clientHeight);
  const current = Math.round(root.scrollTop);
  const marker = [...document.querySelectorAll('main [data-page-number], article [data-page-number], [data-reader] [data-page-number]')]
    .find(element => {
      const bounds = element.getBoundingClientRect();
      return bounds.height > 80 && bounds.top < innerHeight * 0.42 && bounds.bottom > innerHeight * 0.42;
    });
  const page = Number(marker?.getAttribute('data-page-number')) || null;
  return { y: current, range, page };
}

function setPosition(position) {
  const root = document.scrollingElement;
  if (!root) return false;
  const max = root.scrollHeight - root.clientHeight;
  if (position.page) {
    const marker = document.querySelector('[data-page-number="' + Number(position.page) + '"]');
    if (marker && max > 0 && Math.abs(max - position.range) > 40) {
      marker.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    }
  }
  if (max < Math.max(position.y, position.range * 0.7) && document.readyState !== 'complete') return false;
  if (position.y > max + 20 && max < position.range * 0.7) return false;
  window.scrollTo({ top: Math.min(position.y, max), behavior: 'instant' });
  return true;
}

module.exports = { inspectPage, getPosition, setPosition };
