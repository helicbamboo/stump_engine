import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const packageInfo = JSON.parse(
  await readFile(path.join(projectRoot, 'package.json'), 'utf8'),
);

function runNpm(argumentsList, cwd) {
  if (process.env.npm_execpath) {
    return spawnSync(process.execPath, [process.env.npm_execpath, ...argumentsList], {
      cwd,
      encoding: 'utf8',
    });
  }

  return spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', argumentsList, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
}

test('packed package installs and builds a page outside the repository', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-package-'));
  const packageDirectory = path.join(directory, 'package');
  const userDirectory = path.join(directory, 'user-project');

  try {
    await mkdir(packageDirectory);
    await mkdir(userDirectory);

    const packResult = runNpm(
      ['pack', '--pack-destination', packageDirectory],
      projectRoot,
    );
    assert.equal(
      packResult.status,
      0,
      `${packResult.stdout}\n${packResult.stderr}`,
    );

    const tarballName = (await readdir(packageDirectory))
      .find((name) => name.endsWith('.tgz'));
    assert.ok(tarballName, 'npm pack did not produce a tarball');
    const tarballPath = path.join(packageDirectory, tarballName);

    await writeFile(
      path.join(userDirectory, 'package.json'),
      JSON.stringify({
        private: true,
        type: 'module',
        scripts: {
          build: 'stump_engine-build page.js',
        },
      }, null, 2),
      'utf8',
    );
    await writeFile(
      path.join(userDirectory, 'page.js'),
      `import { Box, Text, mount } from 'stump_engine';

const box = new Box({ x: 10, y: 10, w: 100, h: 40 });
const label = new Text({ text: 'external package' });
label.x = () => box.x() + 8;
label.y = () => box.y() + 8;

mount();
`,
      'utf8',
    );
    await writeFile(
      path.join(userDirectory, 'check-exports.mjs'),
      `import { Box, InlineText, Svg, Text } from 'stump_engine';
import { RichText } from 'stump_engine/stdlib';
import { buildHtml } from 'stump_engine/build';

if (
  typeof Box !== 'function'
  || typeof InlineText !== 'function'
  || typeof Svg !== 'function'
  || typeof Text !== 'function'
  || typeof RichText !== 'function'
) {
  throw new Error('component exports are unavailable');
}
if (typeof buildHtml !== 'function') {
  throw new Error('build export is unavailable');
}
`,
      'utf8',
    );

    const installResult = runNpm(
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        tarballPath,
      ],
      userDirectory,
    );
    assert.equal(
      installResult.status,
      0,
      `${installResult.stdout}\n${installResult.stderr}`,
    );

    const exportsResult = spawnSync(
      process.execPath,
      ['check-exports.mjs'],
      {
        cwd: userDirectory,
        encoding: 'utf8',
      },
    );
    assert.equal(
      exportsResult.status,
      0,
      `${exportsResult.stdout}\n${exportsResult.stderr}`,
    );

    const buildResult = runNpm(['run', 'build'], userDirectory);
    assert.equal(
      buildResult.status,
      0,
      `${buildResult.stdout}\n${buildResult.stderr}`,
    );

    const html = await readFile(
      path.join(userDirectory, 'dist', 'page.html'),
      'utf8',
    );
    assert.match(
      html,
      new RegExp(`<meta name="generator" content="Stump Engine ${packageInfo.version.replaceAll('.', '\\.')}">`),
    );
    assert.match(html, /stump_engine-root/);
    assert.match(html, /external package/);
    assert.doesNotMatch(html, /from\s+["']stump_engine(?:\/stdlib)?["']/);
  } finally {
    await rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  }
});
