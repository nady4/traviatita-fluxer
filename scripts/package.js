const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const archiveName = "traviatita-fluxer.zip";
const temporaryName = ".traviatita-fluxer.tmp.zip";
const archivePath = path.join(root, archiveName);
const temporaryPath = path.join(root, temporaryName);
const excludedDirectories = new Set([
  ".git",
  "node_modules",
  ".cache",
  "coverage"
]);

function shouldExclude(relativePath, entry) {
  const parts = relativePath.split(path.sep);
  const name = entry.name;

  if (parts.some((part) => excludedDirectories.has(part))) return true;
  if (relativePath === archiveName || name.endsWith(".zip")) return true;
  if (name === ".DS_Store" || name === ".npmrc" || name.endsWith(".tmp")) {
    return true;
  }
  if (
    parts.some(
      (part, index) =>
        part === ".env" ||
        (part.startsWith(".env.") && !(index === 0 && part === ".env.example"))
    )
  ) {
    return true;
  }
  if (
    parts[0] === "data" &&
    parts.length > 1 &&
    relativePath !== path.join("data", "autoroles.json")
  ) {
    return true;
  }

  return false;
}

function collectFiles(directory, relativeDirectory = "") {
  const files = [];
  const entries = fs
    .readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));

  for (const entry of entries) {
    const relativePath = relativeDirectory
      ? path.join(relativeDirectory, entry.name)
      : entry.name;
    if (shouldExclude(relativePath, entry)) continue;

    if (entry.isDirectory()) {
      files.push(...collectFiles(path.join(directory, entry.name), relativePath));
    } else if (entry.isFile()) {
      if (relativePath.includes("\n")) {
        throw new Error(`La ruta no se puede incluir en el ZIP: ${relativePath}`);
      }
      files.push(relativePath.split(path.sep).join("/"));
    }
  }

  return files;
}

function createArchive() {
  const files = collectFiles(root);
  if (files.length === 0) throw new Error("No encontré archivos para empaquetar.");

  fs.rmSync(temporaryPath, { force: true });
  const result = spawnSync("zip", ["-q", "-9", "-X", temporaryName, "-@"], {
    cwd: root,
    encoding: "utf8",
    input: `${files.join("\n")}\n`
  });

  if (result.error) {
    fs.rmSync(temporaryPath, { force: true });
    if (result.error.code === "ENOENT") {
      throw new Error("No encontré el comando `zip`; instalalo para crear el paquete.");
    }
    throw result.error;
  }
  if (result.status !== 0) {
    fs.rmSync(temporaryPath, { force: true });
    throw new Error(result.stderr || `zip terminó con código ${result.status}.`);
  }

  fs.renameSync(temporaryPath, archivePath);
  console.log(`ZIP listo: ${archiveName} (${files.length} archivos)`);
}

try {
  createArchive();
} catch (error) {
  console.error(`No pude crear el ZIP: ${error.message}`);
  process.exitCode = 1;
}