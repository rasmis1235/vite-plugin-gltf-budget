# vite-plugin-gltf-budget

Vite plugin that checks `.gltf` and `.glb` 3D assets against [`gltf-budget`](https://www.npmjs.com/package/gltf-budget) performance budgets during build and dev.

## Install

```bash
npm install -D vite-plugin-gltf-budget
```

## Usage

```ts
// vite.config.ts
import { defineConfig } from "vite";
import gltfBudgetPlugin from "vite-plugin-gltf-budget";

export default defineConfig({
  plugins: [
    gltfBudgetPlugin({
      preset: "web-mobile",
      budget: {
        maxTriangles: 100_000,
        maxTextureSize: 2048,
      },
    }),
  ],
});
```

## Options

- `preset`: Built-in `gltf-budget` preset (`"web-mobile"`, `"web-desktop"`, `"mobile-game"`, `"vr-standalone"`, `"pc-console"`, `"roblox"`). Defaults to `"web-mobile"` when neither `budget` nor `gltf-budget.config.json` is set.
- `budget`: Per-metric overrides (`maxTriangles`, `maxDrawCalls`, `maxTextureSize`, `maxTextureMemoryMB`, `maxFileSizeMB`, etc.).
- `include`: Explicit files/directories to scan on `buildStart`. Defaults to Vite's `publicDir`.
- `checkBundle`: Check emitted `.glb`/`.gltf` assets in `generateBundle` (default `true`).
- `failOnError`: Fail the build on violations (default `true` for `build`, `false` for `serve`).

## License

MIT
