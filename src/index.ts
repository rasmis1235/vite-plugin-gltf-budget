import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import {
  checkBudget,
  formatResult,
  inspect,
  resolveBudget,
  type Budget,
  type BudgetResult,
} from "gltf-budget";
import { checkFile, DEFAULT_CONFIG_FILE, findAssets, loadConfig } from "gltf-budget/node";

export interface ViteGltfBudgetOptions {
  /** Built-in gltf-budget preset ("web-mobile", "web-desktop", "mobile-game", "vr-standalone", "pc-console", "roblox"). Default: "web-mobile" (unless budget/configFile sets custom rules). */
  preset?: string;
  /** Budget overrides merged on top of the selected preset or config file. */
  budget?: Budget;
  /** Directories or asset files to scan on buildStart. Defaults to Vite's publicDir if present. */
  include?: string[];
  /** Fail the Vite build when any asset exceeds its budget. Default: true during `build`, false during `serve`. */
  failOnError?: boolean;
  /** Also check emitted .glb/.gltf assets in generateBundle. Default: true. */
  checkBundle?: boolean;
  /** Optional path to a gltf-budget JSON config file. Defaults to gltf-budget.config.json if found. */
  configFile?: string;
  /** Callback invoked with all evaluated asset reports. */
  onReport?: (reports: AssetReport[]) => void;
}

export interface AssetReport {
  file: string;
  result: BudgetResult;
}

export interface MinimalViteConfig {
  root?: string;
  publicDir?: string | false;
  command?: "build" | "serve";
}

export interface MinimalBundleAsset {
  type: "asset" | "chunk";
  fileName: string;
  source?: string | Uint8Array;
}

export interface MinimalVitePlugin {
  name: string;
  configResolved?: (config: MinimalViteConfig) => void;
  buildStart?: () => void;
  generateBundle?: (_options: unknown, bundle: Record<string, MinimalBundleAsset>) => void;
}

function isGltfAsset(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith(".glb") || lower.endsWith(".gltf");
}

function resolveEffectiveBudget(rootDir: string, options: ViteGltfBudgetOptions): Budget {
  let preset = options.preset;
  let fileBudget: Budget | undefined;

  const cfgCandidate = options.configFile
    ? resolve(rootDir, options.configFile)
    : join(rootDir, DEFAULT_CONFIG_FILE);

  if (existsSync(cfgCandidate)) {
    const loaded = loadConfig(cfgCandidate);
    preset = preset ?? loaded.preset;
    fileBudget = loaded.budget;
  }

  const effectivePreset = preset ?? (fileBudget || options.budget ? undefined : "web-mobile");
  const base = resolveBudget(effectivePreset, fileBudget);
  return options.budget ? { ...base, ...options.budget } : base;
}

function resolveScanTargets(rootDir: string, publicDir: string | false | undefined, include?: string[]): string[] {
  if (include && include.length > 0) {
    return include
      .map((entry) => (isAbsolute(entry) ? entry : resolve(rootDir, entry)))
      .filter((entry) => existsSync(entry));
  }
  if (typeof publicDir === "string" && publicDir.length > 0) {
    const absPublic = isAbsolute(publicDir) ? publicDir : resolve(rootDir, publicDir);
    return existsSync(absPublic) ? [absPublic] : [];
  }
  return [];
}

export function gltfBudgetPlugin(options: ViteGltfBudgetOptions = {}): MinimalVitePlugin {
  let rootDir = process.cwd();
  let publicDir: string | false | undefined = "public";
  let command: "build" | "serve" = "build";

  const evaluateAll = (bundle?: Record<string, MinimalBundleAsset>): AssetReport[] => {
    const budget = resolveEffectiveBudget(rootDir, options);
    const scanTargets = resolveScanTargets(rootDir, publicDir, options.include);
    const reports: AssetReport[] = [];
    const seen = new Set<string>();

    if (scanTargets.length > 0) {
      for (const file of findAssets(scanTargets)) {
        seen.add(file);
        reports.push({ file, result: checkFile(file, budget) });
      }
    }

    if (bundle && (options.checkBundle ?? true)) {
      for (const item of Object.values(bundle)) {
        if (item.type !== "asset" || !isGltfAsset(item.fileName) || item.source === undefined) {
          continue;
        }
        if (seen.has(item.fileName)) {
          continue;
        }
        const stats = inspect(item.source);
        reports.push({ file: item.fileName, result: checkBudget(stats, budget) });
      }
    }

    return reports;
  };

  const reportAndEnforce = (reports: AssetReport[]): void => {
    if (options.onReport) {
      options.onReport(reports);
    }

    const failed = reports.filter((r) => !r.result.pass);
    if (failed.length === 0) {
      return;
    }

    const details = failed
      .map((r) => formatResult(r.file, r.result, options.preset ? { label: options.preset } : {}))
      .join("\n\n");

    const shouldFail = options.failOnError ?? command === "build";
    if (shouldFail) {
      throw new Error(`gltf-budget check failed for ${failed.length} asset(s):\n\n${details}`);
    }
    console.warn(`[vite-plugin-gltf-budget] ${failed.length} asset(s) exceeded budget:\n\n${details}`);
  };

  return {
    name: "vite-plugin-gltf-budget",

    configResolved(config: MinimalViteConfig) {
      if (config.root) {
        rootDir = resolve(config.root);
      }
      publicDir = config.publicDir;
      if (config.command) {
        command = config.command;
      }
    },

    buildStart() {
      const checkBundle = options.checkBundle ?? true;
      // When bundling is enabled in build mode, defer enforcement to generateBundle so all assets are checked once.
      if (command === "build" && checkBundle) {
        return;
      }
      reportAndEnforce(evaluateAll());
    },

    generateBundle(_options: unknown, bundle: Record<string, MinimalBundleAsset>) {
      reportAndEnforce(evaluateAll(bundle));
    },
  };
}

export default gltfBudgetPlugin;
