#!/bin/sh
# Builds the zip to upload to the Chrome Web Store: only the files the
# extension runs, with manifest.json at the root.
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./manifest.json').version")
out="dist/git-bookmark-sync-$version.zip"

mkdir -p dist
rm -f "$out"
zip -q -r -X "$out" manifest.json LICENSE ./*.html ./*.js ui.css lib icons -x 'icons/*.svg' -x 'bookmarks.example.*' -x '*.DS_Store'
echo "$out"
unzip -l "$out"
