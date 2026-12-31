name: Build and Deploy Campfire PWA

on:
  push:
    branches: [ main ]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm install
      - run: npm run build
      - name: Add Kindle Error Logger
        run: |
          OUT_DIR=$( [ -d "dist" ] && echo "dist" || echo "build" )
          sed -i 's|<head>|<head><script>window.addEventListener("error",function(e){document.body.innerHTML="<pre style=background:#fff;color:#000;padding:10px;white-space:pre-wrap>ERROR: "+e.message+" ("+e.lineno+")</pre>"});window.addEventListener("unhandledrejection",function(e){document.body.innerHTML="<pre style=background:#fff;color:#000;padding:10px;white-space:pre-wrap>PROMISE: "+(e.reason&&e.reason.stack?e.reason.stack:e.reason)+"</pre>"});</script>|' "$OUT_DIR/index.html"
          echo "$OUT_DIR" > .out_dir
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ${{ hashFiles('dist/**') != '' && 'dist' || 'build' }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
