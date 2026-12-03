const { createHash } = require('node:crypto');

const truyenQQHosts = new Set(['truyenqq.com.vn', 'www.truyenqq.com.vn']);
const blockHosts = ['doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com', 's.shopee.vn'];
const banner = {
  width: 800,
  height: 23634,
  pixels: 3634,
  prefixSize: 65536,
  prefixHash: '661610405855fb1a8cc47dd0c1bb9e49010c110ce4e2b519808f813edc62b1b6',
};

function isTruyenQQPage(value) {
  const url = URL.parse(value || '');
  return Boolean(url && /^https?:$/.test(url.protocol) && truyenQQHosts.has(url.hostname));
}

function isAdRequest(details) {
  if (details.resourceType === 'mainFrame') return false;
  const host = new URL(details.url).hostname;
  if (!blockHosts.some(domain => host === domain || host.endsWith('.' + domain))) return false;
  // TruyenQQ requires its advertising requests to complete before displaying the chapter.
  if (isTruyenQQPage(details.initiatorOrigin) || isTruyenQQPage(details.referrer)) return false;
  const web = details.webContents;
  const pageUrl = details.frame?.top?.url || (web && !web.isDestroyed() ? web.getURL() : '');
  return !isTruyenQQPage(pageUrl);
}

function cosmeticRules(url) {
  const general = [
    'ins.adsbygoogle', '[id^="google_ads_iframe_"]', '[id^="div-gpt-ad-"]',
    ...blockHosts.map(host => 'iframe[src*="' + host + '/"]'),
  ];
  if (isTruyenQQPage(url)) general.push('.productafs');
  return general.join(',\n') + '\n{ display: none !important; }';
}

function findFirstImage() {
  const image = document.querySelector('main.chapter .reading-content .inner > img');
  if (!image) return '';
  const source = image.dataset.src || image.currentSrc || image.src;
  return source ? new URL(source, location.href).href : '';
}

async function trimLeadingBanner(imageUrl, format) {
  const image = document.querySelector('main.chapter .reading-content .inner > img');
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

async function hasBannerPrefix(imageUrl, referrer) {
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
  const site = new URL(url);
  if (!isTruyenQQPage(url) || !/\/chapter-\d+(?:[.,]\d+)?[a-z]?\/?$/i.test(site.pathname)) return;
  const imageUrl = await page.run(findFirstImage);
  if (!imageUrl) return;
  const { protocol, hostname, pathname } = new URL(imageUrl);
  if (protocol !== 'https:' || !/^s\d+\.cc3t\.net$/i.test(hostname) || !/^\/chapters\/.*-0\.jpg$/i.test(pathname)) return;
  // The first JPEG can contain both the banner and story. Check the banner bytes before cropping.
  if (await hasBannerPrefix(imageUrl, url) && serial === page.serial && !page.web.isDestroyed()) {
    await page.run(trimLeadingBanner, [imageUrl, banner]);
  }
}

module.exports = { isAdRequest, cosmeticRules, cleanChapterImage };
