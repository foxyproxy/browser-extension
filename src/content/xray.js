// ---------- VLESS/VMess via local Xray-core --------------
// The native messaging host (see /native-host) runs one Xray-core process per
// active VLESS/VMess proxy, each listening as SOCKS5 on hostname:port of that
// proxy entry. Closing the native port stops the host and all its processes.

import {App} from './app.js';
import {XrayLink} from './xray-link.js';

export class Xray {

  static host = 'foxyproxy.xray';
  static port = null;
  // id -> config JSON string currently requested from the host
  static running = {};
  static notified = false;

  // from proxy.js
  static async sync(pref) {
    const want = {};
    // single proxy, container/incognito proxies, or proxies with patterns
    const container = Object.values(pref.container || {});
    const used = id => pref.mode === 'pattern' || pref.mode === id || container.includes(id);
    if (!['disable', 'direct'].includes(pref.mode)) {
      pref.data.filter(i => i.active && XrayLink.isXray(i.type) && i.uri).forEach(i => {
        const id = `${i.hostname}:${i.port}`;
        if (!used(id)) { return; }

        try {
          // Xray-core listen requires an IP address
          const listen = i.hostname === 'localhost' ? '127.0.0.1' : i.hostname.replace(/^\[|\]$/g, '');
          want[id] = JSON.stringify(XrayLink.getConfig(i.uri, i.port, listen));
        }
        catch (e) {
          App.notify(`${i.title || id}: ${e.message}`);
        }
      });
    }

    // nothing to run and nothing running
    if (!Object.keys(want)[0] && !this.port) { return; }

    // nativeMessaging is an optional permission
    const allowed = await browser.permissions.contains({permissions: ['nativeMessaging']}).catch(() => false);
    if (!allowed) {
      this.notifyOnce(browser.i18n.getMessage('xrayPermission'));
      return;
    }

    // stop all, host exits and terminates its Xray-core processes
    if (!Object.keys(want)[0]) {
      this.disconnect();
      return;
    }

    if (!this.connect()) { return; }

    Object.keys(this.running).forEach(id => !want[id] && this.post({action: 'stop', id}));
    Object.entries(want).forEach(([id, config]) =>
      this.running[id] !== config && this.post({action: 'start', id, config: JSON.parse(config)}));
    this.running = want;
  }

  static connect() {
    if (this.port) { return this.port; }

    try {
      // an open native port also keeps the MV3 service worker alive
      this.port = browser.runtime.connectNative(this.host);
    }
    catch (e) {
      this.notifyOnce(`${browser.i18n.getMessage('xrayHostError')}\n${e.message}`);
      return;
    }

    this.port.onMessage.addListener(m => this.onMessage(m));
    this.port.onDisconnect.addListener(p => {
      const error = p?.error?.message || browser.runtime.lastError?.message;
      error && this.notifyOnce(`${browser.i18n.getMessage('xrayHostError')}\n${error}`);
      this.port = null;
      this.running = {};
    });
    return this.port;
  }

  static disconnect() {
    this.port?.disconnect();
    this.port = null;
    this.running = {};
  }

  static post(message) {
    try {
      this.port?.postMessage(message);
    }
    catch {
      this.port = null;
      this.running = {};
    }
  }

  static onMessage(message) {
    switch (message?.action) {
      case 'error':
      case 'exited':
        // allow a later sync to retry
        message.id && delete this.running[message.id];
        App.notify(`Xray ${message.id || ''}\n${message.error || ''}`.trim());
        break;
    }
  }

  static notifyOnce(text) {
    if (this.notified) { return; }

    this.notified = true;
    App.notify(text);
  }
}
