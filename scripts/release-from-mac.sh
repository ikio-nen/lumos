#!/bin/bash
# For when GitHub has no free Macs: finishes a release whose Windows and Linux builds passed there.
# Builds the macOS app here, from the exact commit GitHub built, then signs and publishes as release.yml does.
# Safe to run again: it picks up where it stopped.
set -euo pipefail

cd "$(dirname "$0")/.."
repo=ikio-nen/lumos
key="${LUMOS_KEY:-$HOME/.tauri/lumos.key}"
die() { echo "$*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || die "Run this on a Mac."
sha="$(git rev-parse HEAD)"
version="$(git show "$sha:desktop/package.json" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version')"
tags="$(git ls-remote origin "refs/tags/v$version")"
[ -z "$tags" ] || die "v$version is already released."

read -r run status < <(gh run list -R "$repo" --workflow release.yml --event push --commit "$sha" -L 1 \
  --json databaseId,status --jq '.[0] | select(.) | "\(.databaseId) \(.status)"') ||
  die "GitHub has not built commit ${sha:0:7}. Push it to main first."
[ "$status" = completed ] || die "GitHub is still working on this release: https://github.com/$repo/actions/runs/$run
Wait for it, or cancel it there, then run this again."

work="$PWD/desktop/src-tauri/target/release-from-mac/v$version-${sha:0:7}" # ignored by git
src="$work/src"
out="$work/out"
mkdir -p "$out"

if [ ! -f "$work/downloaded" ]; then
  echo "Downloading the Windows and Linux files GitHub built..."
  rm -rf "$work/download"
  gh run download "$run" -R "$repo" -n Windows -n Linux -D "$work/download"
  cp "$work"/download/*/* "$out/"
  touch "$work/downloaded"
fi

if [ ! -f "$work/built" ]; then
  echo "Building Lumos $version for macOS. This takes several minutes..."
  [ -e "$src/.git" ] || git worktree add --force --detach "$src" "$sha"
  (
    cd "$src/desktop"
    npm ci
    CI=true npx --no-install tauri build --target universal-apple-darwin # CI skips styling the .dmg window in Finder
    cd src-tauri && cargo test --release --locked
  )
  "$src/scripts/collect-release.sh" "$out"

  echo "Checking that the app starts. It opens for 15 seconds..."
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/dmg" "$out/Lumos-macOS.dmg"
  trap 'hdiutil detach -quiet -force "$work/dmg"' EXIT
  codesign --verify --deep --strict "$work/dmg/Lumos.app"
  [ "$(lipo -archs "$work/dmg/Lumos.app/Contents/MacOS/lumos")" = "x86_64 arm64" ] || die "The app is not universal."
  "$work/dmg/Lumos.app/Contents/MacOS/lumos" &
  app=$!
  sleep 15
  kill "$app" || die "Lumos closed by itself."
  wait "$app" || true
  hdiutil detach -quiet -force "$work/dmg"
  trap - EXIT
  touch "$work/built"
fi

[ -f "$key" ] || die "No signing key at $key."
[ -t 0 ] || die "Built. Run this in a terminal to sign and publish."
read -rsp "Signing key password: " password && echo
(
  cd "$src/desktop"
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$password" npx --no-install tauri signer sign \
    -f "$key" --app-version "$version" "$out/Lumos-Windows-Setup.exe" >/dev/null
)
unset password
(cd "$src" && node --no-warnings --experimental-strip-types scripts/release-manifest.mjs "$out")

read -rp "Publish Lumos $version to everyone? [y/N] " answer
[[ "$answer" = [yY]* ]] || die "Not published. Run this again when you're ready."
gh release create "v$version" "$out"/* -R "$repo" --target "$sha" --title "Lumos $version" \
  --notes-file "$src/desktop/RELEASE_NOTES.md" --generate-notes
git worktree remove --force "$src"
echo "Published. The website shows it within about five minutes."
