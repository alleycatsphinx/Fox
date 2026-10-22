#!/usr/bin/env bash
set -euo pipefail
# A separate browser profile is required by Chrome >=136 and protects the user's normal profile.
CDP_PORT="${FOX_CHROME_CDP_PORT:-9222}"
FOX_URL="${FOX_CHROME_URL:-http://127.0.0.1:1337/}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE_DIR="${FOX_CHROME_STATE_DIR:-$ROOT/.local}"
PROFILE="${FOX_CHROME_PROFILE:-$STATE_DIR/profile}"
if [[ "$CDP_PORT" != "9222" ]]; then
  echo 'This version of the sidecar expects Chrome CDP on 9222. Do not change the port without changing the sidecar.' >&2
  exit 1
fi
if command -v nc >/dev/null && nc -G 1 -z 127.0.0.1 9222 >/dev/null 2>&1; then
  echo 'A Chrome debugging endpoint is already listening on port 9222.'
  echo 'Close the existing FOX Chrome window before restarting with Chrome Beta.' >&2
  exit 1
fi
mkdir -p "$PROFILE"
chmod 700 "$(dirname "$PROFILE")" "$PROFILE" 2>/dev/null || true
if [[ "$(uname)" == 'Darwin' ]]; then
  # FOX deliberately uses Chrome Beta, whose customized icon identifies its tabs.
  # The app bundle may be renamed; its internal executable name stays the same.
  CHROME="${FOX_CHROME_BINARY:-}"
  if [[ -z "$CHROME" ]]; then
    # The user's existing Chrome Beta bundle is named Ouroboros for its icon.
    # Allow an override while preserving standard Beta installations as fallbacks.
    for APP in "${FOX_CHROME_APP:-/Applications/Οὐροβόρος.app}" '/Applications/Google Chrome Beta.app' "$HOME/Applications/Google Chrome Beta.app"; do
      CANDIDATE="$APP/Contents/MacOS/Google Chrome Beta"
      if [[ -x "$CANDIDATE" ]]; then
        CHROME="$CANDIDATE"
        break
      fi
    done
  fi
  if [[ -z "$CHROME" ]] && command -v mdfind >/dev/null 2>&1; then
    while IFS= read -r APP; do
      CANDIDATE="$APP/Contents/MacOS/Google Chrome Beta"
      if [[ -x "$CANDIDATE" ]]; then
        CHROME="$CANDIDATE"
        break
      fi
    done < <(mdfind 'kMDItemCFBundleIdentifier == "com.google.Chrome.beta"')
  fi
else
  CHROME="${FOX_CHROME_BINARY:-$(command -v google-chrome || command -v chromium || true)}"
fi
if [[ ! -x "$CHROME" ]]; then
  echo 'Google Chrome Beta not found. Checked the Ouroboros Beta app bundle and standard Beta locations.' >&2
  echo 'Set FOX_CHROME_APP to its .app path or FOX_CHROME_BINARY to its executable path.' >&2
  exit 1
fi
echo "FOX browser executable: $CHROME"
EXTRA=()
if [[ "${FOX_CHROME_HEADLESS:-0}" == '1' ]]; then EXTRA+=(--headless=new); fi
# The debug socket MUST be loopback-only; never use 0.0.0.0 or a public tunnel.
"$CHROME" \
  --user-data-dir="$PROFILE" \
  --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=9222 \
  --no-first-run --no-default-browser-check \
  ${EXTRA[@]+"${EXTRA[@]}"} "$FOX_URL" \
  >"${FOX_CHROME_LOG:-$STATE_DIR/chrome.log}" 2>&1 &
sleep 2
if ! nc -G 1 -z 127.0.0.1 9222 >/dev/null 2>&1; then
  echo "Chrome did not start. Launch the script from your normal Mac Terminal (not the Ouroboros sandbox)." >&2
  exit 1
fi
echo "Launched dedicated FOX Chrome (PID $!). Profile: $PROFILE"
echo "Page: $FOX_URL"
echo 'The browser will continue running after this script exits.'
