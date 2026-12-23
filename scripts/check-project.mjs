import fs from "node:fs";

const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
const tauri = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8"));
const cargo = fs.readFileSync("src-tauri/Cargo.toml", "utf8");
const cargoVersion = cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const versions = {
  "package.json": packageJson.version,
  "src-tauri/Cargo.toml": cargoVersion,
  "src-tauri/tauri.conf.json": tauri.version,
};
const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
let failed = false;

for (const [file, version] of Object.entries(versions)) {
  if (!version || !semver.test(version)) {
    console.error(`[FAIL] ${file} has an invalid three-part semantic version: ${version}`);
    failed = true;
  }
}
if (new Set(Object.values(versions)).size !== 1) {
  console.error("[FAIL] App versions do not match:", versions);
  failed = true;
}
if (failed) process.exit(1);
console.log(`[OK] Project version metadata is valid and synchronized: ${packageJson.version}`);
