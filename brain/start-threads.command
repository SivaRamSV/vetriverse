#!/bin/bash
# Starts Town Threads, the textile shop, the way the town uses it: view-only screens, and Vetri reached only through the
# brain (start-brain.command), which checks the door and the limits. Double-click it, or run it in Terminal. Ctrl+C stops it.
cd "$(dirname "$0")/../../vetri-textile-agent" || exit 1
if [ ! -x .venv/bin/python ]; then
  echo "Can't find the textile shop's Python. Set it up first (see vetri-textile-agent/README.md)."
  exit 1
fi
# the town's own Google Cloud project (from the private deploy/settings.local), so its spending limit covers this too
export VETRI_PROJECT="${VETRI_PROJECT:-$(sed -n 's/^PROJECT=\([^ #]*\).*/\1/p' "$(dirname "$0")/../deploy/settings.local" 2>/dev/null)}"
export VETRI_TOWN_KEY="${TOWN_THREADS_KEY:-on-this-mac-only}"   # the same default as start-brain.command; on the web it's a secret
export VETRI_TOWN_PAGE="http://localhost:8123 http://127.0.0.1:8123 http://localhost:8765 http://127.0.0.1:8765"
exec .venv/bin/python -m vetri_textile --port 8040
