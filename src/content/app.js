// ---------- polyfill (side effect) -----------------------
// Promise based 'browser' namespace is used to avoid conflict
// Firefox 'chrome' API: MV2 callback | MV3 promise
// Firefox/Edge: browser namespace | Chrome/Opera: chrome namespace
// https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace
// Chrome supports browser namespace from Chrome 144
globalThis.browser ??= chrome;

// ---------- default preferences --------------------------
export const pref = {
  mode: 'disable',
  sync: false,
  autoBackup: false,
  passthrough: '',
  theme: '',
  container: {},
  commands: {},
  data: [],
};
// ---------- /default preferences -------------------------

// ---------- app ------------------------------------------
export class App {

  // https://github.com/foxyproxy/firefox-extension/issues/220
  // navigator.userAgent identification fails in custom userAgent and browser forks
  // Chrome does not support runtime.getBrowserInfo()
  // getURL: moz-extension: | chrome-extension: | safari-web-extension:
  static firefox = browser.runtime.getURL('').startsWith('moz-extension:');
  static android = navigator.userAgent.includes('Android');
  static basic =
    browser.runtime.getManifest().name ===
    browser.i18n.getMessage('extensionNameBasic');

  // ---------- user preferences ---------------------------
  // not syncing mode & sync (to have a choice), data (will be broken into parts)
  static syncProperties =
    Object.keys(pref).filter(i => !['mode', 'sync', 'data'].includes(i));

  static defaultPref = JSON.stringify(pref);

  static getDefaultPref() {
    return JSON.parse(this.defaultPref);
  }

  static getPref() {
    // update pref with the saved version
    return browser.storage.local.get().then(r => Object.assign(pref, r));
  }

  // ---------- helper functions ---------------------------
  // https://bugs.chromium.org/p/chromium/issues/detail?id=478654
  // Add support for SVG images in Web Notifications API -> CH107
  // https://bugs.chromium.org/p/chromium/issues/detail?id=1353252
  // svg broken from bg service worker
  static notify(
    message,
    title = browser.i18n.getMessage('extensionName'),
    id = ''
  ) {
    browser.notifications.create(id, {
      type: 'basic',
      iconUrl: '/image/icon48.png',
      title,
      message,
    });
  }

  static equal(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  static allowedTabProxy(url) {
    return /^https?:\/\/.+|^about:(blank|newtab|privatebrowsing|home)$/.test(
      url
    );
  }

  static getRandomColor() {
    return '#' +
      Math.floor(Math.random() * 16777215).toString(16).padStart(6, "0");
  }

  // check for Proxy by Pattern mode
  static hasActivePattern(p) {
    return p.data.some(i =>
      i.active && (i.include[0] || i.exclude[0] || i.tabProxy?.[0]));
  }
}