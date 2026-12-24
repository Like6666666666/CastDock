#!/usr/bin/env bash
# Cross-build CastDock for Windows x64 on Linux/macOS without wine.
# Produces:
#   release/win-unpacked/                         (unpacked app)
#   release/CastDock-Setup-<version>.exe          (NSIS installer)
#   release/CastDock-<version>-win-x64-portable.zip
#
# Requirements: Node.js 20+, zip, and makensis (NSIS 3 Unicode).
# If makensis is not on PATH, the script looks in the electron-builder cache
# (~/.cache/electron-builder or /runtime/cache/user/electron-builder) or uses
# the MAKENSIS environment variable.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"
echo "==> CastDock $VERSION Windows x64 cross-build"

echo "==> 1/6 Build renderer (Vite)"
npm run build

echo "==> 2/6 Package win-unpacked with electron-builder"
npx electron-builder --win dir --x64

echo "==> 3/6 Patch CastDock.exe icon & version info (resedit, no wine)"
node tools/patch-exe.cjs release/win-unpacked/CastDock.exe build/icon.ico

echo "==> 4/6 Copy docs & licenses into win-unpacked"
cp README.md THIRD-PARTY-NOTICES.md LICENSE release/win-unpacked/
rm -rf release/win-unpacked/licenses
cp -r licenses release/win-unpacked/licenses

echo "==> 5/6 Compile NSIS installer with makensis"
MAKENSIS_BIN="${MAKENSIS:-}"
if [ -z "$MAKENSIS_BIN" ]; then
  if command -v makensis >/dev/null 2>&1; then
    MAKENSIS_BIN="$(command -v makensis)"
  else
    for c in \
      "$HOME/.cache/electron-builder"/nsis-*/nsis-*/linux/makensis \
      /runtime/cache/user/electron-builder/nsis-*/nsis-*/linux/makensis; do
      if [ -x "$c" ]; then MAKENSIS_BIN="$c"; break; fi
    done
  fi
fi
if [ -z "$MAKENSIS_BIN" ]; then
  echo "ERROR: makensis not found. Install NSIS 3 (Unicode) or set MAKENSIS=/path/to/makensis" >&2
  exit 1
fi
"$MAKENSIS_BIN" -V2 "$ROOT/build/installer.nsi"

echo "==> 6/6 Create portable zip"
STAGE="$(mktemp -d)"
PORTABLE_DIR="CastDock-${VERSION}-win-x64"
mkdir -p "$STAGE/$PORTABLE_DIR"
cp -a release/win-unpacked/. "$STAGE/$PORTABLE_DIR/"
rm -f "release/${PORTABLE_DIR}-portable.zip"
(cd "$STAGE" && zip -r -q -6 "$ROOT/release/${PORTABLE_DIR}-portable.zip" "$PORTABLE_DIR")
rm -rf "$STAGE"

echo "==> Done"
ls -lh release/CastDock-Setup-"$VERSION".exe "release/${PORTABLE_DIR}-portable.zip"