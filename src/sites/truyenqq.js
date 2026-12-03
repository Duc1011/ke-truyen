module.exports = {
  hosts: ['truyenqq.com.vn', 'www.truyenqq.com.vn'],
  chapterAreas: ['.list-chapter'],
  chapterUrlPattern: '/chapter-(\\d+(?:[.,]\\d+)?[a-z]?)/?$',
  chapterPicker: 'select.select-reading',
  adSelectors: ['.productafs'],
  keepAdRequests: true,
  banner: {
    selector: 'main.chapter .reading-content .inner > img',
    hostPattern: '^s\\d+\\.cc3t\\.net$',
    pathPattern: '^/chapters/.*-0\\.jpg$',
    width: 800,
    height: 23634,
    pixels: 3634,
    prefixSize: 65536,
    prefixHash: '661610405855fb1a8cc47dd0c1bb9e49010c110ce4e2b519808f813edc62b1b6',
  },
};
