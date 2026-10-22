#!/bin/bash
set -euo pipefail

# FOX's Terminal entry point owns the web server (if it starts one) and
# supervises the isolated Chrome Beta + authenticated FOX Chrome sidecar.
FOX_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FOX_URL="http://127.0.0.1:1337/"
FOX_PORT=1337
KIT="$FOX_ROOT/tools/fox-chrome-kit"
STATE="${FOX_CHROME_STATE_DIR:-$KIT/.local}"
export FOX_CHROME_STATE_DIR="$STATE"
export FOX_CHROME_TOKEN_FILE="${FOX_CHROME_TOKEN_FILE:-$STATE/token}"
PROFILE="${FOX_CHROME_PROFILE:-$STATE/profile}"
API_PORT="${FOX_CHROME_API_PORT:-9231}"
CDP_PORT=9222
WEB_PID=""
SIDECAR_PID=""
SIDECAR_START=0
LAST_ERROR=""

if [[ ! -f "$FOX_ROOT/web/server.mjs" || ! -x "$KIT/launch-chrome.sh" || ! -f "$KIT/server.mjs" ]]; then
  echo "FOX server or Chrome kit is missing from $FOX_ROOT" >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! node --version >/dev/null 2>&1; then
  echo 'A working Node.js is required for FOX and its Chrome kit.' >&2
  echo 'The current Node installation could be missing a Homebrew library. Try: node --version' >&2
  exit 1
fi
if ! command -v lsof >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
  echo 'lsof and curl are required for FOX recovery checks.' >&2
  exit 1
fi

mkdir -p "$STATE"
chmod 700 "$STATE" 2>/dev/null || true
LOCK="$STATE/fox-command.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  OLD_PID="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [[ "$OLD_PID" =~ ^[0-9]+$ ]] && kill -0 "$OLD_PID" 2>/dev/null; then
    echo "FOX is already supervised by Fox.command (PID $OLD_PID)."
    exit 0
  fi
  # Recover only an abandoned lock, never one owned by a living supervisor.
  rm -f "$LOCK/pid"
  rmdir "$LOCK" 2>/dev/null || true
  if ! mkdir "$LOCK" 2>/dev/null; then
    echo 'FOX supervisor lock is busy; not starting a second supervisor.' >&2
    exit 1
  fi
fi
printf '%s\n' "$$" > "$LOCK/pid"

cleanup() {
  trap - EXIT INT TERM
  echo
  echo 'Stopping FOX supervisor and processes it started...'
  if [[ -n "$SIDECAR_PID" ]]; then kill "$SIDECAR_PID" 2>/dev/null || true; fi
  if [[ -n "$WEB_PID" ]]; then kill "$WEB_PID" 2>/dev/null || true; fi
  rm -f "$LOCK/pid"
  rmdir "$LOCK" 2>/dev/null || true
  echo 'Dedicated Chrome Beta window is left open; close it when finished.'
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP

port_open() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
report_once() {
  if [[ "$LAST_ERROR" != "$1" ]]; then
    echo "$1" >&2
    LAST_ERROR="$1"
  fi
}
report_recovered() {
  if [[ -n "$LAST_ERROR" ]]; then echo 'FOX Chrome services recovered.'; LAST_ERROR=""; fi
}

ensure_web() {
  if port_open "$FOX_PORT"; then return 0; fi
  if [[ -n "$WEB_PID" ]] && kill -0 "$WEB_PID" 2>/dev/null; then return 1; fi
  echo 'Starting FOX web server...'
  (cd "$FOX_ROOT" && exec node web/server.mjs) >> "$STATE/web-server.log" 2>&1 &
  WEB_PID=$!
  return 1
}

# Only communicate with a CDP endpoint belonging to the dedicated FOX profile.
# Never create tabs in a Chrome installation/profile that another tool owns.
our_cdp() {
  local pid argv
  while IFS= read -r pid; do
    [[ "$pid" =~ ^[0-9]+$ ]] || continue
    argv="$(ps -p "$pid" -o command= 2>/dev/null || true)"
    if [[ "$argv" == *"--user-data-dir=$PROFILE"* && "$argv" == *"Google Chrome Beta"* ]]; then return 0; fi
  done < <(lsof -nP -t -iTCP:"$CDP_PORT" -sTCP:LISTEN 2>/dev/null || true)
  return 1
}

ensure_browser() {
  if ! port_open "$CDP_PORT"; then
    echo 'Opening isolated FOX window in Chrome Beta...'
    if ! FOX_CHROME_PROFILE="$PROFILE" FOX_CHROME_URL="$FOX_URL" "$KIT/launch-chrome.sh"; then
      report_once 'Chrome Beta could not launch; will retry without touching your regular Chrome.'
      return 1
    fi
    return 0
  fi
  if ! our_cdp; then
    report_once 'Port 9222 belongs to a different/unverifiable Chrome process; will not control it.'
    return 1
  fi
  local tabs
  tabs="$(curl --noproxy '*' --silent --show-error --fail --max-time 3 "http://127.0.0.1:$CDP_PORT/json/list" 2>/dev/null || true)"
  if [[ "$tabs" != *"$FOX_URL"* ]]; then
    echo 'FOX browser tab was closed; reopening it in Chrome Beta...'
    if ! curl --noproxy '*' --silent --show-error --fail --max-time 3 -X PUT \
      "http://127.0.0.1:$CDP_PORT/json/new?$FOX_URL" >/dev/null 2>&1; then
      report_once 'Could not reopen FOX tab; will retry.'
      return 1
    fi
  fi
  return 0
}

ensure_sidecar() {
  if port_open "$API_PORT"; then
    if curl --noproxy '*' --silent --fail --max-time 3 \
      "http://127.0.0.1:$API_PORT/health" | grep -q '"service":"Fox Chrome bridge"'; then
      return 0
    fi
    if [[ -n "$SIDECAR_PID" ]] && kill -0 "$SIDECAR_PID" 2>/dev/null; then
      echo 'Owned FOX Chrome sidecar stopped responding; recycling it...' >&2
      kill "$SIDECAR_PID" 2>/dev/null || true
      SIDECAR_PID=""
    else
      report_once "Port $API_PORT is occupied by an unknown service; will not replace it."
    fi
    return 1
  fi
  if [[ -n "$SIDECAR_PID" ]] && kill -0 "$SIDECAR_PID" 2>/dev/null; then
    # Allow the child to bind its listener; recover a stuck startup later.
    if (( $(date +%s) - SIDECAR_START < 15 )); then return 1; fi
    echo 'FOX Chrome sidecar did not become healthy; restarting it...' >&2
    kill "$SIDECAR_PID" 2>/dev/null || true
    SIDECAR_PID=""
  fi
  echo 'Starting authenticated FOX Chrome kit sidecar...'
  (cd "$KIT" && exec node server.mjs) >> "$STATE/sidecar.log" 2>&1 &
  SIDECAR_PID=$!
  SIDECAR_START=$(date +%s)
  return 1  # verify the sidecar's HTTP health on the next pass
}

echo "FOX: $FOX_URL"
echo 'Chrome: Google Chrome Beta, dedicated FOX profile.'
echo 'If Chrome or the kit quits, they will be restarted while this window is open.'
echo 'Press Control-C to stop this supervisor and any web/sidecar processes it started.'
echo

while true; do
  if ensure_web; then
    # If a foreign CDP port is in use, do not attach the FOX sidecar to it.
    if ensure_browser; then
      if ensure_sidecar; then report_recovered; fi
    fi
  fi
  sleep 5
done
