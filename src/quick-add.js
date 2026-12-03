const { address, linkKey, shortText } = require('./model');

const bookmarklet = "javascript:location.href='ke-truyen://add?url='+encodeURIComponent(location.href)";

function httpLink(value) {
  const url = address(value);
  return /^https?:\/\//i.test(url) ? url : '';
}

function protocolLink(value) {
  const link = typeof value === 'string' && value.length < 65536 ? URL.parse(value) : null;
  if (link?.protocol !== 'ke-truyen:' || link.hostname !== 'add' || link.username || link.password ||
      link.port || link.hash || !['', '/'].includes(link.pathname)) return '';
  const urls = link.searchParams.getAll('url');
  return urls.length === 1 ? httpLink(urls[0]) : '';
}

function unescapeHTML(text) {
  const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (original, key) => {
    if (key[0] !== '#') return entities[key.toLowerCase()] || original;
    const hex = key[1].toLowerCase() === 'x';
    const code = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : original;
  });
}

function uniqueLinks(records) {
  const seen = new Set();
  const links = [];
  for (const record of records) {
    const url = httpLink(record?.url);
    const key = linkKey(url);
    if (!url || seen.has(key)) continue;
    seen.add(key);
    links.push({ url, title: shortText(record.title) });
  }
  return links;
}

function bookmarkLinks(html) {
  const records = Array.from(html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi), ([, attributes, label]) => {
    const value = attributes.match(/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    return {
      url: unescapeHTML(value?.[1] || value?.[2] || value?.[3] || ''),
      title: unescapeHTML(label.replace(/<[^>]*>/g, '')),
    };
  });
  return uniqueLinks(records);
}

module.exports = { bookmarklet, httpLink, protocolLink, bookmarkLinks, uniqueLinks };
