#!/bin/bash
# Builds the MediaRemote adapter that lets Lumos read "now playing" on macOS 15.4+.
# Source is pinned by commit hash. Output goes to src-tauri/vendor/ (not committed).
set -euo pipefail

REPO=https://github.com/ungive/mediaremote-adapter
COMMIT=9e9dcbe4f05e322a35e818c256b3e960c3a74f28

out="$(cd "$(dirname "$0")/../src-tauri" && pwd)/vendor"
fw="$out/MediaRemoteAdapter.framework"
[ "$(cat "$out/COMMIT" 2>/dev/null || true)" = "$COMMIT" ] && [ -d "$fw" ] && exit 0

src="$(mktemp -d)"
trap 'rm -rf "$src"' EXIT
git -C "$src" init -q
git -C "$src" fetch -q --depth 1 "$REPO" "$COMMIT"
git -C "$src" checkout -q FETCH_HEAD

rm -rf "$out"
mkdir -p "$fw/Versions/A/Resources"
clang -dynamiclib -fobjc-arc -fvisibility=default -O2 \
  -arch arm64 -arch x86_64 -mmacosx-version-min=14.6 \
  -I "$src/include" -I "$src/src" \
  "$src"/src/adapter/*.m "$src"/src/private/*.m "$src"/src/utility/*.m \
  -framework Foundation -framework AppKit -framework UniformTypeIdentifiers \
  -install_name @rpath/MediaRemoteAdapter.framework/Versions/A/MediaRemoteAdapter \
  -o "$fw/Versions/A/MediaRemoteAdapter"
cat > "$fw/Versions/A/Resources/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>MediaRemoteAdapter</string>
<key>CFBundleIdentifier</key><string>com.vandenbe.MediaRemoteAdapter</string>
<key>CFBundleName</key><string>MediaRemoteAdapter</string>
<key>CFBundlePackageType</key><string>FMWK</string>
<key>CFBundleShortVersionString</key><string>0.9.1</string>
<key>CFBundleVersion</key><string>0.9.1</string>
</dict></plist>
PLIST
ln -s A "$fw/Versions/Current"
ln -s Versions/Current/MediaRemoteAdapter "$fw/MediaRemoteAdapter"
ln -s Versions/Current/Resources "$fw/Resources"
codesign --force --sign - "$fw"

cp "$src/bin/mediaremote-adapter.pl" "$out/"
cp "$src/LICENSE" "$out/MediaRemoteAdapter-LICENSE.txt"
echo "$COMMIT" > "$out/COMMIT"
