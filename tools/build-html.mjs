import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildHtml } from '../engine/build/html.js';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

async function loadProjectVersion() {
  const packagePath = path.join(projectRoot, 'package.json');
  const packageInfo = JSON.parse(await readFile(packagePath, 'utf8'));
  if (typeof packageInfo.version !== 'string' || packageInfo.version.trim() === '') {
    throw new Error(`package.json must contain a non-empty version string: ${packagePath}`);
  }
  return packageInfo.version.trim();
}

function printUsage() {
  console.log(`Usage: node tools/build-html.mjs <entry.js> [...] [options]

Options:
  --out-dir <dir>  Output directory relative to the project (default: dist)
  --minify         Minify the inlined JavaScript
  --open           Open the generated HTML in the default browser
  --help           Show this message`);
}

function openFile(filePath) {
  const command =
    process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/d', '/c', 'start', '', filePath] : [filePath];
  const child = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', (error) => {
    console.error(`Could not open the generated HTML: ${error.message}`);
  });
  child.unref();
}

async function loadEntryMeta(entryPath) {
  const metaPath = path.join(
    path.dirname(entryPath),
    `${path.basename(entryPath, path.extname(entryPath))}.meta.js`,
  );
  try {
    await stat(metaPath);
  } catch {
    return {};
  }

  const module = await import(`${pathToFileURL(metaPath).href}?t=${Date.now()}`);
  const meta = module.default;
  if (!meta || typeof meta !== 'object') {
    throw new Error(`Entry metadata must have a default object export: ${metaPath}`);
  }
  return {
    title: meta.title,
    description: meta.description,
    favicon: meta.favicon,
    lang: meta.lang,
  };
}

const entries = [];
let outDir = 'dist';
let minify = false;
let shouldOpen = false;

for (let index = 0; index < process.argv.slice(2).length; index += 1) {
  const argument = process.argv.slice(2)[index];
  if (argument === '--help' || argument === '-h') {
    printUsage();
    process.exit(0);
  } else if (argument === '--minify') {
    minify = true;
  } else if (argument === '--open') {
    shouldOpen = true;
  } else if (argument === '--out-dir') {
    outDir = process.argv.slice(2)[index + 1];
    index += 1;
    if (!outDir) {
      console.error('--out-dir requires a directory path.');
      process.exit(1);
    }
  } else if (argument.startsWith('--')) {
    console.error(`Unknown option: ${argument}`);
    process.exit(1);
  } else {
    entries.push(argument);
  }
}

if (entries.length === 0) {
  printUsage();
  process.exit(1);
}
if (shouldOpen && entries.length > 1) {
  console.error('--open can only be used when building one entry.');
  process.exit(1);
}

const outputDirectory = path.resolve(projectRoot, outDir);
const outputNames = new Set();
const built = [];
const version = await loadProjectVersion();

for (const entry of entries) {
  const entryPath = path.resolve(projectRoot, entry);
  try {
    const info = await stat(entryPath);
    if (!info.isFile()) {
      throw new Error('not a file');
    }
  } catch {
    console.error(`Entry module was not found: ${entry}`);
    process.exit(1);
  }

  const outputName = `${path.basename(entryPath, path.extname(entryPath))}.html`;
  if (outputNames.has(outputName)) {
    console.error(`Multiple entries would produce the same output: ${outputName}`);
    process.exit(1);
  }
  outputNames.add(outputName);

  const meta = await loadEntryMeta(entryPath);
  const result = await buildHtml({
    entry: entryPath,
    output: path.join(outputDirectory, outputName),
    ...meta,
    version,
    minify,
  });
  built.push(result);
  console.log(`Built: ${result.output} (${Math.ceil(result.bytes / 1024)} KB)`);
}

if (shouldOpen && built.length === 1) {
  openFile(built[0].output);
}
