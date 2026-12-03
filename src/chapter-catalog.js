const { address, comicRoute, linkKey, seriesChapters, sortChapters } = require('./model');

const chapterAreaSelector = '[data-chapters]:not(select), [data-chapter-list], .chapter-list, #chapter-list, #chapters, #chapters-list-container, ol.chapters, ul.chapters, .reading-list';

async function collectPageChapters(route, areaSelector, initialCount, chapterUrlPattern = '') {
  const current = new URL(location.href);
  const root = document.querySelector('main, [role=main], article') || document.body;
  const chapterLabel = /^(?:chương|chapter|chap\.?|ch\.|tập|episode|quyển|volume)\s*#?\s*\d+(?:[.,]\d+)?[a-z]?(?=$|[\s:·–—-])/i;
  const allLabel = /^(?:hiện|xem|tải|load|show|view)\s+(?:tất cả|all)(?:\s|$)/i;
  const moreLabel = /^(?:xem thêm|tải thêm|hiện thêm|nạp thêm|load more|show more|view more)(?:\s|$)/i;
  const nextLabel = /^(?:(?:trang (?:sau|tiếp(?: theo)?)|next page)(?:[\s›»→]|$)|next$)/i;
  const pagerSelector = '[data-chapter-pagination], .pagination, nav[aria-label*=pagination i], nav[aria-label*="phân trang" i]';
  const plainMore = /^(?:xem thêm|tải thêm|hiện thêm|nạp thêm|load more|show more|view more|hiện tất cả|xem tất cả|tải tất cả|show all|view all|load all)$/i;
  const chapterWord = /(?:^|\s)(?:chương|chapters?|tập)(?:\s|$|[.)])/i;
  const readText = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const areas = () => [...root.querySelectorAll(areaSelector)];
  const chapterUrl = chapterUrlPattern ? new RegExp(chapterUrlPattern, 'i') : null;
  const cleanUrl = value => {
    if (!value) return null;
    try {
      const url = new URL(value, document.baseURI);
      return url.origin === current.origin && !url.username && !url.password ? url : null;
    } catch { return null; }
  };
  const matchesSeries = url => {
    if (!route) return !chapterUrl || chapterUrl.test(url.pathname);
    const path = new URL(route.seriesUrl).pathname;
    if (!url.pathname.startsWith(path + '/')) return false;
    return /^\/(?:chuong|chapter|chap)-\d+(?:[.,]\d+)?[a-z]?\/?$/i.test(url.pathname.slice(path.length)) ||
      Boolean(chapterUrl?.test(url.pathname.slice(path.length)));
  };
  const linksIn = region => [...region.querySelectorAll('a[href]')].slice(0, 20000).flatMap(link => {
    if (link.closest('aside, [data-recommendations], [data-related]')) return [];
    const url = cleanUrl(link.getAttribute('href'));
    if (!url || url.href.split('#')[0] === current.href.split('#')[0] || !matchesSeries(url)) return [];
    const label = [...(link.innerText || '').split('\n'), ...[...link.children].map(child => child.textContent),
      link.getAttribute('title'), link.textContent].map(readText).find(line => chapterLabel.test(line));
    if (!label) return [];
    const prefix = label.match(chapterLabel)[0];
    const suffix = label.slice(prefix.length).trim();
    return [{ label: /^[:·–—-]\s/.test(suffix) ? prefix + ' ' + suffix : prefix, url: url.href }];
  });
  const trustedArea = control => {
    const reference = control.getAttribute('aria-controls');
    const target = reference ? document.getElementById(reference) : null;
    if (target && root.contains(target) && target.matches(areaSelector)) return target;
    const explicit = areas().find(area => area.contains(control) || area.parentElement === control.parentElement ||
      area.parentElement === control.parentElement?.parentElement);
    if (explicit) return explicit;
    if (!route || !chapterWord.test(readText(control.textContent))) return null;
    let region = control.parentElement;
    for (let level = 0; region && region !== root && level < 3; level += 1, region = region.parentElement) {
      if (linksIn(region).length >= 2) return region;
    }
    return null;
  };
  const enabled = node => !node.disabled && node.getAttribute('aria-disabled') !== 'true' &&
    !node.closest('[hidden], [aria-hidden=true], aside') && getComputedStyle(node).display !== 'none' &&
    getComputedStyle(node).visibility !== 'hidden' && node.getClientRects().length > 0;
  const controls = () => [...root.querySelectorAll('button, [role=button]')].slice(0, 500).flatMap(element => {
    const caption = readText(element.getAttribute('aria-label') || element.textContent);
    const paging = nextLabel.test(caption) && element.closest(pagerSelector);
    if (!(paging || allLabel.test(caption) || moreLabel.test(caption) || element.hasAttribute('data-load-more-chapters')) ||
        element.closest('form, a[href]') || element.hasAttribute('href') || !enabled(element)) return [];
    if (!paging && !chapterWord.test(caption) && !plainMore.test(caption) && !element.hasAttribute('data-load-more-chapters')) return [];
    const area = trustedArea(element);
    return area ? [{ element, caption, area, priority: allLabel.test(caption) ? 0 : paging ? 2 : 1 }] : [];
  }).sort((a, b) => a.priority - b.priority);
  const totalFrom = (caption, area) => {
    const marked = area?.getAttribute('data-chapter-count') || area?.parentElement?.getAttribute('data-chapter-count');
    const values = [...caption.matchAll(/(?:\/|\s)\s*(\d+(?:[.,]\d{3})*)\s+(?:chương|chapters?|tập)(?:\s|$|[.)])/gi)];
    return Math.max(Number(marked) || 0, ...values.map(match => Number(match[1].replace(/[.,]/g, ''))));
  };
  const namedTotal = () => {
    const nodes = root.querySelectorAll('h2,h3,h4,[role=heading],span,strong');
    for (const node of nodes) {
      const label = readText(node.textContent).match(/^(?:danh sách chương|chapter list|chapters)\s*\((\d+(?:[.,]\d{3})*)\)$/i);
      if (!label) continue;
      let region = node.parentElement;
      for (let level = 0; region && region !== root && level < 4; level += 1, region = region.parentElement) {
        if (region.matches(areaSelector) || region.querySelector(areaSelector) ||
            (route && linksIn(region).length >= 2)) return Number(label[1].replace(/[.,]/g, ''));
      }
    }
    return 0;
  };
  const findNextPage = () => {
    const links = [...document.querySelectorAll('link[rel~=next][href],a[rel~=next][href],a[data-chapter-next][href]')];
    const numbered = new Set();
    for (const area of areas()) {
      const box = area.closest('section,[role=region]') || area.parentElement;
      if (!box) continue;
      links.push(...[...box.querySelectorAll('a[href]')].filter(link =>
        nextLabel.test(readText(link.getAttribute('aria-label') || link.textContent))));
      for (const pager of box.querySelectorAll(pagerSelector)) {
        for (const link of pager.querySelectorAll('a[href]')) {
          if (/^\d+$/.test(readText(link.textContent))) numbered.add(link);
        }
      }
    }
    const basePath = (route ? new URL(route.seriesUrl).pathname : current.pathname)
      .replace(/\/(?:page|trang)\/\d+\/?$/i, '').replace(/\/$/, '');
    const validPage = link => {
      const target = cleanUrl(link.getAttribute('href'));
      if (!target || target.href.split('#')[0] === current.href.split('#')[0] ||
          (link.tagName !== 'LINK' && !enabled(link))) return null;
      const path = target.pathname.replace(/\/$/, '');
      const pagePath = path.replace(/\/(?:page|trang)\/\d+$/i, '');
      return pagePath === basePath && (path !== basePath || target.search) ? target : null;
    };
    for (const link of links) {
      const next = validPage(link);
      if (next) return next.href.split('#')[0];
    }
    const numberOf = url => {
      for (const key of ['page', 'p', 'trang', 'chapter_page']) {
        const value = url.searchParams.get(key);
        if (/^\d+$/.test(value || '')) return Number(value);
      }
      return Number(url.pathname.match(/\/(?:page|trang)\/(\d+)\/?$/i)?.[1]) || 0;
    };
    const after = numberOf(current) || 1;
    const pages = [...numbered].flatMap(link => {
      const target = validPage(link);
      const number = target && numberOf(target);
      return number > after && number === Number(readText(link.textContent)) ? [{ number, target }] : [];
    }).sort((a, b) => a.number - b.number);
    return pages[0]?.target.href.split('#')[0] || '';
  };
  const collected = new Map();
  const sample = () => {
    const regions = route ? [root] : areas();
    for (const region of regions) {
      for (const entry of linksIn(region)) collected.set(entry.url, entry);
    }
  };
  sample();
  let expected = Math.max(initialCount || 0, namedTotal());
  if ((route || areas().length) && collected.size < 3 && (!expected || collected.size < expected)) {
    const hydrateUntil = Date.now() + 1800;
    while (collected.size < 3 && Date.now() < hydrateUntil && (!expected || collected.size < expected)) {
      await new Promise(resolve => setTimeout(resolve, 120));
      sample();
      expected = Math.max(expected, namedTotal(),
        Number(root.querySelector('#total-chapters-count')?.textContent.trim()) || 0);
    }
  }
  let incomplete = false;
  const deadline = Date.now() + 6500;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const [button] = controls();
    const explicit = areas();
    const lazy = explicit.some(area => area.matches('[data-infinite-scroll], [data-chapter-infinite]'));
    expected = Math.max(expected, totalFrom(button?.caption || '', button?.area || explicit[0]));
    if (expected && collected.size >= expected) break;
    const scrollBox = (expected > collected.size || lazy) && explicit
      .flatMap(area => [area, area.parentElement, area.parentElement?.parentElement])
      .find(node => node && node !== root && node.clientHeight && node.scrollHeight > node.clientHeight + 10 &&
        /^(auto|scroll)$/.test(getComputedStyle(node).overflowY));
    if (!button && !scrollBox) break;
    const before = collected.size;
    let scrollTop;
    if (button) {
      button.element.click();
    } else {
      scrollTop = scrollBox.scrollTop;
      scrollBox.scrollTop = scrollBox.scrollHeight;
      if (scrollBox.scrollTop === scrollTop) scrollBox.dispatchEvent(new Event('scroll'));
    }
    sample();
    const waitUntil = Math.min(deadline, Date.now() + 1200);
    while (collected.size === before && Date.now() < waitUntil) {
      await new Promise(resolve => setTimeout(resolve, 100));
      sample();
    }
    if (scrollTop !== undefined && scrollBox.isConnected) scrollBox.scrollTop = scrollTop;
    if (collected.size === before || Date.now() >= deadline || attempt === 23) {
      incomplete = Boolean(controls().length || expected > collected.size);
      break;
    }
  }
  return { chapters: [...collected.values()], chapterCount: expected, nextPage: findNextPage(), catalogueIncomplete: incomplete };
}

