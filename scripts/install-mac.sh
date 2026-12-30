#!/bin/sh
# Build "Java Spring Boot Zero to Hero" and install it to /Applications, replacing any older copy.
set -eu
cd "$(dirname "$0")/.."

sh scripts/package-mac.sh

ARCH="$(node -p process.arch)"
NAME="Java Spring Boot Zero to Hero"
SRC="dist/$NAME-darwin-$ARCH/$NAME.app"
DEST="/Applications/$NAME.app"

# A running copy keeps the old bundle's files open; quit it first.
if pgrep -f "^$DEST/Contents/MacOS/" >/dev/null; then
  pkill -f "^$DEST/Contents/MacOS/" || true
  sleep 1
fi

rm -rf "$DEST"
ditto "$SRC" "$DEST"

echo "Installed: $DEST"
