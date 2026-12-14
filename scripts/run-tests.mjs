import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const testDir = join("dist-test", "test");
const files = readdirSync(testDir)
  .filter((f) => f.endsWith(".test.js"))
  .sort()
  .map((f) => join(testDir, f));

const res = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exitCode = res.status ?? 1;
