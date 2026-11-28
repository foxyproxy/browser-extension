// ---------- VLESS/VMess share links -> Xray-core config --
// Browsers' proxy APIs only accept HTTP, HTTPS, SOCKS4, SOCKS5, QUIC & PAC.
// VLESS/VMess are handled by a local Xray-core process (started via the
// optional native messaging host) which exposes a SOCKS5 inbound on
// 127.0.0.1:<port>; the browser is then proxied through that SOCKS5 port.
// This module has no browser API dependency, so it can be unit-tested.

// https://github.com/XTLS/Xray-core/discussions/716  VLESS share link standard
// https://github.com/2dust/v2rayN/wiki/Description-of-VMess-share-link

export class XrayLink {

  static types = ['vless', 'vmess'];

  static isXray(type) {
    return this.types.includes(type);
  }

  // returns {protocol, remark, address, port, outbound} or throws
  static parse(uri) {
    uri = uri?.trim();
    const protocol = uri?.match(/^(vless|vmess):\/\//i)?.[1].toLowerCase();
    switch (protocol) {
      case 'vless':
        return this.parseVless(uri);

      case 'vmess':
        return this.parseVmess(uri);

      default:
        throw new Error('Unsupported link, expected vless:// or vmess://');
    }
  }

  static parseVless(uri) {
    const url = new URL(uri);
    const id = decodeURIComponent(url.username);
    const address = url.hostname.replace(/^\[|\]$/g, '');
    const port = parseInt(url.port);
    if (!id || !address || !port) {
      throw new Error('Invalid VLESS link: id, address & port are required');
    }

    const p = Object.fromEntries(url.searchParams);
    const user = {id, encryption: p.encryption || 'none'};
    p.flow && (user.flow = p.flow);

    return {
      protocol: 'vless',
      remark: decodeURIComponent(url.hash.substring(1)),
      address,
      port,
      outbound: {
        tag: 'proxy',
        protocol: 'vless',
        settings: {vnext: [{address, port, users: [user]}]},
        streamSettings: this.getStream({
          address,
          net: p.type,
          security: p.security,
          headerType: p.headerType,
          host: p.host,
          path: p.path,
          serviceName: p.serviceName,
          authority: p.authority,
          mode: p.mode,
          seed: p.seed,
          sni: p.sni,
          fp: p.fp,
          alpn: p.alpn,
          pbk: p.pbk,
          sid: p.sid,
          spx: p.spx,
          pcs: p.pcs,
          vcn: p.vcn,
        }),
      },
    };
  }

  static parseVmess(uri) {
    let j;
    try {
      // base64 or base64url, padding is optional
      let b64 = uri.substring(8).trim().replace(/-/g, '+').replace(/_/g, '/');
      b64 += '='.repeat((4 - b64.length % 4) % 4);
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      j = JSON.parse(new TextDecoder().decode(bytes));
    }
    catch {
      throw new Error('Invalid VMess link: content is not base64 encoded JSON');
    }

    const address = `${j.add || ''}`.trim();
    const port = parseInt(j.port);
    if (!j.id || !address || !port) {
      throw new Error('Invalid VMess link: id, address & port are required');
    }

    const net = j.net || 'tcp';
    return {
      protocol: 'vmess',
      remark: j.ps || '',
      address,
      port,
      outbound: {
        tag: 'proxy',
        protocol: 'vmess',
        settings: {
          vnext: [{
            address,
            port,
            users: [{id: j.id, alterId: parseInt(j.aid) || 0, security: j.scy || 'auto'}],
          }],
        },
        streamSettings: this.getStream({
          address,
          net,
          security: j.tls,
          headerType: j.type,
          host: j.host,
          // VMess links carry gRPC serviceName & mKCP seed in path
          path: j.path,
          serviceName: net === 'grpc' ? j.path : undefined,
          mode: net === 'grpc' && j.type === 'multi' ? 'multi' : j.mode,
          seed: net === 'kcp' ? j.path : undefined,
          sni: j.sni,
          fp: j.fp,
          alpn: j.alpn,
          pcs: j.pcs,
          vcn: j.vcn,
        }),
      },
    };
  }

  static getStream(o) {
    const network = ({raw: 'tcp', splithttp: 'xhttp', h2: 'http'})[o.net] || o.net || 'tcp';
    const stream = {network};
    const host = o.host || '';
    const path = o.path || '/';

    switch (network) {
      case 'tcp':
        o.headerType === 'http' && (stream.tcpSettings = {
          header: {
            type: 'http',
            request: {path: path.split(','), headers: host ? {Host: host.split(',')} : {}},
          },
        });
        break;

      case 'ws':
        stream.wsSettings = {path, host};
        break;

      case 'httpupgrade':
        stream.httpupgradeSettings = {path, host};
        break;

      case 'xhttp':
        stream.xhttpSettings = {path, host, mode: o.mode || 'auto'};
        break;

      case 'grpc':
        stream.grpcSettings = {
          serviceName: o.serviceName || '',
          multiMode: o.mode === 'multi',
          ...(o.authority && {authority: o.authority}),
        };
        break;

      case 'kcp':
        stream.kcpSettings = {
          header: {type: o.headerType || 'none'},
          ...(o.seed && {seed: o.seed}),
        };
        break;

      case 'http':
        stream.httpSettings = {path, ...(host && {host: host.split(',')})};
        break;
    }

    const alpn = o.alpn ? `${o.alpn}`.split(',').filter(Boolean) : undefined;
    switch (o.security) {
      case 'tls':
        stream.security = 'tls';
        stream.tlsSettings = {
          serverName: o.sni || host.split(',')[0] || o.address,
          ...(o.fp && {fingerprint: o.fp}),
          ...(alpn && {alpn}),
          // Xray-core 26 removed allowInsecure, use certificate pinning or name verification
          ...(o.pcs && {pinnedPeerCertSha256: o.pcs}),
          ...(o.vcn && {verifyPeerCertByName: o.vcn}),
        };
        break;

      case 'reality':
        if (!o.pbk) {
          throw new Error('Invalid link: REALITY requires a public key (pbk)');
        }
        stream.security = 'reality';
        stream.realitySettings = {
          serverName: o.sni || '',
          fingerprint: o.fp || 'chrome',
          publicKey: o.pbk,
          shortId: o.sid || '',
          spiderX: o.spx || '',
        };
        break;

      default:
        stream.security = 'none';
    }

    return stream;
  }

  // complete Xray-core config: local SOCKS5 inbound -> VLESS/VMess outbound
  static getConfig(uri, localPort, listen = '127.0.0.1') {
    const {outbound} = this.parse(uri);
    return {
      log: {loglevel: 'warning'},
      inbounds: [{
        tag: 'socks-in',
        listen,
        port: parseInt(localPort),
        protocol: 'socks',
        settings: {auth: 'noauth', udp: true},
      }],
      outbounds: [
        outbound,
        {tag: 'direct', protocol: 'freedom'},
      ],
    };
  }
}
