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
      assert.equal(await linkDocs.evaluate((element) => element.textContent), 'Docs');
      assert.equal(await linkDocs.evaluate((element) => element.childElementCount), 0);

      const linkDocsCopy = page.locator('#link-doc-copy');
      assert.equal(await linkDocsCopy.evaluate((element) => element.textContent), 'Copy');
      assert.equal(await linkDocsCopy.getAttribute('href'), '#copy');
      await linkDocsCopy.hover();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector('#link-doc-copy')).color
          === 'rgb(190, 18, 60)',
      );
      assert.equal(
        await linkDocs.evaluate(
          (element) => getComputedStyle(element).color,
        ),
        'rgb(22, 163, 74)',
      );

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

  test(`${browserName}: complete SVG documents render as reactive leaf components`, async () => {
    const { context, page, errors } = await openPage(browsers.get(browserName));
    try {
      await page.locator('#svg-smoke').waitFor({ state: 'visible' });
      await page.locator('#svg-dynamic').waitFor({ state: 'visible' });

      const svgInfo = await page.evaluate(() => {
        const first = document.querySelector('#svg-smoke');
        const second = document.querySelector('#svg-smoke-copy');
        const dynamic = document.querySelector('#svg-dynamic');
        const firstPath = first.querySelector('path');
        const secondPath = second.querySelector('path');
        const firstGradient = first.querySelector('linearGradient');
        const secondGradient = second.querySelector('linearGradient');
        const firstRect = first.getBoundingClientRect();
        const dynamicShape = dynamic.querySelector('[data-smoke-shape="dynamic"]');
        return {
          namespace: first.namespaceURI,
          isSvgRoot: first instanceof SVGSVGElement,
          nestedStumpNodes: first.querySelectorAll('.stump-node').length,
          width: firstRect.width,
          height: firstRect.height,
          opacity: getComputedStyle(first).opacity,
          zIndex: getComputedStyle(first).zIndex,
          role: first.getAttribute('role'),
          ariaLabel: first.getAttribute('aria-label'),
          firstGradientId: firstGradient?.id ?? '',
          secondGradientId: secondGradient?.id ?? '',
          firstStroke: firstPath?.getAttribute('stroke') ?? '',
          secondStroke: secondPath?.getAttribute('stroke') ?? '',
          dynamicFill: dynamicShape?.getAttribute('fill') ?? '',
        };
      });

      assert.equal(svgInfo.namespace, 'http://www.w3.org/2000/svg');
      assert.equal(svgInfo.isSvgRoot, true);
      assert.equal(svgInfo.nestedStumpNodes, 0);
      assert.equal(svgInfo.width, 32);
      assert.equal(svgInfo.height, 24);
      assert.equal(svgInfo.opacity, '0.8');
      assert.equal(svgInfo.zIndex, '4');
      assert.equal(svgInfo.role, 'img');
      assert.equal(svgInfo.ariaLabel, 'Imported smoke icon');
      assert.notEqual(svgInfo.firstGradientId, svgInfo.secondGradientId);
      assert.equal(
        svgInfo.firstStroke,
        `url(#${svgInfo.firstGradientId})`,
      );
      assert.equal(
        svgInfo.secondStroke,
        `url(#${svgInfo.secondGradientId})`,
      );
      assert.equal(svgInfo.dynamicFill, '#0f766e');

      await page.locator('#svg-smoke').click();
      await page.waitForFunction(
        () => window.__stumpTest.getSvgClickCount() === 1,
      );

      await page.evaluate(() => {
        window.__stumpTest.setSvgAccent('#be123c');
      });
      await page.waitForFunction(
        () =>
          document
            .querySelector('#svg-dynamic [data-smoke-shape="dynamic"]')
            ?.getAttribute('fill') === '#be123c',
      );
      assert.equal(await page.evaluate(() => window.__stumpTest.getSvgClickCount()), 1);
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

  test(`${browserName}: position animations keep derived components aligned and remain interruptible`, async () => {
    const { context, page, errors } = await openPage(
      browsers.get(browserName),
      { width: 960, height: 720 },
    );
    try {
      const readPositions = () => page.evaluate(() => {
        const target = document
          .querySelector('#box-animate-target')
          .getBoundingClientRect();
        const follower = document
          .querySelector('#box-animate-follower')
          .getBoundingClientRect();
        return {
          targetLeft: target.left,
          targetRight: target.right,
          followerLeft: follower.left,
          gap: follower.left - target.right,
        };
      });

      const initial = await readPositions();
      assert.ok(Math.abs(initial.targetLeft - 520) < 1);
      assert.ok(Math.abs(initial.gap - 16) < 1);

      await page.evaluate(() => {
        window.__stumpTest.animateTarget(820, 600, 'linear');
      });
      const immediate = await page.evaluate(() => {
        const target = document.querySelector('#box-animate-target');
        const follower = document.querySelector('#box-animate-follower');
        return {
          logical: window.__stumpTest.getAnimatedPositions(),
          targetTranslate: target.style.translate,
          followerTranslate: follower.style.translate,
          targetTransition: target.style.transitionProperty,
          followerTransition: follower.style.transitionProperty,
          targetDuration: target.style.transitionDuration,
        };
      });
      assert.deepEqual(immediate.logical, {
        targetX: 820,
        targetY: 640,
        followerX: 876,
        followerY: 640,
      });
      assert.match(immediate.targetTranslate, /^820px 640px$/);
      assert.match(immediate.followerTranslate, /^876px 640px$/);
      assert.equal(immediate.targetTransition, 'translate');
      assert.equal(immediate.followerTransition, 'translate');
      assert.equal(immediate.targetDuration, '600ms');

      await page.waitForFunction(() => {
        const target = document
          .querySelector('#box-animate-target')
          .getBoundingClientRect();
        return target.left > 550 && target.left < 790;
      });
      const moving = await readPositions();
      assert.ok(moving.targetLeft > 520 && moving.targetLeft < 820);
      assert.ok(Math.abs(moving.gap - 16) < 1.5);

      await page.waitForFunction(() => {
        const target = document.querySelector('#box-animate-target');
        return (
          Math.abs(target.getBoundingClientRect().left - 820) < 1
          && target.style.transitionProperty === ''
        );
      }, null, { timeout: 4000 });
      const settled = await readPositions();
      assert.ok(Math.abs(settled.targetLeft - 820) < 1);
      assert.ok(Math.abs(settled.gap - 16) < 1);

      await page.evaluate(() => {
        window.__stumpTest.animateTarget(560, 1000, 'linear');
      });
      await page.waitForFunction(
        () =>
          document
            .querySelector('#box-animate-target')
            .getBoundingClientRect().left < 760,
      );
      const beforeInterrupt = await readPositions();
      await page.evaluate(() => {
        window.__stumpTest.animateTarget(840, 500, 'linear');
      });
      await page.waitForTimeout(30);
      const afterInterrupt = await readPositions();
      assert.ok(
        afterInterrupt.targetLeft >= beforeInterrupt.targetLeft - 8
        && afterInterrupt.targetLeft < 790,
      );
      assert.ok(Math.abs(afterInterrupt.gap - 16) < 1.5);

      await page.waitForFunction(
        (previousLeft) =>
          document
            .querySelector('#box-animate-target')
            .getBoundingClientRect().left > previousLeft + 8,
        afterInterrupt.targetLeft,
      );
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-animate-target');
        return (
          Math.abs(target.getBoundingClientRect().left - 840) < 1
          && target.style.transitionProperty === ''
        );
      }, null, { timeout: 4000 });

      await page.evaluate(() => {
        window.__stumpTest.animateTargetToViewport(24, 1200, 'linear');
      });
      await page.waitForTimeout(180);
      const beforeResize = await readPositions();
      await page.setViewportSize({ width: 500, height: 720 });
      await page.waitForTimeout(35);
      const afterResize = await readPositions();
      assert.ok(Math.abs(afterResize.targetLeft - beforeResize.targetLeft) < 35);
      assert.ok(Math.abs(afterResize.gap - 16) < 1.5);
      await page.waitForFunction(
        (previousLeft) =>
          document
            .querySelector('#box-animate-target')
            .getBoundingClientRect().left < previousLeft - 8,
        afterResize.targetLeft,
      );
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-animate-target');
        return (
          Math.abs(target.getBoundingClientRect().left - 436) < 1
          && target.style.transitionProperty === ''
        );
      }, null, { timeout: 4000 });
      const responsiveSettled = await readPositions();
      assert.ok(Math.abs(responsiveSettled.targetLeft - 436) < 1);
      assert.ok(Math.abs(responsiveSettled.gap - 16) < 1);
      assert.deepEqual(
        await page.evaluate(() => window.__stumpTest.getAnimatedPositions()),
        {
          targetX: 436,
          targetY: 640,
          followerX: 492,
          followerY: 640,
        },
      );

      await page.evaluate(() => {
        window.__stumpTest.animateTarget(700, 2000, 'linear');
      });
      await page.waitForTimeout(40);
      await page.evaluate(() => window.__stumpTest.unmount());
      assert.equal(await page.locator('#stump_engine-root').count(), 0);
      await page.evaluate(() => window.__stumpTest.remount());
      await page.locator('#box-animate-target').waitFor({ state: 'visible' });
      const remounted = await page.evaluate(() => {
        const target = document.querySelector('#box-animate-target');
        const follower = document.querySelector('#box-animate-follower');
        return {
          targetTransition: target.style.transitionProperty,
          followerTransition: follower.style.transitionProperty,
          logical: window.__stumpTest.getAnimatedPositions(),
        };
      });
      assert.equal(remounted.targetTransition, '');
      assert.equal(remounted.followerTransition, '');
      assert.deepEqual(remounted.logical, {
        targetX: 700,
        targetY: 640,
        followerX: 756,
        followerY: 640,
      });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test(`${browserName}: rotation follows global pivots and transitions in place`, async () => {
    const { context, page, errors } = await openPage(
      browsers.get(browserName),
      { width: 960, height: 720 },
    );
    try {
      const readRotation = () => page.evaluate(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        const rect = target.getBoundingClientRect();
        return {
          rotate: target.style.rotate,
          transformOrigin: target.style.transformOrigin,
          transitionProperty: target.style.transitionProperty,
          transitionDuration: target.style.transitionDuration,
          followerRotate: follower.style.rotate,
          followerTransition: follower.style.transitionProperty,
          rect: {
            x: rect.left,
            y: rect.top,
            w: rect.width,
            h: rect.height,
          },
          logical: window.__stumpTest.getRotationState(),
        };
      });

      const initial = await readRotation();
      assert.equal(initial.rotate, '0deg');
      assert.match(initial.transformOrigin, /^50px 20px(?: 0px)?$/);
      assert.equal(initial.logical.rotation, 0);
      assert.equal(initial.logical.originX, null);
      assert.equal(initial.logical.originY, null);

      await page.evaluate(() => {
        window.__stumpTest.setRotation(90);
      });
      await page.waitForFunction(
        () =>
          document.querySelector('#box-rotate-target').style.rotate === '90deg',
      );
      const quarterTurn = await readRotation();
      assert.ok(Math.abs(quarterTurn.rect.x - 680) < 1);
      assert.ok(Math.abs(quarterTurn.rect.y - 330) < 1);
      assert.ok(Math.abs(quarterTurn.rect.w - 40) < 1);
      assert.ok(Math.abs(quarterTurn.rect.h - 100) < 1);
      assert.ok(Math.abs(quarterTurn.logical.bounds.x - 680) < 1);
      assert.ok(Math.abs(quarterTurn.logical.bounds.y - 330) < 1);
      assert.ok(Math.abs(quarterTurn.logical.bounds.w - 40) < 1);
      assert.ok(Math.abs(quarterTurn.logical.bounds.h - 100) < 1);

      await page.mouse.click(700, 415);
      await page.waitForFunction(
        () => window.__stumpTest.getRotationClickCount() === 1,
      );

      await page.evaluate(() => {
        window.__stumpTest.setRotation(45, 650, 360);
      });
      await page.waitForFunction(
        () =>
          /^0px 0px(?: 0px)?$/.test(
            document.querySelector('#box-rotate-target').style.transformOrigin,
          ),
      );

      await page.evaluate(() => {
        window.__stumpTest.setRotation(0);
      });
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.rotate === '0deg'
          && follower.style.rotate === '0deg';
      });

      await page.evaluate(() => {
        window.__stumpTest.animateRotation(180, 400, 'linear');
      });
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.transitionProperty === 'rotate'
          && follower.style.transitionProperty === 'rotate';
      });
      const rotating = await readRotation();
      assert.equal(rotating.rotate, '180deg');
      assert.equal(rotating.followerRotate, '90deg');
      assert.equal(rotating.transitionDuration, '400ms');

      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.transitionProperty === ''
          && follower.style.transitionProperty === '';
      }, null, { timeout: 3000 });
      const rotated = await readRotation();
      assert.equal(rotated.rotate, '180deg');
      assert.equal(rotated.followerRotate, '90deg');
      assert.equal(rotated.logical.rotation, 180);
      assert.equal(rotated.logical.followerRotation, 90);

      await page.evaluate(() => {
        window.__stumpTest.setRotation(0);
      });
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.rotate === '0deg'
          && follower.style.rotate === '0deg';
      });

      await page.evaluate(() => {
        window.__stumpTest.animateRotationAndX(90, 600, 500, 'linear');
      });
      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.transitionProperty === 'translate, rotate'
          && follower.style.transitionProperty === 'rotate';
      });
      const combined = await readRotation();
      assert.equal(combined.rotate, '90deg');
      assert.equal(combined.followerRotate, '45deg');
      assert.ok(Math.abs(combined.logical.bounds.x - 630) < 1);
      assert.ok(Math.abs(combined.logical.bounds.y - 330) < 1);

      await page.waitForFunction(() => {
        const target = document.querySelector('#box-rotate-target');
        const follower = document.querySelector('#box-rotate-follower');
        return target.style.transitionProperty === ''
          && follower.style.transitionProperty === '';
      }, null, { timeout: 3000 });

      await page.evaluate(() => window.__stumpTest.unmount());
      await page.evaluate(() => window.__stumpTest.remount());
      await page.locator('#box-rotate-target').waitFor({ state: 'visible' });
      const remounted = await readRotation();
      assert.equal(remounted.rotate, '90deg');
      assert.equal(remounted.followerRotate, '45deg');
      assert.match(remounted.transformOrigin, /^50px 20px(?: 0px)?$/);
      assert.equal(remounted.logical.rotation, 90);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
