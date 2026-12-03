const DEMO_URL = 'ke-truyen-mau://thu-vien/den-qua-pho';

function address(value, base) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base);
    if (url.username || url.password) return '';
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
    if (url.protocol === 'ke-truyen-mau:' && url.host === 'thu-vien') return url.href;
  } catch { /* Invalid URL. */ }
  return '';
}

function linkKey(value) {
  const valid = address(value);
  if (!valid) return '';
  const url = new URL(valid);
  if (!url.hash.startsWith('#/') && !url.hash.startsWith('#!')) url.hash = '';
  const ignored = ['fbclid', 'gclid'];
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('utm_') || ignored.includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.pathname.length > 1 && !url.pathname.match(/\/\/$/)) url.pathname = url.pathname.replace(/\/$/, '');
  return url.href;
}

function shortText(value, max = 220) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function chapterKey(label) {
  const normalized = String(label || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const match = normalized.match(/^(chuong|chapter|chap|ch\.?|tap|episode|ep\.?|quyen|volume|vol\.?|#)?\s*(\d+(?:[.,]\d+)?)([a-z]?)\b/);
  if (!match) return '';
  const [, prefix, number, suffix] = match;
  let kind = 'chapter';
  if (/^(tap|episode|ep)/.test(prefix)) kind = 'episode';
  if (/^(quyen|vol)/.test(prefix)) kind = 'volume';
  return `${kind}:${Number(number.replace(',', '.'))}${suffix}`;
}

function chaptersBefore(chapters, progress) {
  const currentUrl = linkKey(progress?.url);
  if (!currentUrl) return [];
  const numbered = chapters.map(chapter => ({ chapter, key: chapterKey(chapter.label), url: linkKey(chapter.url) }));
  const key = chapterKey(progress.label) || numbered.find(entry => entry.url === currentUrl)?.key;
  if (!key || numbered.some(entry => !entry.key)) return [];
  const current = numbered.find(entry => entry.url === currentUrl);
  if (current && current.key !== key) return [];
  const [kind, value] = key.split(':');
  const number = Number.parseFloat(value);
  return numbered.filter(entry => {
    const [entryKind, entryNumber] = entry.key.split(':');
    return entry.url !== currentUrl && entryKind === kind && Number.parseFloat(entryNumber) < number;
  }).map(entry => entry.chapter);
}

function chapterMatch(progress, choices) {
  if (!progress) return null;
  const exactUrl = choices.find(chapter => linkKey(chapter.url) === linkKey(progress.url) && progress.url);
  if (exactUrl) return exactUrl;
  const key = chapterKey(progress.label);
  if (!key) return null;
  const matches = choices.filter(chapter => chapterKey(chapter.label) === key);
  if (matches.length !== 1) return null;
  const subtitle = label => label.replace(/^[^\d]*\d+(?:[.,]\d+)?[a-z]?\b/i, '')
    .replace(/^[\s:·.–—-]+/, '').trim().toLocaleLowerCase('vi');
  const before = subtitle(progress.label);
  const after = subtitle(matches[0].label);
  if (before && choices.some(chapter => chapterKey(chapter.label) !== key && subtitle(chapter.label) === before)) return null;
  return before && after && before !== after ? null : matches[0];
}

function chaptersOf(items) {
  const chapters = new Map();
  for (const entry of Array.isArray(items) ? items : []) {
    const url = address(entry?.url);
    const label = shortText(entry?.label);
    if (url && label && !chapters.has(linkKey(url))) chapters.set(linkKey(url), { url, label });
  }
  return [...chapters.values()];
}

function sortChapters(items) {
  const ordered = items.map(chapter => {
    const [kind, key = ''] = chapterKey(chapter.label).split(':');
    return { chapter, kind, number: Number.parseFloat(key), suffix: key.replace(/^[\d.]+/, '') };
  });
  const kind = ordered[0]?.kind;
  if (!kind || !ordered.every(item => item.kind === kind)) return items;
  return ordered.sort((a, b) => a.number - b.number || a.suffix.localeCompare(b.suffix, 'vi'))
    .map(item => item.chapter);
}

function comicRoute(value) {
  const valid = address(value);
  if (!valid) return null;
  const url = new URL(valid);
  const match = url.pathname.match(/^(\/truyen-tranh\/[^/]+)(?:\/(?:chuong|chapter|chap)-(\d+(?:[.,]\d+)?[a-z]?))?\/?$/i);
  if (!match) return null;
  const [, path, number] = match;
  return { seriesUrl: url.origin + path, chapter: number ? 'Chương ' + number : '' };
}

function seriesChapters(source, items) {
  const chapters = chaptersOf(items);
  const series = comicRoute(source);
  if (!series) return chapters;
  return chapters.filter(chapter => {
    const route = comicRoute(chapter.url);
    return route?.chapter && route.seriesUrl === series.seriesUrl;
  });
}

function isDifferentComic(source, target) {
  const from = comicRoute(source);
  const to = comicRoute(target);
  return Boolean(from && to && from.seriesUrl !== to.seriesUrl &&
    new URL(from.seriesUrl).origin === new URL(to.seriesUrl).origin);
}

module.exports = { DEMO_URL, address, linkKey, shortText, chaptersBefore, chapterMatch, chaptersOf, sortChapters, comicRoute, seriesChapters, isDifferentComic };
