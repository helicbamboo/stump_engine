import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { buildHtml } from '../engine/build/html.js';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const browserTypes = { chromium, firefox, webkit };

function readOption(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1 || !process.argv[index + 1]) {
    return fallback;
  }
  return process.argv[index + 1];
}

function round(value) {
  return Math.round(value * 100) / 100;
}

const browserNames = readOption('browsers', 'chromium')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);
const counts = readOption('counts', '100,500,2000,5000')
  .split(',')
  .map((value) => Math.trunc(Number(value)))
  .filter((value) => Number.isFinite(value) && value > 0);
const mode = readOption('mode', 'mixed');
const sampleCount = Math.max(1, Math.trunc(Number(readOption('samples', '3'))));

for (const browserName of browserNames) {
  if (!browserTypes[browserName]) {
    throw new Error(`Unknown browser "${browserName}".`);
  }
}
if (counts.length === 0) {
  throw new Error('No valid component counts were provided.');
}

const outputDirectory = await mkdtemp(
  path.join(os.tmpdir(), 'stump_engine-benchmark-'),
);
const output = path.join(outputDirectory, 'performance.html');
const rows = [];

try {
  await buildHtml({
    entry: path.join(projectRoot, 'tests/fixtures/browser/performance.js'),
    output,
  });
  const baseUrl = pathToFileURL(output).href;

  for (const browserName of browserNames) {
    const browser = await browserTypes[browserName].launch({ headless: true });
    try {
      for (const count of counts) {
        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        const pageErrors = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
        await page.goto(`${baseUrl}?count=${count}&mode=${encodeURIComponent(mode)}`);
        await page.waitForFunction(() => Boolean(window.__stumpBenchmark));

        const result = await page.evaluate(async (samples) => {
          const benchmark = window.__stumpBenchmark;
          return {
            count: benchmark.getCount(),
            mountMs: benchmark.getMountMs(),
            update: await benchmark.measureUpdate(samples),
            scroll: await benchmark.measureScroll(samples),
          };
        }, sampleCount);
        if (pageErrors.length > 0) {
          throw new Error(`${browserName}: ${pageErrors.join('; ')}`);
        }

        rows.push({
          browser: browserName,
          components: result.count,
          'mount ms': round(result.mountMs),
          'update median ms': round(result.update.medianMs),
          'scroll median ms': round(result.scroll.medianMs),
        });
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await rm(outputDirectory, { recursive: true, force: true });
}

console.table(rows);
