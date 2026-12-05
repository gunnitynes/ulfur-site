#!/bin/sh
# Stamp every script and stylesheet address with one version, so a browser
# can never mix a new page with old cached files (GitHub Pages caches 10 min).
# Run before committing code changes (the pre-commit hook does it for you).
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M%S)
perl -pi -e "s{from '\./([\w-]+)\.js(\?v=\w+)?'}{from './\$1.js?v=$V'}g" js/*.js
perl -pi -e "s{'\./harp-worklet\.js(\?v=\w+)?'}{'./harp-worklet.js?v=$V'}g" js/harp.js
perl -pi -e "s{from '\.\./js/([\w-]+)\.js(\?v=\w+)?'}{from '../js/\$1.js?v=$V'}g" studio/studio.js
perl -pi -e "s{(href=\"css/[\w-]+\.css|src=\"js/[\w-]+\.js)(\?v=\w+)?\"}{\$1?v=$V\"}g" index.html
perl -pi -e "s{src=\"studio\.js(\?v=\w+)?\"}{src=\"studio.js?v=$V\"}g; s{href=\"studio\.css(\?v=\w+)?\"}{href=\"studio.css?v=$V\"}g" studio/index.html
echo "stamped $V"