function sameCatalogue(left, right) {
  const a = new URL(left);
  const b = new URL(right);
  const path = url => url.pathname.replace(/\/(?:page|trang)\/\d+\/?$/i, '').replace(/\/$/, '');
  return a.origin === b.origin && path(a) === path(b);
}

async function completeCatalogue(first, lookup, isCurrent = () => true) {
  if (first.kind !== 'ok' || first.reading) return first;
  const entries = [...first.chapters];
  const seen = new Set([linkKey(first.url)]);
  let page = first;
  let count = first.chapterCount || 0;
  let incomplete = Boolean(first.catalogueIncomplete);
  const deadline = Date.now() + 23000;
  for (let step = 0; page.nextPage && step < 32; step += 1) {
    const next = address(page.nextPage);
    if (!isCurrent() || Date.now() >= deadline || !next || seen.has(linkKey(next)) || !sameCatalogue(first.url, next)) break;
    seen.add(linkKey(next));
    const result = await lookup(next, Math.max(1, deadline - Date.now()));
    if (result.kind !== 'ok' || result.reading || !sameCatalogue(first.url, result.url)) break;
    entries.push(...result.chapters);
    count = Math.max(count, result.chapterCount || 0);
    incomplete ||= Boolean(result.catalogueIncomplete);
    page = result;
  }
  const chapters = sortChapters(seriesChapters(first.sourceUrl, entries));
  return { ...first, chapters, chapterCount: count, catalogueIncomplete: (count > chapters.length) ||
    ((incomplete || Boolean(page.nextPage)) && (!count || chapters.length < count)) };
}

module.exports = { chapterAreaSelector, collectPageChapters, completeCatalogue };
