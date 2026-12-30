#!/bin/sh
# Turn build/icon.png (1024x1024) into build/icon.icns for the macOS app bundle.
set -eu
cd "$(dirname "$0")/.."

SET="build/icon.iconset"
rm -rf "$SET"
mkdir -p "$SET"
for size in 16 32 128 256 512; do
  double=$((size * 2))
  sips -z "$size" "$size" build/icon.png --out "$SET/icon_${size}x${size}.png" >/dev/null
  sips -z "$double" "$double" build/icon.png --out "$SET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o build/icon.icns
rm -rf "$SET"
echo "Icon: $(pwd)/build/icon.icns"
