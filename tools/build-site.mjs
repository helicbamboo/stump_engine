#!/usr/bin/env node

import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHtml } from '../engine/build/html.js';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const outputDirectory = path.join(projectRoot, 'dist', 'site');
const demoDirectory = path.join(outputDirectory, 'demos');

const exampleEntries = [
  {
    id: 'base64-toolkit',
    entry: 'examples/base64-toolkit.js',
    title: 'Base64 工具',
    description: '由 Stump 组件、状态和原生控件适配组成的完整工具页。',
  },
];

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function assertInsideOutput(target) {
  if (
    target !== outputDirectory
    && !target.startsWith(`${outputDirectory}${path.sep}`)
  ) {
    throw new Error(`Refusing to write outside the site output: ${target}`);
  }
}

const packageInfo = await readJson(path.join(projectRoot, 'package.json'));
const version = String(packageInfo.version ?? '').trim();
if (!version) {
  throw new Error('package.json must contain a non-empty version.');
}

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(demoDirectory, { recursive: true });

for (const example of exampleEntries) {
  const entryPath = path.resolve(projectRoot, example.entry);
  const outputPath = path.join(demoDirectory, `${example.id}.html`);
  assertInsideOutput(outputPath);

  const result = await buildHtml({
    entry: entryPath,
    output: outputPath,
    title: `Stump Engine - ${example.title}`,
    description: example.description,
    version,
  });
  console.log(`Built demo: ${result.output} (${Math.ceil(result.bytes / 1024)} KB)`);
}

const siteOutput = path.join(outputDirectory, 'index.html');
assertInsideOutput(siteOutput);
const siteResult = await buildHtml({
  entry: path.join(projectRoot, 'site', 'index.js'),
  output: siteOutput,
  title: 'Stump Engine 文档 - 用 JavaScript 直接描述界面',
  description:
    'Stump Engine 项目文档：安装与运行、核心模型、写页面的方式、最短示例、工程边界、文档入口和现场示例。',
  version,
});
console.log(`Built site: ${siteResult.output} (${Math.ceil(siteResult.bytes / 1024)} KB)`);

const nativeSiteOutput = path.join(outputDirectory, 'native.html');
assertInsideOutput(nativeSiteOutput);
await copyFile(path.join(projectRoot, 'site', 'native.html'), nativeSiteOutput);
console.log(`Copied native comparison: ${nativeSiteOutput}`);
