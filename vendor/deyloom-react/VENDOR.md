# Vendored DeyloomUI build

This directory contains the built distribution of the DeyloomUI React library,
vendored because `@deyloom/react` is not published to the public npm registry.

- Upstream: https://github.com/dm192/DeyloomUI (MIT)
- Package: `@deyloom/react@0.1.0`
- Source commit: `fc1fa49a32fa8f2919d3819b954fa9b24674f609` (GitHub `main`, 2026-11-21)
- Built by: `npm run build` on the upstream `packages/react`
- Contents: `package.json`, `dist/` (JS/CJS/types/CSS + sourcemaps), `LICENSE`, `TRADEMARK.md`

Refresh with the local upstream checkout:

```bash
node scripts/sync-deyloom.mjs --from D:/Projects/DynUI
```

The Deyloom name, wordmark and logo assets are not part of the MIT license. This
blog only credits the library textually ("Built with DeyloomUI") and uses its own
brand mark.
