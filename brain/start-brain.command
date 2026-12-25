#!/bin/bash
# Starts Annachi's brain for the town. Double-click it, or run it in Terminal. Ctrl+C stops it.
cd "$(dirname "$0")"
PY=../../vetri-grocery-agent/.venv/bin/python
if [ ! -x "$PY" ]; then
  echo "Can't find Vetri's Python at $PY. Set it up first (see vetri-grocery-agent/README.md)."
  exit 1
fi
exec "$PY" server.py
