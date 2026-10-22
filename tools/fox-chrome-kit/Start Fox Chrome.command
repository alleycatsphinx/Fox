#!/bin/bash
set -e
cd "$(dirname "$0")"
./launch-chrome.sh
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js 22+ is required; install via nvm or nodejs.org.'
  exit 1
fi
node server.mjs
