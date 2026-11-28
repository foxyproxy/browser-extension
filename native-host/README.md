# VLESS & VMess support (Xray-core native host)

Browser proxy APIs (`chrome.proxy`, Firefox `proxy.onRequest`) only accept HTTP, HTTPS, SOCKS4, SOCKS5, QUIC and PAC, and extensions cannot open raw sockets, so an extension cannot speak VLESS or VMess itself.

FoxyProxy handles them with a small native messaging host that runs [Xray-core](https://github.com/XTLS/Xray-core) locally:

```
browser ──SOCKS5──▶ 127.0.0.1:10808 (Xray-core) ──VLESS/VMess──▶ server
   ▲                         ▲
   └── FoxyProxy ── native messaging (foxyproxy.xray) ──┘ start/stop
```

1. In **Options → Proxies**, add a proxy, choose type **VLESS** or **VMess** (or just paste the link) and paste a `vless://` or `vmess://` share link.
   Hostname and port are the *local* SOCKS5 endpoint (default `127.0.0.1`, first free port from `10808`).
2. On first use the browser asks for the optional permission *“Communicate with cooperating native applications”*.
3. When the proxy is active and FoxyProxy is not disabled, the extension asks the host to start Xray-core with a config generated from the link, then proxies traffic to the local SOCKS5 port. DNS is resolved remotely.
4. Disabling FoxyProxy, deactivating/deleting the proxy, or closing the browser stops Xray-core.

## Supported link options

| | |
|---|---|
| Protocols | VLESS (incl. `flow=xtls-rprx-vision`), VMess (v2rayN JSON link) |
| Transports | `tcp`/`raw` (incl. HTTP header), `ws`, `grpc`, `httpupgrade`, `xhttp`/`splithttp`, `kcp`, `h2`/`http` |
| Security | `none`, `tls` (`sni`, `fp`, `alpn`, `pcs` → `pinnedPeerCertSha256`, `vcn` → `verifyPeerCertByName`), `reality` (`pbk`, `sid`, `spx`, `sni`, `fp`) |

`allowInsecure` in links is ignored: Xray-core 26 removed it in favour of `pcs`/`vcn`.

## Install

Requirements: Python 3.6+ and the `xray` executable from [Xray-core releases](https://github.com/XTLS/Xray-core/releases) (or `brew install xray`).

**macOS / Linux**

```sh
./install.sh                          # finds xray on PATH
./install.sh --xray /path/to/xray
./install.sh --extension-id <id>      # also allow an unpacked/dev or Edge Add-ons build
./install.sh --uninstall
```

**Windows**

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1 -Xray C:\xray\xray.exe
powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
```

The installers register the host `foxyproxy.xray` for Chrome, Chromium, Brave, Edge, Vivaldi and Firefox, for the FoxyProxy Chrome Web Store IDs and `foxyproxy@eric.h.jung`. Restart the browser afterwards.

Keep this folder in place after installing: the browser manifests point to `foxyproxy_xray.py` (`foxyproxy_xray.bat` on Windows) here.

## Protocol

Native messaging JSON, see the docstring in [`foxyproxy_xray.py`](foxyproxy_xray.py). One Xray-core process runs per proxy `id` (`hostname:port`); the host stops all of them when the extension disconnects.
