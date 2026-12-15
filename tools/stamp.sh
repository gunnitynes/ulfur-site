#!/bin/sh
# Stamp every script and stylesheet address with one version, so a browser
# can never mix a new page with old cached files (GitHub Pages caches 10 min).
# Run before committing code changes. (The studio does the same by itself when
# it publishes a changed file: stamp() in studio/studio.js — keep them alike.)
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M%S)
perl -pi -e "s{from '\./([\w-]+)\.js(\?v=\w+)?'}{from './\$1.js?v=$V'}g" js/*.js
perl -pi -e "s{'\./harp-worklet\.js(\?v=\w+)?'}{'./harp-worklet.js?v=$V'}g" js/harp.js
perl -pi -e "s{(from |import\()'(\.\.?/(?:js/)?[\w-]+\.js)(\?v=\w+)?'}{\$1'\$2?v=$V'}g" studio/studio.js
perl -pi -e "s{((?:href|src)=\"(?:css/|js/)?[\w-]+\.(?:css|js))(\?v=\w+)?\"}{\$1?v=$V\"}g" index.html studio/index.html
echo "stamped $V"
