#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$#" -ne 1 ]; then
    echo "Usage: $0 image.png" >&2
    exit 1
fi
font=${GENESIS_FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf}
if [ -z "${GENESIS_FONT:-}" ] && [ ! -r "$font" ] && command -v fc-match >/dev/null; then
    font=$(fc-match -f '%{file}' 'DejaVu Sans')
fi
if [ ! -r "$font" ]; then
    echo 'Set GENESIS_FONT to the path of a readable TrueType font.' >&2
    exit 1
fi
if [ -x "$root/genesis" ]; then
    exec "$root/genesis" "$1" "$font"
fi
"${OMEGA:-omega}" build --offline --build-dir "$root/build/desktop" "$root/desktop/build.omg"
exec "$root/build/desktop/omega-program" "$1" "$font"
