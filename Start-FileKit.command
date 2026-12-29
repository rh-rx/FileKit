#!/bin/sh
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
 exec node scripts/start.mjs --open
elif [ "$(uname)" = Darwin ]; then
 exec open dist/FileKit-Video.html
else
 exec xdg-open dist/FileKit-Video.html
fi
