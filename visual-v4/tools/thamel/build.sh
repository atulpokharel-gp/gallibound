#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
g++ -std=c++17 -Wno-narrowing -O2 tools/thamel/export.cpp -o "$tmp/bake"
"$tmp/bake" > "$tmp/mesh" 2> "$tmp/index"
gzip -9nc "$tmp/mesh" > public/thamel/district.gz
cp "$tmp/index" public/thamel/meshes.txt
