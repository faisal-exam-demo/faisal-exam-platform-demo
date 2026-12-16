#!/bin/sh
cd "$(dirname "$0")" || exit 1
[ -f data/db.json ] || node seed.js
( sleep 1; open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null ) &
node server.js
