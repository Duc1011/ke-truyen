async function inspectPage(route, areaSelector, chapterUrlPattern = '', customPicker = '') {
  const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const meta = name => document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]')?.content || '';
  const value = element => element?.getAttribute('content') || element?.getAttribute('href') || element?.textContent || '';
  const url = element => element?.getAttribute('href') || element?.getAttribute('src') || element?.getAttribute('content') || '';
  const root = document.querySelector('main, [role=main], article') || document.body;
  const heading = text(root?.querySelector('h1')?.textContent);
  const chapterPattern = /^(?:chương|chapter|chap\.?|ch\.|tập|episode|quyển|volume)\s*#?\s*\d/i;
  const chapterOption = 'select[data-chapters] option, select[data-chapter-dropdown] option, select.select-reading option, select[id*=chapter i] option';
  const currentUrl = new URL(location.href);
  const fromRule = chapterUrlPattern ? new RegExp(chapterUrlPattern, 'i').exec(currentUrl.pathname) : null;
  const knownChapter = Boolean(route?.chapter || fromRule);
  const cataloguePicker = () => root?.querySelector(customPicker || 'select[data-chapter-dropdown]');
  if (knownChapter && cataloguePicker()?.options.length === 1) {
    for (let attempt = 0; attempt < 12 && cataloguePicker()?.options.length === 1; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  }
  const optionLinks = [...(root || document).querySelectorAll(chapterOption)].slice(0, 2000)
    .map(option => {
      const target = option.getAttribute('data-url') || option.value;
      if (!target || !/[/#?]/.test(target)) return null;
      try {
        const targetUrl = new URL(target, document.baseURI);
        if (targetUrl.protocol !== currentUrl.protocol || targetUrl.host !== currentUrl.host) return null;
        return { url: targetUrl.href, label: text(option.textContent), current: targetUrl.href === currentUrl.href };
      } catch { return null; }
    })
    .filter(option => option && chapterPattern.test(option.label));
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
  const parentLink = document.querySelector('link[rel~=up][href], a[rel~=up][href], a[itemprop~=isPartOf][href], [itemprop~=isPartOf] a[href]') ||
    (optionLinks.length ? root?.querySelector('h1.current-book a[href]') : null);
  const markedChapter = text(value(root?.querySelector('[data-chapter-title], [itemprop=chapterName]')));
  const headingParts = heading.split(/\s+[-–—:]\s+|\s+[:：]\s*/);
  const headingChapter = headingParts.length > 1 ? headingParts.at(-1) : '';
  const ruleLabel = fromRule?.[1] ? 'Chương ' + fromRule[1] : '';
  const ruleSource = fromRule?.index > 0 ? currentUrl.origin + currentUrl.pathname.slice(0, fromRule.index) : '';
  const chapterLabel = text(chapter?.name) || markedChapter || optionLinks.find(option => option.current)?.label ||
    (chapterPattern.test(heading) ? heading : '') || (knownChapter && chapterPattern.test(headingChapter) ? headingChapter : '') ||
    route?.chapter || ruleLabel;
  const reading = Boolean(chapter || chapterLabel || fromRule);
  const author = parsed => array(parsed).map(entry => text(typeof entry === 'string' ? entry : entry?.name)).filter(Boolean).join(', ');
  const ogType = meta('og:type').toLowerCase();
  const chapterArea = root?.querySelector(areaSelector);
  const links = [...(chapterArea || (route ? root : null))?.querySelectorAll('a[href]') || []].slice(0, 2500)
    .filter(link => !link.closest('aside, [data-recommendations], [data-related]'))
    .map(link => {
      const label = text(link.innerText?.split(/\r?\n/)[0]) || text(link.textContent);
      return { url: url(link), label: chapterPattern.test(label) ? label : text(link.getAttribute('title')) || label };
    })
    .filter(link => chapterPattern.test(link.label) || (chapterArea && /^\d+(?:[.,]\d+)?[a-z]?$/i.test(link.label)));
  const parts = array(comic?.hasPart).filter(item => is(item, /^(Chapter|Episode|ComicIssue)$/i) || chapterPattern.test(text(item?.name)))
    .map(item => ({ url: entityUrl(item), label: text(item?.name) }));
  const bookPage = Boolean(!reading && (comic || ogType === 'book' || chapterArea || links.length > 1));
  const bookEntity = reading ? (typeof parent === 'object' ? parent : comic) : comic;
  const img = array(bookEntity?.image)[0];
  const authorOnPage = value(root?.querySelector('a[rel=author], [itemprop=author] [itemprop=name], [itemprop=author]'));
  const first = !reading ? [...root?.querySelectorAll('a[href]') || []]
    .find(link => /đọc chương đầu|^chương đầu|^đọc từ đầu|^read from (?:the )?(?:start|beginning)/i.test(text(link.textContent))) : null;
  const countLabel = text(root?.querySelector('#total-chapters-count')?.textContent);
  const section = chapterArea?.closest('section,[role=region]') || chapterArea?.parentElement;
  const headingCount = [...section?.querySelectorAll('h2,h3,h4,[role=heading]') || []].map(node => text(node.textContent))
    .find(label => /^(?:danh sách chương|chapter list|chapters)\s*\(\d+\)/i.test(label));
  const password = Boolean(document.querySelector('input[type=password]'));
  const authPath = /(?:^|\/)(?:login|log-in|signin|sign-in|dang-nhap|connexion|auth)(?:[/.]|$)/i.test(location.pathname);
  const authHeading = /^(?:đăng nhập|log[ -]?in|sign[ -]?in|authentication required)\b/i.test(heading);
  return {
    url: location.href,
    base: document.baseURI,
    canonical: url(document.querySelector('link[rel=canonical]')),
    login: password && (authPath || authHeading || !root?.querySelector('h1') && !comic),
    source: route?.seriesUrl || (reading ?
      entityUrl(parent) || url(parentLink) || (comic !== chapter ? entityUrl(comic) : '') || ruleSource : ''),
    chapter: chapterLabel,
    reading,
    hasChapterPicker: optionLinks.length > 0,
    chapterCount: reading ? 0 : (Number(countLabel) || Number(headingCount?.match(/\((\d+)\)/)?.[1]) || 0),
    firstChapter: url(first),
    title: text(bookEntity?.name) || (bookPage ? heading || meta('og:title') : ''),
    author: author(bookEntity?.author) || (bookPage ? text(authorOnPage) || meta('author') : ''),
    description: text(bookEntity?.description) || (bookPage ?
      text(value(root?.querySelector('[itemprop=description]'))) || meta('og:description') || meta('description') : ''),
    coverUrl: (typeof img === 'string' ? img : img?.contentUrl || img?.url) ||
      (bookPage ? url(root?.querySelector('[itemprop=image]')) || meta('og:image') : ''),
    chapters: reading && optionLinks.length ? optionLinks : [...parts, ...links],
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
  const trimmed = document.querySelector('[data-ke-truyen-trim]');
  const pendingImages = [...document.images].filter(image => {
    if (image.complete || !image.getClientRects().length) return false;
    const { top, bottom } = image.getBoundingClientRect();
    return bottom >= 0 && top < innerHeight * 2;
  }).length;
  return { y: current, range, page, viewport: root.clientHeight, pendingImages, autoScrolling: Boolean(globalThis.keTruyenScroll),
    ...(trimmed ? { bannerTrimmed: true } : {}) };
}

function setPosition(position) {
  const root = document.scrollingElement;
  if (!root) return false;
  const max = root.scrollHeight - root.clientHeight;
  const trimmed = document.querySelector('[data-ke-truyen-trim]');
  const removed = !position.bannerTrimmed && trimmed ?
    trimmed.getBoundingClientRect().height * Number(trimmed.dataset.keTruyenTrim) / trimmed.naturalHeight : 0;
  const y = Math.max(0, position.y - removed);
  const range = Math.max(0, position.range - removed);
  if (position.page) {
    const marker = document.querySelector('[data-page-number="' + Number(position.page) + '"]');
    if (marker && max > 0 && Math.abs(max - position.range) > 40) {
      marker.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    }
  }
  if (max < Math.max(y, range * 0.7) && document.readyState !== 'complete') return false;
  if (y > max + 20 && max < range * 0.7) return false;
  window.scrollTo({ top: Math.min(y, max), behavior: 'instant' });
  return true;
}

module.exports = { inspectPage, getPosition, setPosition };
