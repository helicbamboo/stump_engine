import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { buildHtml } from '../../engine/build/html.js';

const projectRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const browserTypes = [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
];
const browsers = new Map();
let outputDirectory = '';
let pageUrl = '';

async function waitForText(page, selector, expected) {
  await page.waitForFunction(
    ({ selector: targetSelector, expected: targetText }) =>
      document.querySelector(targetSelector)?.textContent === targetText,
    { selector, expected },
  );
}

async function openPage(browser, viewport = { width: 960, height: 720 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  await page.goto(pageUrl);
  await page.locator('#button-counter').waitFor({ state: 'visible' });
  return { context, page, errors };
}

before(async () => {
  outputDirectory = await mkdtemp(path.join(os.tmpdir(), 'stump_engine-browser-'));
  const output = path.join(outputDirectory, 'smoke.html');
  await buildHtml({
    entry: path.join(projectRoot, 'tests/fixtures/browser/smoke.js'),
    output,
  });
  pageUrl = pathToFileURL(output).href;

  for (const [name, browserType] of browserTypes) {
    browsers.set(name, await browserType.launch({ headless: true }));
  }
});

after(async () => {
  await Promise.all(
    [...browsers.values()].map((browser) => browser.close()),
  );
  if (outputDirectory) {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

for (const [browserName] of browserTypes) {
  test(`${browserName}: formulas, native controls, keyboard and form submission work`, async () => {
    const { context, page, errors } = await openPage(browsers.get(browserName));
    try {
      await waitForText(page, '#label-count', 'Count:0');

      const buttonCounter = page.locator('#button-counter');
      assert.equal(await buttonCounter.evaluate((element) => element.tagName), 'BUTTON');
      assert.equal(await buttonCounter.getAttribute('aria-label'), 'Increment');

      await buttonCounter.click();
      await waitForText(page, '#label-count', 'Count:1');

      await buttonCounter.focus();
      await page.keyboard.press('Enter');
      await waitForText(page, '#label-count', 'Count:2');

      await page.keyboard.press('Space');
      await waitForText(page, '#label-count', 'Count:3');

      const boxEvents = page.locator('#box-events');
      await boxEvents.hover();
      await waitForText(page, '#label-events', 'Events:1,0,0,0,0');

      await boxEvents.click();
      await waitForText(page, '#label-events', 'Events:1,0,1,0,1');

      await page.locator('#button-counter').focus();
      await page.mouse.move(900, 680);
      await waitForText(page, '#label-events', 'Events:1,1,1,1,1');

      const inputName = page.locator('#input-name');
      assert.equal(await inputName.evaluate((element) => element.tagName), 'INPUT');
      assert.equal(await inputName.getAttribute('aria-label'), 'Name input');
      await inputName.fill('stump');
      await waitForText(page, '#label-echo', 'Echo:stump');

      const linkDocs = page.locator('#link-doc');
      assert.equal(await linkDocs.evaluate((element) => element.tagName), 'A');
      assert.equal(await linkDocs.getAttribute('href'), '#docs');

      const formInfo = await page.evaluate(() => {
        const input = document.querySelector('#input-login');
        const button = document.querySelector('#button-submit');
        return {
          inputFormId: input?.form?.id || '',
          buttonFormId: button?.form?.id || '',
          sameForm: Boolean(input?.form) && input.form === button?.form,
        };
      });
      assert.equal(formInfo.sameForm, true);
      assert.equal(formInfo.inputFormId, formInfo.buttonFormId);
      assert.match(formInfo.inputFormId, /^stump-form-/);

      await page.locator('#input-login').focus();
      await page.keyboard.type('alice');
      await page.keyboard.press('Enter');
      await waitForText(page, '#label-submit', 'Submit:1');

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${browserName}: responsive styles, scrolling and remount lifecycle work`, async () => {
    const { context, page, errors } = await openPage(
      browsers.get(browserName),
      { width: 960, height: 720 },
    );
    try {
      const wideWidth = await page.locator('#box-responsive').evaluate(
        (element) => Math.round(element.getBoundingClientRect().width),
      );
      assert.equal(wideWidth, 320);

      await page.setViewportSize({ width: 500, height: 720 });
      await page.waitForFunction(
        () =>
          Math.round(
            document.querySelector('#box-responsive')?.getBoundingClientRect().width || 0,
          ) === 200,
      );

      const scrollInfo = await page.evaluate(async () => {
        const frame = document.querySelector('#native-stable-frame');
        const loadCountBeforeScroll = window.__stumpTest.getStableFrameLoadCount();
        const mutations = [];
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            if (record.type === 'attributes' && record.attributeName !== 'style') {
              mutations.push(record.attributeName);
            }
          }
        });
        observer.observe(frame, { attributes: true });
        const nativeStyleCalls = [];
        const originalSetProperty = CSSStyleDeclaration.prototype.setProperty;
        CSSStyleDeclaration.prototype.setProperty = function setProperty(
          property,
          value,
          priority,
        ) {
          if (this === frame.style) {
            nativeStyleCalls.push([property, value]);
          }
          return originalSetProperty.call(this, property, value, priority);
        };
        const handle = window.__stumpTest.getMount();
        const root = document.querySelector('#stump_engine-root');
        handle.scrollTo('#box-scroll-target', { behavior: 'auto' });
        await Promise.resolve();
        await Promise.resolve();
        await new Promise(requestAnimationFrame);
        CSSStyleDeclaration.prototype.setProperty = originalSetProperty;
        observer.disconnect();
        return {
          scrollTop: root.scrollTop,
          rootTop: root.getBoundingClientRect().top,
          headerTop: document
            .querySelector('#box-header')
            .getBoundingClientRect().top,
          frameMutations: mutations,
          frameStyleCalls: nativeStyleCalls,
          frameLoadCount: window.__stumpTest.getStableFrameLoadCount(),
          loadCountBeforeScroll,
        };
      });
      assert.ok(scrollInfo.scrollTop > 1000);
      assert.ok(Math.abs(scrollInfo.headerTop - scrollInfo.rootTop) < 1);
      assert.deepEqual(scrollInfo.frameMutations, []);
      assert.deepEqual(scrollInfo.frameStyleCalls, []);
      assert.equal(
        scrollInfo.frameLoadCount,
        scrollInfo.loadCountBeforeScroll,
      );
      await waitForText(
        page,
        '#label-scroll',
        `Scroll:${Math.round(scrollInfo.scrollTop)}`,
      );

      assert.deepEqual(
        await page.evaluate(() => window.__stumpTest.getLifecycle()),
        { nativeMountCount: 1, nativeCleanupCount: 0 },
      );
      await page.evaluate(() => window.__stumpTest.unmount());
      assert.equal(
        await page.locator('#stump_engine-root').count(),
        0,
      );
      assert.deepEqual(
        await page.evaluate(() => window.__stumpTest.getLifecycle()),
        { nativeMountCount: 1, nativeCleanupCount: 1 },
      );

      await page.evaluate(() => window.__stumpTest.remount());
      await page.locator('#button-counter').waitFor({ state: 'visible' });
      assert.deepEqual(
        await page.evaluate(() => window.__stumpTest.getLifecycle()),
        { nativeMountCount: 2, nativeCleanupCount: 1 },
      );
      await page.locator('#button-counter').click();
      await waitForText(page, '#label-count', 'Count:1');

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
