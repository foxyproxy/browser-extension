import {App} from './app.js';
import {FS} from './fs.js';
import {Pattern} from './pattern.js';
import {Flag} from './flag.js';
import {Color} from './color.js';
import {PAC} from './pac.js';
import {Toggle} from './toggle.js';
import {Tester} from './tester.js';
import {Log} from './log.js';
import {CustomValidity} from './custom-validity.js';
import {Nav} from './nav.js';
import {XrayLink} from './xray-link.js';

export class Proxies {

  static {
    this.proxyDiv = document.querySelector('div.proxy-div');
    [this.proxyTemplate, this.patternTemplate] = document.querySelector('.proxy-section template').content.children;

    // firefox only, disabling Tab Proxy option in the template for chrome
    App.firefox || (this.patternTemplate.children[1].lastElementChild.disabled = true);

    // --- buttons
    document.querySelector('.proxy-head button[data-i18n="add"]').addEventListener('click', e => {
      const [pxy, title] = this.addProxy();
      e.ctrlKey ? this.proxyDiv.prepend(pxy) : this.proxyDiv.append(pxy);
      pxy.open = true;
      pxy.draggable = false;
      title.focus();
    });

    // used to find proxy
    this.proxyCache = {};
    // used to get the details for the log
    Log.proxyCache = this.proxyCache;

    // import pattern from log.js
    window.addEventListener('importPatternCustom', e => this.importPatternCustom(e));
  }

  // pref references the same object in the memory and its value gets updated
  static process(pref) {
    Log.mode = pref.mode;
    // reset
    this.proxyDiv.replaceChildren();

    const docFrag = document.createDocumentFragment();
    pref.data.forEach(i => docFrag.append(this.addProxy(i)));
    this.proxyDiv.append(docFrag);
  }

  static addProxy(item) {
    // --- details: make a blank proxy with all event listeners
    const pxy = this.proxyTemplate.cloneNode(true);
    const summary = pxy.children[0];
    const proxyBox = pxy.children[1].children[0];
    const patternBox = pxy.children[1].children[2];

    // disable draggable when details is open
    summary.addEventListener('click', () => pxy.draggable = pxy.open);

    // --- summary
    const [flag, sumTitle, active, dup, del, up, down] = summary.children;
    dup.addEventListener('click', () => this.duplicateProxy(pxy));
    del.addEventListener('click', () => pxy.remove());
    up.addEventListener('click', () => pxy.previousElementSibling?.before(pxy));
    down.addEventListener('click', () => pxy.nextElementSibling?.after(pxy));

    // proxy data
    const [title, hostname, type, port, cc, username, city, passwordSpan,
      colorSpan, pacSpan, proxyDNS, uri] = [...proxyBox.children].filter((e, i) => i % 2);
    title.addEventListener('change', e => sumTitle.textContent = e.target.value);

    const [pac, storeLocallyLabel, view] = pacSpan.children;

    type.addEventListener('change', e => {
      // use for show/hide elements
      pxy.dataset.type = e.target.value;

      // VLESS/VMess: local Xray-core SOCKS5 endpoint
      if (XrayLink.isXray(e.target.value)) {
        this.requestNativeMessaging();
        this.isLoopback(hostname.value.trim()) || (hostname.value = '127.0.0.1');
        port.value ||= this.getFreePort();
      }

      const elem = e.target.selectedOptions[0];
      const data = elem.dataset;
      // --- server auto-fill helpers
      switch (true) {
        case ['flag', 'hostname', 'port'].some(i => data[i]):
          sumTitle.textContent = elem.textContent;
          title.value ||= elem.textContent;                                         // check feature requests
          data.flag && (flag.textContent = data.flag);
          data.hostname && (hostname.value = data.hostname);
          data.port && (port.value = data.port);
          break;

        default:
          flag.textContent = Flag.get(cc.value);
        }
    });

    cc.addEventListener('change', () => flag.textContent = Flag.get(cc.value));
    Toggle.password(passwordSpan.children[1]);

    // random color
    const color = item?.color || Color.getRandom();
    summary.style.borderLeftColor = color;
    const [colorInput, colorButton] = colorSpan.children;
    colorInput.value = color;
    colorInput.addEventListener('change', e => summary.style.borderLeftColor = e.target.value);

    colorButton.addEventListener('click', e => {
      e.target.previousElementSibling.value = Color.getRandom();
      summary.style.borderLeftColor = e.target.previousElementSibling.value;
    });

    pac.addEventListener('change', e => {
      const {hostname: h, port: p} = URL.parse(e.target.value) || {};
      h && (hostname.value ||= h);
      p && (port.value ||= p);
      type.value = 'pac';
      title.value ||= 'PAC';
      sumTitle.textContent ||= 'PAC';
    });

    // --- VLESS/VMess share link
    uri.addEventListener('change', e => {
      CustomValidity.clear(uri);
      if (!e.target.value.trim()) { return; }

      let link;
      try {
        link = XrayLink.parse(e.target.value);
      }
      catch (error) {
        CustomValidity.set(uri, error.message);
        return;
      }

      this.requestNativeMessaging();
      type.value = link.protocol;
      pxy.dataset.type = link.protocol;
      this.isLoopback(hostname.value.trim()) || (hostname.value = '127.0.0.1');
      port.value ||= this.getFreePort();
      title.value ||= link.remark || `${link.address}:${link.port}`;
      sumTitle.textContent = title.value;
    });

    // ---patterns
    pxy.querySelector('button[data-i18n="add|title"]').addEventListener('click', e => {
      const elem = this.addPattern();
      e.ctrlKey ? patternBox.prepend(elem) : patternBox.append(elem);
      elem.children[4].focus();
    });
    pxy.querySelector('input[type="file"]').addEventListener('change', e => this.importPattern(e, patternBox));
    pxy.querySelector('button[data-i18n^="export"]').addEventListener('click', () =>
      this.exportPattern(patternBox, title.value.trim() || hostname.value.trim()));

    // --- from add button
    if (!item) {
      return [pxy, title];
    }

    // show/hide elements
    pxy.dataset.type = item.type;

    const id = item.type === 'pac' ? item.pac : `${item.hostname}:${item.port}`;
    // cache to find later
    this.proxyCache[id] = item;

    // --- populate with data
    const pxyTitle = item.title || id;

    // --- summary
    flag.textContent = Flag.show(item);
    sumTitle.textContent = pxyTitle;
    active.checked = item.active;

    // proxy details
    title.value = item.title;
    hostname.value = item.hostname;
    type.value = item.type;
    port.value = item.port;
    cc.value = item.cc;
    // used in "Get Location"
    cc.dataset.hostname = item.hostname;
    username.value = item.username;
    city.value = item.city;
    // used in "Get Location"
    city.dataset.hostname = item.hostname;
    passwordSpan.children[0].value = item.password;

    pac.value = item.pac;
    storeLocallyLabel.children[0].checked = !!item.pacString;
    view.addEventListener('click', () => PAC.view(pac.value.trim()));

    proxyDNS.checked = item.proxyDNS;
    uri.value = item.uri || '';

    // --- patterns
    patternBox.dataset.host = `${item.hostname}:${item.port}`;
    item.tabProxy ||= [];
    item.include.forEach(i => patternBox.append(this.addPattern(i, 'include')));
    item.exclude.forEach(i => patternBox.append(this.addPattern(i, 'exclude')));
    item.tabProxy.forEach(i => patternBox.append(this.addPattern(i, 'tabProxy')));
    return pxy;
  }

