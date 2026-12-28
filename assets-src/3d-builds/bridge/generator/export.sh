#!/usr/bin/env bash
# 3D Builds 폴더(project)에서 게임용 부품을 내보내고 bridge.glb까지 만든다. 사용법: export.sh <cad 명령> <project 폴더>
set -e
here="$(cd "$(dirname "$0")/.." && pwd)"
built="$(mktemp)"
"$1" "$2" --only kit.asm --built "$built" | grep -E 'ERROR|FAIL' || true
gzip -9 -c "$built" > "$here/built.json.gz"
rm -f "$built"
mkdir -p "$here/project"
find "$2" -maxdepth 1 -type f ! -name '*.mesh.txt' -exec cp {} "$here/project/" \;
