#!/bin/bash
# Build CodeMirror 6 ESM bundle for the code editor.
# Run from: Resources/code-editor/
# Output: cm/codemirror.min.js (committed to repo)

set -euo pipefail
cd "$(dirname "$0")"

echo "Installing CodeMirror dependencies..."
npm install --no-save \
  @codemirror/view \
  @codemirror/state \
  @codemirror/language \
  @codemirror/commands \
  @codemirror/search \
  @codemirror/autocomplete \
  @codemirror/lang-javascript \
  @codemirror/lang-python \
  @codemirror/lang-json \
  @codemirror/lang-html \
  @codemirror/lang-css \
  @codemirror/lang-markdown \
  @codemirror/lang-rust \
  @codemirror/lang-cpp \
  @codemirror/lang-java \
  @codemirror/lang-xml \
  @codemirror/lang-sql \
  @lezer/highlight \
  esbuild

echo "Bundling CodeMirror..."
npx esbuild cm-entry.js \
  --bundle \
  --format=esm \
  --minify \
  --outfile=cm/codemirror.min.js

echo "Cleaning up..."
rm -rf node_modules package.json package-lock.json

echo "Done! cm/codemirror.min.js is ready."
ls -lh cm/codemirror.min.js
