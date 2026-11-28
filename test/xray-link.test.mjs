// node --test test/*.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {XrayLink} from '../src/content/xray-link.js';

const uuid = '9e6f1d3a-8f5b-4c0e-9a1b-2c3d4e5f6a7b';
const vmess = obj => 'vmess://' + Buffer.from(JSON.stringify(obj)).toString('base64');

test('VLESS REALITY + Vision over tcp', () => {
  const r = XrayLink.parse(`vless://${uuid}@example.com:443?encryption=none&flow=xtls-rprx-vision&security=reality&sni=www.microsoft.com&fp=chrome&pbk=PUBKEY&sid=ab12&spx=%2F&type=tcp#My%20Server`);
  assert.equal(r.protocol, 'vless');
  assert.equal(r.remark, 'My Server');
  assert.deepEqual(r.outbound.settings.vnext[0], {address: 'example.com', port: 443, users: [{id: uuid, encryption: 'none', flow: 'xtls-rprx-vision'}]});
  assert.deepEqual(r.outbound.streamSettings, {
    network: 'tcp',
    security: 'reality',
    realitySettings: {serverName: 'www.microsoft.com', fingerprint: 'chrome', publicKey: 'PUBKEY', shortId: 'ab12', spiderX: '/'},
  });
});

test('VLESS ws + tls, IPv6 address, sni falls back to host', () => {
  const r = XrayLink.parse(`vless://${uuid}@[2001:db8::1]:8443?security=tls&type=ws&host=cdn.example.com&path=%2Fws%3Fed%3D2048&alpn=h2,http/1.1`);
  assert.equal(r.address, '2001:db8::1');
  assert.deepEqual(r.outbound.streamSettings, {
    network: 'ws',
    wsSettings: {path: '/ws?ed=2048', host: 'cdn.example.com'},
    security: 'tls',
    tlsSettings: {serverName: 'cdn.example.com', alpn: ['h2', 'http/1.1']},
  });
});

test('VLESS grpc, xhttp, httpupgrade', () => {
  const g = XrayLink.parse(`vless://${uuid}@1.2.3.4:443?type=grpc&serviceName=svc&mode=multi&security=tls&sni=a.com`).outbound.streamSettings;
  assert.deepEqual(g.grpcSettings, {serviceName: 'svc', multiMode: true});
  const x = XrayLink.parse(`vless://${uuid}@1.2.3.4:443?type=splithttp&path=%2Fx&host=a.com`).outbound.streamSettings;
  assert.deepEqual(x, {network: 'xhttp', xhttpSettings: {path: '/x', host: 'a.com', mode: 'auto'}, security: 'none'});
  const h = XrayLink.parse(`vless://${uuid}@1.2.3.4:80?type=httpupgrade&path=%2Fu`).outbound.streamSettings;
  assert.deepEqual(h.httpupgradeSettings, {path: '/u', host: ''});
});

test('VMess ws + tls (v2rayN JSON)', () => {
  const r = XrayLink.parse(vmess({v: '2', ps: 'سرور', add: 'v.example.com', port: '443', id: uuid, aid: '0', scy: 'auto', net: 'ws', type: 'none', host: 'v.example.com', path: '/vm', tls: 'tls', sni: 'v.example.com', fp: 'firefox'}));
  assert.equal(r.protocol, 'vmess');
  assert.equal(r.remark, 'سرور');
  assert.deepEqual(r.outbound.settings.vnext[0], {address: 'v.example.com', port: 443, users: [{id: uuid, alterId: 0, security: 'auto'}]});
  assert.deepEqual(r.outbound.streamSettings, {
    network: 'ws',
    wsSettings: {path: '/vm', host: 'v.example.com'},
    security: 'tls',
    tlsSettings: {serverName: 'v.example.com', fingerprint: 'firefox'},
  });
});

test('VMess base64url without padding, tcp http header, grpc serviceName in path', () => {
  const b64url = 'vmess://' + Buffer.from(JSON.stringify({add: '5.6.7.8', port: 80, id: uuid, net: 'tcp', type: 'http', host: 'a.com', path: '/p'})).toString('base64url');
  const r = XrayLink.parse(b64url);
  assert.deepEqual(r.outbound.streamSettings.tcpSettings, {header: {type: 'http', request: {path: ['/p'], headers: {Host: ['a.com']}}}});

  const g = XrayLink.parse(vmess({add: '5.6.7.8', port: 443, id: uuid, net: 'grpc', path: 'mygrpc', tls: 'tls'}));
  assert.equal(g.outbound.streamSettings.grpcSettings.serviceName, 'mygrpc');
});

test('getConfig: local SOCKS5 inbound', () => {
  const c = XrayLink.getConfig(`vless://${uuid}@1.2.3.4:443`, '10808');
  assert.deepEqual(c.inbounds, [{tag: 'socks-in', listen: '127.0.0.1', port: 10808, protocol: 'socks', settings: {auth: 'noauth', udp: true}}]);
  assert.equal(c.outbounds[0].protocol, 'vless');
  assert.equal(c.outbounds[1].protocol, 'freedom');
});

test('invalid links throw', () => {
  assert.throws(() => XrayLink.parse('ss://abc'), /Unsupported/);
  assert.throws(() => XrayLink.parse('vless://@1.2.3.4:443'), /VLESS/);
  assert.throws(() => XrayLink.parse('vmess://not-base64!!'), /VMess/);
  assert.throws(() => XrayLink.parse(`vless://${uuid}@1.2.3.4:443?security=reality`), /REALITY/);
  assert.equal(XrayLink.isXray('socks5'), false);
});

test('TLS pinning (pcs/vcn) replaces allowInsecure removed in Xray-core 26', () => {
  const t = XrayLink.parse(`vless://${uuid}@1.2.3.4:443?security=tls&sni=a.com&allowInsecure=1&pcs=abcd&vcn=b.com`).outbound.streamSettings.tlsSettings;
  assert.deepEqual(t, {serverName: 'a.com', pinnedPeerCertSha256: 'abcd', verifyPeerCertByName: 'b.com'});
  const v = XrayLink.parse(vmess({add: '1.2.3.4', port: 443, id: uuid, tls: 'tls', allowInsecure: true, pcs: 'ef01'})).outbound.streamSettings.tlsSettings;
  assert.deepEqual(v, {serverName: '1.2.3.4', pinnedPeerCertSha256: 'ef01'});
});
