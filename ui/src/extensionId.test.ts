import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// DO NOT CHANGE THIS VALUE WITHOUT READING "The ID rule" in CHANGELOG.md.
// Cove's registry install extracts the ZIP into a folder named after the REGISTRY id and then starts the
// extension under that same name, but Cove knows the extension only by the id inside extension.json.
// If the two differ, "Install" from the registry fails ("was not loaded during discovery") and the UI bundle
// 404s. The registry entry is extensions/com.coveclipper.clipper.json in yourcove/officialextensionregistry.
const REGISTRY_ID = "com.coveclipper.clipper";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

test("extension.json id equals the registry id", () => {
  assert.equal(JSON.parse(read("src/Clipper/extension.json")).id, REGISTRY_ID);
});

test("ClipperIds.ExtensionId equals extension.json id", () => {
  const m = /ExtensionId\s*=\s*"([^"]+)"/.exec(read("src/Clipper/ClipperIds.cs"));
  assert.equal(m?.[1], REGISTRY_ID);
});

test("every /api/ext/<id> route in the UI uses the extension id", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name) + "/");
      else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".test.ts")) files.push(join(dir, e.name));
    }
  };
  walk("ui/src/");
  let seen = 0;
  for (const f of files) {
    for (const m of read(f).matchAll(/\/api\/ext\/([A-Za-z0-9_.-]+)/g)) {
      seen++;
      assert.equal(m[1], REGISTRY_ID, `${f} uses /api/ext/${m[1]}`);
    }
  }
  assert.ok(seen > 0);
});
