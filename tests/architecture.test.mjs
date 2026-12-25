import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

async function source(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

test('engine core and browser layers never import user code or stdlib', async () => {
  const files = [
    'engine/index.js',
    'engine/build/html.js',
    'engine/core/runtime.js',
    'engine/core/component.js',
    'engine/core/forms.js',
    'engine/core/primitives.js',
    'engine/browser/mount.js',
    'engine/browser/metrics.js',
    'engine/browser/inline-text.js',
    'engine/browser/native-list.js',
  ];
  for (const file of files) {
    const text = await source(file);
    assert.doesNotMatch(text, /from\s+['"][^'"]*(stdlib|examples)/, file);
  }
});

test('stdlib is user-language code built only on the public engine API', async () => {
  const files = ['stdlib/index.js', 'stdlib/layout.js', 'stdlib/widgets.js'];
  for (const file of files) {
    const text = await source(file);
    if (text.includes('../engine/')) {
      assert.match(text, /from\s+['"]\.\.\/engine\/index\.js['"]/, file);
    }
    assert.doesNotMatch(text, /engine\/(core|browser)/, file);
    assert.doesNotMatch(text, /\b(document|window)\./, file);
    assert.doesNotMatch(text, /\.style\.|innerHTML|createElement\s*\(/, file);
  }
});

test('examples are user code: JavaScript only, no HTML or CSS authoring', async () => {
  const files = (await readdir(path.join(root, 'examples')))
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => `examples/${name}`);
  assert.ok(files.includes('examples/base64-toolkit.js'));
  for (const file of files) {
    const text = await source(file);
    assert.doesNotMatch(text, /engine\/(core|browser)/, file);
    assert.doesNotMatch(text, /\bdocument\.|innerHTML|\.style\./, file);
    assert.doesNotMatch(text, /<(div|span|button|input|style|link)\b/i, file);
  }
});

test('the introduction site is Stump user code, not direct DOM or CSS authoring', async () => {
  const files = ['site/index.js'];
  for (const file of files) {
    const text = await source(file);
    assert.doesNotMatch(text, /engine\/(core|browser)/, file);
    assert.doesNotMatch(text, /\bdocument\.|innerHTML|\.style\./, file);
    assert.doesNotMatch(text, /<(div|span|button|input|style|link)\b/i, file);
  }

  const site = await source('site/index.js');
  for (const section of [
    '安装与运行',
    '核心模型',
    '写页面的方式',
    '最短示例',
    '工程边界',
    '文档入口',
    '现场示例',
  ]) {
    assert.ok(site.includes(section), `site should document section: ${section}`);
  }
  assert.match(site, /base64-toolkit/);
  assert.doesNotMatch(site, /examples\/(gallery|hello|rotor|login)/);
});
