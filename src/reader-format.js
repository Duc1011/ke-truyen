const { createHash } = require('node:crypto');
const { siteFor } = require('./sites');

const blockHosts = ['doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com', 's.shopee.vn'];

function isAdRequest(details) {
  if (details.resourceType === 'mainFrame') return false;
  const host = new URL(details.url).hostname;
  if (!blockHosts.some(domain => host === domain || host.endsWith('.' + domain))) return false;
  if (siteFor(details.initiatorOrigin).keepAdRequests || siteFor(details.referrer).keepAdRequests) return false;
  const web = details.webContents;
  const pageUrl = details.frame?.top?.url || (web && !web.isDestroyed() ? web.getURL() : '');
  return !siteFor(pageUrl).keepAdRequests;
}

function cosmeticRules(url) {
  const general = [
    'ins.adsbygoogle', '[id^="google_ads_iframe_"]', '[id^="div-gpt-ad-"]',
    ...blockHosts.map(host => 'iframe[src*="' + host + '/"]'),
    ...siteFor(url).adSelectors,
  ];
  return general.join(',\n') + '\n{ display: none !important; }';
}

function findFirstImage(selector) {
  const image = document.querySelector(selector);
  if (!image) return '';
  const source = image.dataset.src || image.currentSrc || image.src;
  return source ? new URL(source, location.href).href : '';
}

async function trimLeadingBanner(imageUrl, format) {
  const image = document.querySelector(format.selector);
  if (!image || image.hasAttribute('data-ke-truyen-trim') || image.src !== imageUrl) return false;
  if (!image.naturalWidth) {
    await Promise.race([image.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 900))]);
  }
  if (image.currentSrc !== imageUrl || image.naturalWidth !== format.width || image.naturalHeight !== format.height) return false;
  const wrapper = document.createElement('div');
  wrapper.style.overflow = 'hidden';
  image.before(wrapper);
  wrapper.append(image);
  image.dataset.keTruyenTrim = String(format.pixels);
  const fit = () => {
    const trimmed = image.getBoundingClientRect().height * format.pixels / format.height;
    image.style.setProperty('margin-top', -trimmed + 'px', 'important');
  };
  fit();
  new ResizeObserver(fit).observe(image);
  return true;
}

async function hasBannerPrefix(imageUrl, referrer, banner) {
  let stream;
  try {
    const response = await fetch(imageUrl, {
      signal: AbortSignal.timeout(3500), redirect: 'error',
      headers: { Range: 'bytes=0-' + (banner.prefixSize - 1), Referer: referrer },
    });
    if (!response.ok || !response.body) return false;
    stream = response.body.getReader();
    const hash = createHash('sha256');
    let remaining = banner.prefixSize;
    while (remaining) {
      const { done, value } = await stream.read();
      if (done) return false;
      const chunk = value.subarray(0, remaining);
      remaining -= chunk.length;
      hash.update(chunk);
    }
    return hash.digest('hex') === banner.prefixHash;
  } catch {
    return false;
  } finally {
    await stream?.cancel().catch(() => {});
  }
}

async function cleanChapterImage(page, url, serial) {
  const rules = siteFor(url);
  const banner = rules.banner;
  if (!banner) return;
  const site = new URL(url);
  if (!new RegExp(rules.chapterUrlPattern, 'i').test(site.pathname)) return;
  const imageUrl = await page.run(findFirstImage, [banner.selector]);
  if (!imageUrl) return;
  const { protocol, hostname, pathname } = new URL(imageUrl);
  if (protocol !== 'https:' || !new RegExp(banner.hostPattern, 'i').test(hostname) ||
      !new RegExp(banner.pathPattern, 'i').test(pathname)) return;
  // The first JPEG can contain both the banner and story. Check the banner bytes before cropping.
  if (await hasBannerPrefix(imageUrl, url, banner) && serial === page.serial && !page.web.isDestroyed()) {
    await page.run(trimLeadingBanner, [imageUrl, banner]);
  }
}

module.exports = { isAdRequest, cosmeticRules, cleanChapterImage };