  static addPattern(item, inc) {
    // --- make a blank pattern with all event listeners
    const div = this.patternTemplate.cloneNode(true);
    const [quickAdd, include, type, title, pattern, active, test, del] = div.children;

    quickAdd.addEventListener('change', e => {
      const opt = e.target.selectedOptions[0];
      type.value = opt.dataset.type;
      title.value = opt.textContent;
      pattern.value = opt.value;
      // reset select option
      e.target.selectedIndex = 0;
    });

    test.addEventListener('click', () => {
      Tester.select.value = type.value;
      Tester.pattern.value = pattern.value;
      Tester.target = pattern;
      // reset pre DOM
      Tester.pre.textContent = Tester.pre.textContent.trim();
       // navigate to Tester tab
      Nav.get('tester');
    });

    del.addEventListener('click', () => div.remove());

    if (item) {
      include.value = inc;
      type.value = item.type;
      title.value = item.title;
      pattern.value = item.pattern;
      active.checked = item.active;
    }

    return div;
  }

  static async duplicateProxy(item) {
    // generating a new proxy as cloneNode() removes event listeners
    const pxy = await this.getProxyDetails(item);
    if (!pxy) { return; }

    item.after(this.addProxy(pxy));
    // close orig proxy
    item.open = false;
    // open duplicated proxy
    item.nextElementSibling.open = true;
  }

  // import pattern from log.js
  static importPatternCustom(e) {
    const {host, data} = e.detail;
    if (!host || !data) { return; }

    const patternBox = document.querySelector(`.pattern-box[data-host="${host}"]`);
    if (!patternBox) { return; }

    data.forEach(i => patternBox.append(this.addPattern(i, i.include)));
    patternBox.closest('details').open = true;
    patternBox.lastElementChild.children[4].focus();
  }

  static async importPattern(e, patternBox) {
    const data = await FS.import(e);
    Array.isArray(data) && data.forEach(i => patternBox.append(this.addPattern(i, i.include)));
  }

