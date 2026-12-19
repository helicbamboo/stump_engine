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
  assert.ok(files.includes('examples/hello.js'));
  assert.ok(files.includes('examples/gallery.js'));
  for (const file of files) {
    const text = await source(file);
    assert.doesNotMatch(text, /engine\/(core|browser)/, file);
    assert.doesNotMatch(text, /\bdocument\.|innerHTML|\.style\./, file);
    assert.doesNotMatch(text, /<(div|span|button|input|style|link)\b/i, file);
  }
});
