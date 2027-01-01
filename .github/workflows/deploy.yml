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
      - name: Allow GitHub Pages host and build
        run: |
          grep -rl "pwa.buyfiro.app" src/ | xargs sed -i 's/pwa.buyfiro.app/edwardkashyrin-cmd.github.io/g'
          node tools/keygen.mjs
          node tools/build.mjs --dev
      - name: Add Kindle Error Logger
        run: |
          sed -i 's|<head>|<head><script>window.addEventListener("error",function(e){document.body.innerHTML="<pre style=background:#fff;color:#000;padding:10px;white-space:pre-wrap>ERROR: "+e.message+" ("+e.lineno+")</pre>"});window.addEventListener("unhandledrejection",function(e){document.body.innerHTML="<pre style=background:#fff;color:#000;padding:10px;white-space:pre-wrap>PROMISE: "+(e.reason&&e.reason.stack?e.reason.stack:e.reason)+"</pre>"});</script>|' dist-dev/index.html
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist-dev

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