  static exportPattern(patternBox, title = '') {
    const arr = [...patternBox.children].map(i => {
      const elem = i.children;
      return {
        include: elem[1].value,
        type: elem[2].value,
        title: elem[3].value.trim(),
        pattern: elem[4].value.trim(),
        active: elem[5].checked,
      };
    });

    // no patterns to export
    if (!arr[0]) { return; }

    title &&= '_' + title;
    const data = JSON.stringify(arr, null, 2);
    const filename = `${browser.i18n.getMessage('pattern')}${title}_${new Date().toISOString().substring(0, 10)}.json`;
    FS.writeFile({data, filename, saveAs: true, type: 'application/json'});
  }

  // rebuild proxy data from DOM
  static async getProxyDetails(elem) {
    // proxy template
    const obj = {
      active: true,
      title: '',
      type: 'http',
      hostname: '',
      port: '',
      username: '',
      password: '',
      cc: '',
      city: '',
      color: '',
      pac: '',
      pacString: '',
      proxyDNS: true,
      uri: '',
      include: [],
      exclude: [],
      tabProxy: [],
    };

    // --- populate values
    elem.querySelectorAll('[data-id]').forEach(i => {
      Object.hasOwn(obj, i.dataset.id) && (obj[i.dataset.id] = i.type === 'checkbox' ? i.checked : i.value.trim());
    });

    // --- check type: http | https | socks4 | socks5 | quic | vless | vmess | pac | direct
    switch (true) {
      // DIRECT
      case obj.type === 'direct':
        // allow other values
        obj.hostname ||= 'DIRECT';
        break;

      // PAC
      case obj.type === 'pac':
        if (!obj.pac) {
          this.setRequired(elem, 'pac');
          return;
        }

        const {hostname, port} = URL.parse(obj.pac) || {};
        hostname && (obj.hostname ||= hostname);
        port && (obj.port ||= port);
        break;

      // VLESS/VMess: local Xray-core SOCKS5 inbound on hostname:port
      case XrayLink.isXray(obj.type):
        const uri = elem.querySelector('[data-id="uri"]');
        CustomValidity.clear(uri);
        if (!obj.uri) {
          this.setRequired(elem, 'uri');
          return;
        }

        try {
          obj.type = XrayLink.parse(obj.uri).protocol;
        }
        catch (error) {
          elem.open = true;
          CustomValidity.set(uri, error.message);
          return;
        }

        obj.hostname ||= '127.0.0.1';
        // Xray-core SOCKS5 inbound must listen on loopback
        if (!this.isLoopback(obj.hostname)) {
          const hostname = elem.querySelector('[data-id="hostname"]');
          elem.open = true;
          CustomValidity.set(hostname, '127.0.0.1');
          hostname.addEventListener('input', () => CustomValidity.clear(hostname), {once: true});
          return;
        }

        if (!obj.port) {
          this.setRequired(elem, 'port');
          return;
        }
        break;

      // http | https | socks4 | socks5 | quic
      case !obj.hostname:
        this.setRequired(elem, 'hostname');
        return;

      case !obj.port:
        this.setRequired(elem, 'port');
        return;
    }

    // --- title check
    if (!obj.title) {
      const id = obj.type === 'pac' ? obj.pac : `${obj.hostname}:${obj.port}`;
      elem.children[0].children[1].textContent = id;
    }

    // --- check store locally for active PAC
    if (obj.active && obj.pac) {
      const storeLocally = elem.querySelector('.pac input[type="checkbox"]');
      if (storeLocally.checked) {
        const str = await PAC.get(obj.pac);
        /function\s+FindProxyForURL\s*\(/.test(str) && (obj.pacString = str.trim());
      }
    }

    // --- check & build patterns
    for (const item of elem.querySelectorAll('.pattern-box .pattern-row')) {
      const [, inc, type, title, pattern, active] = item.children;
      // clear setCustomValidity
      CustomValidity.clear(pattern);
      const pat = {
        type: type.value,
        title: title.value.trim(),
        pattern: pattern.value.trim(),
        active: active.checked,
      };

      // --- test pattern
      // blank pattern
      if (!pat.pattern) { continue; }

      const r = Pattern.validate(pat.pattern, pat.type, true);
      if (r !== true) {
        // show Proxy tab
        Nav.get('proxies');
        const details = pattern.closest('details');
        // open proxy
        details.open = true;
        r && CustomValidity.set(pattern, r);
        return;
      }

      obj[inc.value].push(pat);
    }

    return obj;
  }

  // nativeMessaging is optional, request needs a user action
  static requestNativeMessaging() {
    browser.permissions.request({permissions: ['nativeMessaging']}).catch(() => {});
  }

  static isLoopback(host) {
    return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);
  }

  // first unused local port for a new VLESS/VMess entry
  static getFreePort() {
    const used = [...this.proxyDiv.querySelectorAll('[data-id="port"]')].map(i => i.value.trim());
    let port = 10808;
    while (used.includes(`${port}`)) { port++; }
    return `${port}`;
  }

  static setRequired(parent, id) {
    parent.open = true;
    const elem = parent.querySelector(`[data-id="${id}"]`);
    elem.required = true;
    parent.scrollIntoView({block: 'center'});
  }
}