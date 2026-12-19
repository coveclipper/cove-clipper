# UI harness (dev only, not packaged)

A fake Cove host for checking the bundle in headless Chromium: an import map points
`@cove/runtime/*` at shims built from real React, and `rt/api.js` mocks `extensionFetch`.

```bash
cd ui
node build.mjs
NODE_PATH=/opt/npm-tools/node_modules node harness/build-rt.mjs   # needs react, react-dom, esbuild
NODE_PATH=/opt/npm-tools/node_modules node harness/run.mjs        # needs playwright + chromium
```

Edit the scenarios in `run.mjs` per step. Generated files (`rt/react.js`, `rt/jsx.js`, `rt/dom.js`, `rt-entry-*.js`, `clipper.js`) are git-ignored.
