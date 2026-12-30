import { readFileSync, writeFileSync } from "fs";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const bumpStyle = process.argv[2] || "patch";
// Whether the caller explicitly requested an RC bump (controls appending -rcN)
const rcBumpRequested = bumpStyle === "rc" || process.argv[3] === "rc";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const pkgVersion = pkg.version.split(/[.-]/g);
let targetVersion;
if (bumpStyle === "major") {
  pkgVersion[0] = `${Number.parseInt(pkgVersion[0], 10) + 1}`;
  pkgVersion[1] = "0";
  pkgVersion[2] = "0";
  targetVersion = pkgVersion.slice(0, 3).join(".");
} else if (bumpStyle === "minor") {
  pkgVersion[1] = `${Number.parseInt(pkgVersion[1], 10) + 1}`;
  pkgVersion[2] = "0";
  targetVersion = pkgVersion.slice(0, 3).join(".");
} else if (bumpStyle === "patch") {
  pkgVersion[2] = `${Number.parseInt(pkgVersion[2], 10) + 1}`;
  targetVersion = pkgVersion.slice(0, 3).join(".");
} else if (bumpStyle === "specified" && process.argv[3]) {
  targetVersion = process.argv[3].replace(/^v/, "");
} else {
  targetVersion = pkgVersion.slice(0, 3).join(".");
}

if (rcBumpRequested) {
  const current = pkgVersion[3]
    ? Number.parseInt(pkgVersion[3].match(/\d+/), 10)
    : 0;
  targetVersion += `-rc${current + 1}`;
}

if (!SEMVER_RE.test(targetVersion)) {
  throw new Error(`Invalid semver version: ${targetVersion}`);
}

pkg.version = targetVersion;
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");

try {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  lock.version = targetVersion;
  if (lock.packages?.[""]) {
    lock.packages[""].version = targetVersion;
  }
  writeFileSync("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
} catch {
  // package-lock.json may not exist in isolated script tests
}

// Only update manifest.json and versions.json for full releases, not pre-releases
// Detect prerelease by inspecting the computed target version (handles specified versions like 1.2.3-rc1)
const isPreRelease = /-(?:rc|alpha|beta)/i.test(targetVersion);
if (!isPreRelease) {
  // manifest.json must live at the repo root so the Obsidian community plugin
  // browser can fetch it from raw.githubusercontent.com/<repo>/HEAD/manifest.json.
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  manifest.version = targetVersion;
  writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");

  const versions = JSON.parse(readFileSync("versions.json", "utf8"));
  versions[targetVersion] = manifest.minAppVersion;
  writeFileSync("versions.json", JSON.stringify(versions, null, 2) + "\n");
}
