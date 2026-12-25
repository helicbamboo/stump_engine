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

  test(`${browserName}: inline rich text is safe, native and participates in layout`, async () => {
    const { context, page, errors } = await openPage(browsers.get(browserName));
    try {
      await page.locator('#rich-text-safe').waitFor({ state: 'visible' });
      await waitForText(page, '#rich-text-dynamic', 'Count: 0');

      const richInfo = await page.evaluate(() => {
        const element = document.querySelector('#rich-text-safe');
        const follower = document.querySelector('#rich-text-follower');
        const fixed = document.querySelector('#rich-text-fixed');
        const literal = document.querySelector('#label-literal-markup');
        const rect = element.getBoundingClientRect();
        const followerRect = follower.getBoundingClientRect();
        const bold = element.querySelector('b');
        return {
          tags: [...element.querySelectorAll('strong, em, code, u, s, br, b')]
            .map((node) => node.localName),
          links: [...element.querySelectorAll('a')].map((node) => ({
            href: node.getAttribute('href'),
            target: node.getAttribute('target'),
            rel: node.getAttribute('rel'),
            onclick: node.getAttribute('onclick'),
          })),
          boldStyle: bold?.getAttribute('style') ?? null,
          boldMouseOver: bold?.getAttribute('onmouseover') ?? null,
          forbiddenNodes: element.querySelectorAll('script, img, div').length,
          stumpChildren: element.querySelectorAll('.stump-node').length,
          text: element.textContent,
          width: rect.width,
          height: rect.height,
          computedHeight: Number.parseFloat(getComputedStyle(element).height),
          followerGap: followerRect.top - rect.bottom,
          fixedWidth: fixed.getBoundingClientRect().width,
          literalText: literal.textContent,
          literalStrongCount: literal.querySelectorAll('strong').length,
        };
      });

      assert.deepEqual(richInfo.tags, [
        'strong',
        'em',
        'code',
        'u',
        's',
        'br',
        'b',
      ]);
      assert.deepEqual(
        richInfo.links.map(({ href, target, rel, onclick }) => ({
          href,
          target,
          rel,
          onclick,
        })),
        [
          {
            href: 'https://example.com/docs',
            target: '_blank',
            rel: 'noopener',
            onclick: null,
          },
          {
            href: null,
            target: null,
            rel: null,
            onclick: null,
          },
        ],
      );
      assert.equal(richInfo.boldStyle, null);
      assert.equal(richInfo.boldMouseOver, null);
      assert.equal(richInfo.forbiddenNodes, 0);
      assert.equal(richInfo.stumpChildren, 0);
      assert.match(richInfo.text, /Unknown container/);
      assert.match(richInfo.text, /Safe attributes stripped/);
      assert.doesNotMatch(richInfo.text, /window\.__stumpRichXss/);
      assert.equal(richInfo.width, 260);
      assert.ok(richInfo.height > 40);
      assert.ok(
        Math.abs(richInfo.height - richInfo.computedHeight) < 0.5,
      );
      assert.ok(Math.abs(richInfo.followerGap - 12) < 0.5);
      assert.equal(richInfo.fixedWidth, 96);
      assert.equal(richInfo.literalText, '<strong>plain</strong>');
      assert.equal(richInfo.literalStrongCount, 0);

      await page.locator('#rich-text-safe a').nth(1).click();
      assert.equal(
        await page.evaluate(() => window.__stumpRichXss ?? null),
        null,
      );
      await page.locator('#button-counter').click();
      await waitForText(page, '#rich-text-dynamic', 'Count: 1');

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${browserName}: native lists use real browser markers, wrapping and layout`, async () => {
    const { context, page, errors } = await openPage(browsers.get(browserName));
    try {
      await page.locator('#list-unordered').waitFor({ state: 'visible' });

      const readLists = () =>
        page.evaluate(() => {
          const unordered = document.querySelector('#list-unordered');
          const ordered = document.querySelector('#list-ordered');
          const follower = document.querySelector('#list-follower');
          const unorderedRect = unordered.getBoundingClientRect();
          const orderedRect = ordered.getBoundingClientRect();
          const followerRect = follower.getBoundingClientRect();
          return {
            unorderedTag: unordered.tagName,
            orderedTag: ordered.tagName,
            unorderedItems: [...unordered.children].map((item) => ({
              tag: item.tagName,
              text: item.textContent,
            })),
            orderedItems: [...ordered.children].map((item) => ({
              tag: item.tagName,
              text: item.textContent,
            })),
            unorderedMarker: getComputedStyle(unordered).listStyleType,
            orderedMarker: getComputedStyle(ordered).listStyleType,
            orderedStart: ordered.getAttribute('start'),
            orderedReversed: ordered.hasAttribute('reversed'),
            unorderedWidth: unorderedRect.width,
            unorderedHeight: unorderedRect.height,
            orderedHeight: orderedRect.height,
            followerGap: followerRect.top - unorderedRect.bottom,
          };
        });

      const initial = await readLists();
      assert.equal(initial.unorderedTag, 'UL');
      assert.equal(initial.orderedTag, 'OL');
      assert.deepEqual(
        initial.unorderedItems,
        [
          { tag: 'LI', text: '第一项' },
          { tag: 'LI', text: '第二项' },
        ],
      );
      assert.equal(initial.orderedItems.length, 3);
      assert.ok(initial.orderedItems.every((item) => item.tag === 'LI'));
      assert.notEqual(initial.unorderedMarker, 'none');
      assert.notEqual(initial.orderedMarker, 'none');
      assert.equal(initial.orderedStart, '3');
      assert.equal(initial.orderedReversed, true);
      assert.ok(initial.unorderedWidth > 0 && initial.unorderedWidth <= 260);
      assert.ok(initial.unorderedHeight > 0);
      assert.ok(initial.orderedHeight > 0);
      assert.ok(Math.abs(initial.followerGap - 12) < 0.5);

      await page.evaluate(() =>
        window.__stumpTest.setListEntries([
          '第一项',
          '第二项',
          '第三项',
          '第四项',
        ]),
      );
      await page.waitForFunction(
        () => document.querySelector('#list-unordered')?.children.length === 4,
      );
      const updated = await readLists();
      assert.ok(updated.unorderedHeight > initial.unorderedHeight);
      assert.ok(Math.abs(updated.followerGap - 12) < 0.5);

      await page.evaluate(() =>
        window.__stumpTest.setUnorderedListOrdered(true),
      );
      await page.waitForFunction(
        () => document.querySelector('#list-unordered')?.tagName === 'OL',
      );
      const reordered = await readLists();
      assert.equal(reordered.unorderedTag, 'OL');
      assert.equal(reordered.unorderedItems.length, 4);
      assert.ok(Math.abs(reordered.followerGap - 12) < 0.5);

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${browserName}: per-side borders inherit, override and clear uniformly`, async () => {
    const { context, page, errors } = await openPage(browsers.get(browserName));
    try {
      const readBorders = (selector) =>
        page.evaluate((targetSelector) => {
          const style = getComputedStyle(
            document.querySelector(targetSelector),
          );
          const color = (value) => value.replace(/\s+/g, '');
          return {
            topWidth: style.borderTopWidth,
            rightWidth: style.borderRightWidth,
            bottomWidth: style.borderBottomWidth,
            leftWidth: style.borderLeftWidth,
            topColor: color(style.borderTopColor),
            rightColor: color(style.borderRightColor),
            bottomColor: color(style.borderBottomColor),
            leftColor: color(style.borderLeftColor),
          };
        }, selector);

      assert.deepEqual(await readBorders('#box-border-sides'), {
        topWidth: '3px',
        rightWidth: '2px',
        bottomWidth: '4px',
        leftWidth: '0px',
        topColor: 'rgb(37,99,235)',
        rightColor: 'rgb(22,163,74)',
        bottomColor: 'rgb(220,38,38)',
        leftColor: 'rgb(17,24,39)',
      });
      assert.deepEqual(await readBorders('#input-border-sides'), {
        topWidth: '3px',
        rightWidth: '1px',
        bottomWidth: '1px',
        leftWidth: '0px',
        topColor: 'rgb(14,165,233)',
        rightColor: 'rgb(51,65,85)',
        bottomColor: 'rgb(51,65,85)',
        leftColor: 'rgb(51,65,85)',
      });

      await page.evaluate(() => window.__stumpTest.setBorderMode('fallback'));
      await page.waitForFunction(
        () =>
          getComputedStyle(
            document.querySelector('#box-border-sides'),
          ).borderBottomWidth === '2px',
      );
      assert.deepEqual(await readBorders('#box-border-sides'), {
        topWidth: '3px',
        rightWidth: '2px',
        bottomWidth: '2px',
        leftWidth: '0px',
        topColor: 'rgb(37,99,235)',
        rightColor: 'rgb(22,163,74)',
        bottomColor: 'rgb(17,24,39)',
        leftColor: 'rgb(17,24,39)',
      });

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
        const target = document.querySelector('#box-scroll-target');
        const loadCountBeforeScroll = window.__stumpTest.getStableFrameLoadCount();
        const mutations = [];
        const targetStyleMutations = [];
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            if (record.type === 'attributes' && record.attributeName !== 'style') {
              mutations.push(record.attributeName);
            }
            if (
              record.type === 'attributes'
              && record.target === target
              && record.attributeName === 'style'
            ) {
              targetStyleMutations.push(record.oldValue);
            }
          }
        });
        observer.observe(frame, { attributes: true });
        observer.observe(target, {
          attributes: true,
          attributeOldValue: true,
        });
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
        const targetRect = target.getBoundingClientRect();
        return {
          scrollTop: root.scrollTop,
          rootTop: root.getBoundingClientRect().top,
          headerTop: document
            .querySelector('#box-header')
            .getBoundingClientRect().top,
          targetParentIsPage: target.parentElement?.classList.contains(
            'stump-page',
          ),
          targetStyleMutations,
          targetViewportTop: targetRect.top - root.getBoundingClientRect().top,
          frameMutations: mutations,
          frameStyleCalls: nativeStyleCalls,
          frameLoadCount: window.__stumpTest.getStableFrameLoadCount(),
          loadCountBeforeScroll,
        };
      });
      assert.ok(scrollInfo.scrollTop > 1000);
      assert.ok(Math.abs(scrollInfo.headerTop - scrollInfo.rootTop) < 1);
      assert.equal(scrollInfo.targetParentIsPage, true);
      assert.deepEqual(scrollInfo.targetStyleMutations, []);
      assert.ok(
        Math.abs(
          scrollInfo.targetViewportTop
            - (1400 - scrollInfo.scrollTop),
        ) < 2,
      );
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
