#!/bin/bash
# Copies the installers Tauri built on this OS into <out> under names that never change,
# so https://github.com/ikio-nen/lumos/releases/latest/download/<name> always works.
set -euo pipefail

out="${1:?usage: collect-release.sh <out dir>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
target="$root/desktop/src-tauri/target"
# A relative path, because Node on Windows can't open Git Bash's /d/a/... paths.
version="$(cd "$root" && node -p "require('./desktop/src-tauri/tauri.conf.json').version")"
mkdir -p "$out"

# cp fails if the pattern matches nothing or more than one file.
case "$(uname -s)" in
  Darwin)
    cp "$target"/universal-apple-darwin/release/bundle/dmg/*"$version"*.dmg "$out/Lumos-macOS.dmg"
    ;;
  Linux)
    bundle="$target/release/bundle"
    cp "$bundle"/deb/*"$version"*.deb "$out/Lumos-Linux.deb"
    cp "$bundle"/rpm/*"$version"*.rpm "$out/Lumos-Linux.rpm"
    cp "$bundle"/appimage/*"$version"*.AppImage "$out/Lumos-Linux.AppImage"
    # The .tar.gz is the .deb's files, laid out to unpack over ~/.local or /usr/local.
    tmp="$(mktemp -d)"
    trap 'rm -rf "$tmp"' EXIT
    dpkg-deb -x "$out/Lumos-Linux.deb" "$tmp"
    mkdir -p "$tmp/usr/share/licenses/lumos"
    cp "$root/LICENSE" "$tmp/usr/share/licenses/lumos/"
    tar -czf "$out/Lumos-Linux.tar.gz" --owner=0 --group=0 --transform 's/^usr/lumos/' -C "$tmp" usr
    ;;
  *) # Git Bash on Windows
    cp "$target"/release/bundle/nsis/*"$version"*-setup.exe "$out/Lumos-Windows-Setup.exe"
    ;;
esac
ls -l "$out"
