const truyenqq = require('./truyenqq');

const defaultSite = {
  hosts: [], chapterAreas: [], chapterUrlPattern: '', chapterPicker: '',
  adSelectors: [], keepAdRequests: false,
};

const knownSites = [truyenqq];

function siteFor(value) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || !['https:', 'http:'].includes(url.protocol)) return defaultSite;
  return knownSites.find(site => site.hosts.includes(url.hostname)) || defaultSite;
}

module.exports = { siteFor };
