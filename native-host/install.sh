#!/bin/sh
# Install the FoxyProxy Xray native messaging host (macOS & Linux, per user).
#
#   ./install.sh                         # default FoxyProxy extension IDs
#   ./install.sh --xray /path/to/xray    # explicit Xray-core path
#   ./install.sh --extension-id <id>     # extra Chromium extension ID (unpacked/dev build, Edge store)
#   ./install.sh --uninstall
set -eu

NAME=foxyproxy.xray
DIR=$(cd "$(dirname "$0")" && pwd)
HOST="$DIR/foxyproxy_xray.py"

# Chrome Web Store: FoxyProxy Standard & Basic
CHROME_IDS="gcknhkkoolaabfmlnjonogaaifnjlfnp dookpfaalaaappcdneeahomimbllocnb"
FIREFOX_ID="foxyproxy@eric.h.jung"
XRAY=""
UNINSTALL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --xray) XRAY="$2"; shift 2 ;;
    --extension-id) CHROME_IDS="$CHROME_IDS $2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

if [ "$(uname)" = Darwin ]; then
  BASE="$HOME/Library/Application Support"
  # newline separated, names contain spaces
  CHROMIUM_DIRS="$BASE/Google/Chrome
$BASE/Google/Chrome Beta
$BASE/Google/Chrome Canary
$BASE/Chromium
$BASE/BraveSoftware/Brave-Browser
$BASE/Microsoft Edge
$BASE/Vivaldi"
  FIREFOX_DIR="$BASE/Mozilla/NativeMessagingHosts"
else
  BASE="${XDG_CONFIG_HOME:-$HOME/.config}"
  CHROMIUM_DIRS="$BASE/google-chrome
$BASE/google-chrome-beta
$BASE/chromium
$BASE/BraveSoftware/Brave-Browser
$BASE/microsoft-edge
$BASE/vivaldi"
  FIREFOX_DIR="$HOME/.mozilla/native-messaging-hosts"
fi

origins=""
for id in $CHROME_IDS; do
  origins="$origins${origins:+, }\"chrome-extension://$id/\""
done

write() { # manifest-dir json
  mkdir -p "$1"
  printf '%s\n' "$2" > "$1/$NAME.json"
  echo "installed: $1/$NAME.json"
}

remove() { # manifest-dir
  f="$1/$NAME.json"
  [ -f "$f" ] && rm -f "$f" && echo "removed: $f"
  return 0
}

CHROME_JSON="{
  \"name\": \"$NAME\",
  \"description\": \"FoxyProxy VLESS/VMess via Xray-core\",
  \"path\": \"$HOST\",
  \"type\": \"stdio\",
  \"allowed_origins\": [$origins]
}"

FIREFOX_JSON="{
  \"name\": \"$NAME\",
  \"description\": \"FoxyProxy VLESS/VMess via Xray-core\",
  \"path\": \"$HOST\",
  \"type\": \"stdio\",
  \"allowed_extensions\": [\"$FIREFOX_ID\"]
}"

printf '%s\n' "$CHROMIUM_DIRS" | while IFS= read -r d; do
  [ -n "$d" ] || continue
  if [ "$UNINSTALL" = 1 ]; then remove "$d/NativeMessagingHosts"
  elif [ -d "$d" ]; then write "$d/NativeMessagingHosts" "$CHROME_JSON"
  fi
done

if [ "$UNINSTALL" = 1 ]; then
  remove "$FIREFOX_DIR"
  rm -f "$DIR/foxyproxy_xray.json"
  exit 0
fi

[ -d "$(dirname "$FIREFOX_DIR")" ] && write "$FIREFOX_DIR" "$FIREFOX_JSON"

# browsers start the host with a minimal PATH, remember where Xray-core is
[ -n "$XRAY" ] || XRAY=$(command -v xray || true)
if [ -n "$XRAY" ]; then
  printf '{"xray": "%s"}\n' "$XRAY" > "$DIR/foxyproxy_xray.json"
  echo "xray: $XRAY"
else
  echo "warning: xray not found; install Xray-core (https://github.com/XTLS/Xray-core) and re-run with --xray /path/to/xray" >&2
fi

command -v python3 >/dev/null || echo "warning: python3 not found, it is required by $HOST" >&2
chmod +x "$HOST"
echo "done, restart the browser"
