import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gltfBudgetPlugin, type AssetReport } from "../src/index.js";

function makeMinimalGltf(triangles: number): string {
  const vertexCount = triangles * 3;
  return JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        name: "TestMesh",
        primitives: [{ attributes: { POSITION: 0 }, mode: 4 }],
      },
    ],
    accessors: [{ count: vertexCount }],
  });
}

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "vite-gltf-budget-"));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("passes when publicDir glTF assets are within budget", () => {
  withTempDir((dir) => {
    const pub = join(dir, "public");
    mkdirSync(pub, { recursive: true });
    writeFileSync(join(pub, "box.gltf"), makeMinimalGltf(12));

    let captured: AssetReport[] = [];
    const plugin = gltfBudgetPlugin({
      preset: "web-mobile",
      onReport: (reports) => {
        captured = reports;
      },
    });
    plugin.configResolved?.({ root: dir, publicDir: "public", command: "build" });
    plugin.generateBundle?.({}, {});

    assert.equal(captured.length, 1);
    assert.equal(captured[0]?.result.pass, true);
  });
});

test("throws on generateBundle when bundled or public glTF exceeds budget", () => {
  withTempDir((dir) => {
    const plugin = gltfBudgetPlugin({
      budget: { maxTriangles: 10 },
    });
    plugin.configResolved?.({ root: dir, publicDir: false, command: "build" });

    assert.throws(
      () =>
        plugin.generateBundle?.(
          {},
          {
            "assets/heavy.gltf": {
              type: "asset",
              fileName: "assets/heavy.gltf",
              source: makeMinimalGltf(50),
            },
          },
        ),
      /gltf-budget check failed/,
    );
  });
});

test("warns instead of throwing when failOnError is false", () => {
  withTempDir((dir) => {
    const pub = join(dir, "public");
    mkdirSync(pub, { recursive: true });
    writeFileSync(join(pub, "heavy.gltf"), makeMinimalGltf(50));

    let reports: AssetReport[] = [];
    const plugin = gltfBudgetPlugin({
      budget: { maxTriangles: 10 },
      failOnError: false,
      onReport: (r) => {
        reports = r;
      },
    });
    plugin.configResolved?.({ root: dir, publicDir: "public", command: "serve" });
    plugin.buildStart?.();

    assert.equal(reports.length, 1);
    assert.equal(reports[0]?.result.pass, false);
  });
});

test("CJS require entrypoint exports gltfBudgetPlugin", () => {
  const require = createRequire(import.meta.url);
  const cjs = require(resolve(process.cwd(), "dist", "cjs", "index.js")) as {
    gltfBudgetPlugin: typeof gltfBudgetPlugin;
  };
  const p = cjs.gltfBudgetPlugin();
  assert.equal(p.name, "vite-plugin-gltf-budget");
});
