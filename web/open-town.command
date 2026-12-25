#!/bin/bash
# Opens the browser version of the town. Double-click it. Close this window to stop.
cd "$(dirname "$0")"
PORT=8123
( sleep 1; open "http://localhost:$PORT/" ) &
exec python3 serve.py $PORT
