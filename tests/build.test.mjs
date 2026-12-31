import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildHtml } from '../engine/build/html.js';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

test('buildHtml emits one self-contained local HTML file', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-build-'));
  const output = path.join(directory, 'base64-toolkit.html');

  try {
    const result = await buildHtml({
      entry: path.join(projectRoot, 'examples/base64-toolkit.js'),
      output,
    });
    const html = await readFile(output, 'utf8');

    assert.equal(result.output, output);
    assert.match(html, /^<!doctype html>/i);
    assert.match(html, /<meta name="generator" content="Stump Engine">/);
    assert.match(html, /<script type="module">/);
    assert.match(html, /粘贴 Base64 或 Data URL/);
    assert.match(html, /stump_engine-style/);
    assert.doesNotMatch(html, /<script[^>]+\bsrc=/i);
    assert.doesNotMatch(html, /<link[^>]+\bhref=/i);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('buildHtml escapes closing script tags inside bundled user code', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-escape-'));
  const entry = path.join(directory, 'entry.js');
  const output = path.join(directory, 'entry.html');
  const { writeFile } = await import('node:fs/promises');

  try {
    await writeFile(entry, 'console.log("</script>");', 'utf8');
    await buildHtml({ entry, output });
    const html = await readFile(output, 'utf8');
    assert.doesNotMatch(html, /console\.log\("<\/script>/);
    assert.match(html, /console\.log\("<\\\/script>"\)/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('buildHtml inlines imported SVG files into the generated HTML', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-svg-'));
  const entry = path.join(directory, 'entry.js');
  const icon = path.join(directory, 'icon.svg');
  const output = path.join(directory, 'entry.html');
  const { writeFile } = await import('node:fs/promises');

  try {
    await writeFile(
      icon,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path id="inline-svg-marker" d="M0 0h8v8H0z"/></svg>',
      'utf8',
    );
    await writeFile(
      entry,
      'import iconSvg from "./icon.svg";\nconsole.log(iconSvg);\n',
      'utf8',
    );
    await buildHtml({ entry, output });
    const html = await readFile(output, 'utf8');

    assert.match(html, /inline-svg-marker/);
    assert.doesNotMatch(html, /from ["']\.\/icon\.svg["']/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('build command records the package version in the generated HTML', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-version-'));
  const packageInfo = JSON.parse(
    await readFile(path.join(projectRoot, 'package.json'), 'utf8'),
  );
  const result = spawnSync(
    process.execPath,
    [
      path.join(projectRoot, 'tools/build-html.mjs'),
      path.join(projectRoot, 'examples/base64-toolkit.js'),
      '--out-dir',
      directory,
    ],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );

  try {
    assert.equal(result.status, 0, result.stderr);
    const html = await readFile(
      path.join(directory, 'base64-toolkit.html'),
      'utf8',
    );
    assert.match(
      html,
      new RegExp(`<meta name="generator" content="Stump Engine ${packageInfo.version}">`),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('buildHtml embeds description and an inline SVG favicon', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-meta-'));
  const output = path.join(directory, 'meta.html');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';

  try {
    const result = await buildHtml({
      entry: path.join(projectRoot, 'examples/base64-toolkit.js'),
      output,
      title: '示例页面',
      description: '用于验证页面元信息。',
      favicon: svg,
    });
    const html = await readFile(output, 'utf8');

    assert.equal(result.title, '示例页面');
    assert.match(html, /<title>示例页面<\/title>/);
    assert.match(
      html,
      /<meta name="description" content="用于验证页面元信息。">/,
    );
    assert.match(
      html,
      /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,%3Csvg/,
    );
    assert.doesNotMatch(html, /<link[^>]+\bhref="https?:/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
