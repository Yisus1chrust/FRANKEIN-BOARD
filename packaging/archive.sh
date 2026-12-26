#!/usr/bin/env bash
set -euo pipefail

STAGED_DIR="${1:?staged dir required}"
PLATFORM="${2:?platform required}"

mkdir -p dist-release
rm -f dist-release/*

if [[ "$PLATFORM" == "macOS" ]]; then
  bash packaging/macos-sign-notarize.sh "$STAGED_DIR" "FRANKEIN-BOARD" "com.modularsoundtechnologies.frankeinboard"
  exit 0
fi

python3 - <<'PY' "$STAGED_DIR" "$PLATFORM"
import os, sys, pathlib, zipfile
staged = pathlib.Path(sys.argv[1])
platform = sys.argv[2]
out = pathlib.Path('dist-release')
out.mkdir(parents=True, exist_ok=True)
items = []
for ext in ('.vst3', '.component', '.app'):
    for p in staged.rglob(f'*{ext}'):
        if p.is_dir():
            items.append(p)
if not items:
    raise SystemExit(f'No plugin bundles found under {staged}')
zip_path = out / f'FRANKEIN-BOARD-{platform}.zip'
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for item in items:
        base = item.parent
        for root, dirs, files in os.walk(item):
            rootp = pathlib.Path(root)
            for d in dirs:
                p = rootp / d
                zf.write(p, p.relative_to(base))
            for f in files:
                p = rootp / f
                zf.write(p, p.relative_to(base))
print(zip_path)
PY
