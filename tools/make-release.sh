#!/bin/bash
# Copies only the website files into ../passmatric-site, ready to upload.
# Run from the project folder:  bash tools/make-release.sh
set -e
cd "$(dirname "$0")/.."
OUT="../passmatric-site"
rm -rf "$OUT"
mkdir -p "$OUT"
rsync -a --exclude='.DS_Store' --exclude='._*' --exclude='.gitkeep' index.html pages js css assets data "$OUT/"
echo "Ready to upload: $(cd "$OUT" && pwd)  ($(find "$OUT" -type f | wc -l | tr -d ' ') files, $(du -sh "$OUT" | cut -f1))"
