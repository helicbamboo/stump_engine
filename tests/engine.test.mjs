import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Box,
  Component,
  FormulaError,
  Form,
  InlineText,
  Input,
  Link,
  Native,
  NativeList,
  Style,
  Svg,
  Text,
  copyObject,
  fixedPoint,
  formula,
  installComponentMethods,
  runtime,
  setDefaults,
  setStyle,
  setStyleWhen,
  viewport,
} from '../engine/index.js';
import {
  consumeAnimationRequests,
  getInternal,
} from '../engine/core/component.js';
import { setViewportScrollY } from '../engine/core/primitives.js';
import {
  Badge,
  Button,
  Field,
  Group,
  LinkButton,
  List,
  RichText,
  StyleButton,
  copyComposite,
  setButtonStyle,
  above,
  below,
  bottomEdge,
  centerInX,
  centerInY,
  centerOffset,
  fitWidth,
  getBounds,
  getLineHeight,
  insideBottom,
  insideLeft,
  insideRight,
  insideTop,
  isViewportNarrow,
  leftEdge,
  leftOf,
  rightEdge,
  rightOf,
  setStackX,
  setStackY,
  setVisibleWhen,
  span,
  styleHidden,
  styleVisible,
  topEdge,
} from '../stdlib/index.js';
import { getFormRecord } from '../engine/core/forms.js';

function cleanup(...components) {
  for (const component of components.flat(Infinity)) {
    if (typeof component?.destroy === 'function') {
      component.destroy();
    } else if (component?.box && component?.label) {
      component.destroy();
    }
  }
}

test('component properties are stable update functions', () => {
  const a = new Box();

  try {
    const x = a.x;
    assert.equal(typeof x, 'function');
    assert.equal(a.x, x);
    assert.equal(a.x(), 0);

    a.x = 10;
    const updated = a.x;
    assert.equal(typeof updated, 'function');
    assert.equal(a.x, updated);
    assert.equal(a.x(), 10);
  } finally {
    cleanup(a);
  }
});

test('Native exposes a tag name and an onMount callback as component properties', () => {
  const onMount = () => {};
  const canvas = new Native({
    tagName: 'canvas',
    x: 12,
    w: 320,
    onMount,
  });

  assert.equal(getInternal(canvas).renderKind, 'native');
  assert.equal(canvas.tagName(), 'canvas');
  assert.equal(canvas.x(), 12);
  assert.equal(canvas.w(), 320);
  assert.equal(canvas.onMount, onMount);

  canvas.tagName = () => 'video';
  assert.equal(canvas.tagName(), 'video');
  cleanup(canvas);
});

test('Native rejects invalid tag names and defaults to div', () => {
  const native = new Native();
  assert.equal(native.tagName(), 'div');
  cleanup(native);

  assert.throws(() => new Native({ tagName: '' }), /non-empty string/);
  assert.throws(() => new Native({ tagName: 'my tag' }), /without whitespace/);
  assert.throws(() => new Native({ tagName: () => 'canvas' }), /non-empty string/);
});

test('components use window coordinates without selecting a CSS position mode', () => {
  const box = new Box();

  try {
    assert.equal('position' in box, false);
    assert.equal(box.x(), 0);
    assert.equal(box.y(), 0);
  } finally {
    cleanup(box);
  }
});

test('formulas update across components and viewport changes', () => {
  const a = new Box();
  const b = new Box();
  const previousWidth = viewport.w;

  try {
    a.w = 40;
    a.x = () => 5 + 0.1 * viewport.w();
    b.x = () => a.x() + a.w() + 5;

    viewport.w = 1000;
    assert.equal(a.x(), 105);
    assert.equal(b.x(), 150);

    a.w = 50;
    assert.equal(b.x(), 160);

    viewport.w = 1200;
    assert.equal(a.x(), 125);
    assert.equal(b.x(), 180);

    a.x = 20;
    assert.equal(b.x(), 75);
  } finally {
    viewport.w = previousWidth;
    cleanup(a, b);
  }
});

test('update functions receive the component they are computing', () => {
  const a = new Box();
  const b = new Box();

  try {
    a.x = 3;
    a.w = 10;
    a.y = (self) => self.x() + self.w();
    b.x = 20;
    b.w = 5;
    b.y = (self) => self.x() + self.w();

    assert.equal(a.y(), 13);
    assert.equal(b.y(), 25);

    b.x = 30;
    assert.equal(a.y(), 13);
    assert.equal(b.y(), 35);
  } finally {
    cleanup(a, b);
  }
});

test('dynamic dependencies, caching and cycle recovery work', () => {
  const switcher = new Box();
  const left = new Box();
  const right = new Box();
  const target = new Box();

  try {
    switcher.useLeft = true;
    left.x = 11;
    right.x = 29;
    target.x = () => (switcher.useLeft() ? left.x() : right.x());

    assert.equal(target.x(), 11);
    switcher.useLeft = false;
    assert.equal(target.x(), 29);
    left.x = 17;
    assert.equal(target.x(), 29);
    switcher.useLeft = true;
    assert.equal(target.x(), 17);
  } finally {
    cleanup(switcher, left, right, target);
  }

  const a = new Box();
  const b = new Box();
  try {
    a.x = () => b.x() + 1;
    b.x = () => a.x() + 1;
    assert.throws(
      () => a.x(),
      (error) =>
        error instanceof FormulaError &&
        /Dependency cycle/.test(error.message),
    );
    b.x = 10;
    assert.equal(a.x(), 11);
  } finally {
    cleanup(a, b);
  }
});

test('formula invalidation only recomputes formulas that depend on the changed value', () => {
  const state = new Box();
  const target = new Box();
  let xRuns = 0;
  let yRuns = 0;

  try {
    state.a = 1;
    state.b = 1;
    target.x = () => {
      xRuns += 1;
      return state.a() * 2;
    };
    target.y = () => {
      yRuns += 1;
      return state.b() * 3;
    };

    assert.equal(target.x(), 2);
    assert.equal(target.x(), 2);
    assert.equal(xRuns, 1);
    assert.equal(target.y(), 3);
    assert.equal(yRuns, 1);

    state.a = 5;
    assert.equal(target.x(), 10);
    assert.equal(xRuns, 2);
    assert.equal(target.y(), 3);
    assert.equal(yRuns, 1);

    state.b = 2;
    assert.equal(target.y(), 6);
    assert.equal(yRuns, 2);
    assert.equal(target.x(), 10);
    assert.equal(xRuns, 2);
  } finally {
    cleanup(state, target);
  }
});

test('fixedPoint resolves a shared-offset layout cycle and verifies consistency', () => {
  const first = new Box({ h: 30 });
  const second = new Box({ h: 20 });
  const previousHeight = viewport.h();
  const contentHeight = fixedPoint(
    0,
    () => bottomEdge(second) - topEdge(first),
  );

  first.y = () => centerOffset(viewport.h(), contentHeight());
  second.y = () => below(first, 10);

  try {
    viewport.h = 400;
    assert.equal(first.y(), 170);
    assert.equal(second.y(), 210);
    assert.equal(contentHeight(), 60);
    assert.equal(bottomEdge(second) - topEdge(first), 60);

    viewport.h = 500;
    assert.equal(first.y(), 220);
    assert.equal(second.y(), 260);

    first.h = 50;
    assert.equal(contentHeight(), 80);
    assert.equal(first.y(), 210);
    assert.equal(second.y(), 270);
    assert.equal(bottomEdge(second) - topEdge(first), 80);
  } finally {
    viewport.h = previousHeight;
    cleanup(first, second);
  }
});

test('fixedPoint rejects invalid or unstable cycles and keeps normal cycles strict', () => {
  assert.throws(
    () => fixedPoint(Infinity, () => 0),
    /finite initial value/,
  );
  assert.throws(() => fixedPoint(0, null), /recipe function/);

  let initialReads = 0;
  const fromFunction = fixedPoint(
    () => {
      initialReads += 1;
      return 0;
    },
    () => 60,
  );
  assert.equal(fromFunction(), 60);
  assert.equal(initialReads, 1);

  const invalidInitial = fixedPoint(() => Number.NaN, () => 0);
  assert.throws(
    () => invalidInitial(),
    (error) =>
      error instanceof FormulaError &&
      /initial function must return a finite number/.test(error.message),
  );

  const invalid = fixedPoint(0, () => Number.NaN);
  assert.throws(
    () => invalid(),
    (error) =>
      error instanceof FormulaError &&
      /must return a finite number/.test(error.message),
  );

  const unstable = fixedPoint(0, () => 100 - unstable());
  assert.throws(
    () => unstable(),
    (error) =>
      error instanceof FormulaError &&
      /did not converge after 32 passes/.test(error.message),
  );

  const a = new Box();
  const b = new Box();
  const target = new Box();
  const ordinaryCycle = fixedPoint(0, () => a.x());
  const impure = fixedPoint(0, () => {
    target.x = 99;
    return 0;
  });

  try {
    a.x = () => b.x() + 1;
    b.x = () => a.x() + 1;
    assert.throws(
      () => ordinaryCycle(),
      (error) =>
        error instanceof FormulaError &&
        /Dependency cycle/.test(error.message),
    );
    assert.throws(() => impure(), /must be pure/);
    assert.equal(target.x(), 0);

    b.x = 10;
    assert.equal(a.x(), 11);
  } finally {
    cleanup(a, b, target);
  }
});

test('update functions are pure while event writes remain allowed', () => {
  const target = new Box();
  const writer = new Box();
  const handler = () => 'clicked';

  try {
    target.x = 0;
    target.onClick = null;
    writer.x = () => {
      target.x = 99;
      return 1;
    };
    assert.throws(() => writer.x(), /must be pure/);
    assert.equal(target.x(), 0);

    target.onClick = handler;
    assert.equal(target.onClick, handler);
    assert.equal(typeof target.x, 'function');
    assert.equal(typeof target.onClick, 'function');
    assert.equal(target.onClick(), 'clicked');

    target.onClick = handler;
    assert.equal(target.onClick, handler);
  } finally {
    cleanup(target, writer);
  }
});

test('component-valued properties return component objects directly', () => {
  const child = new Box();
  const parent = new Box();

  try {
    parent.child = child;
    assert.equal(parent.child, child);
    assert.equal(parent.child.x, child.x);
    assert.equal(parent.child.x(), 0);
    assert.notEqual(typeof parent.child, 'function');

    parent.onClick = () => 'clicked';
    const rawHandler = parent.onClick;
    assert.equal(typeof rawHandler, 'function');
    assert.equal(rawHandler(), 'clicked');
  } finally {
    cleanup(parent, child);
  }
});

test('base component options and helper layout functions use current values', () => {
  const a = new Link({
    x: 12,
    y: 24,
    w: 120,
    h: 32,
    href: 'https://example.com/',
    target: '_blank',
    rel: 'noopener',
    ariaLabel: '打开示例',
  });
  const b = new Text({
    text: '说明',
    fontSize: 20,
    x: () => rightOf(a, 8),
  });

  try {
    assert.equal(a.x(), 12);
    assert.equal(a.href(), 'https://example.com/');
    assert.equal(a.hovered(), false);
    assert.equal(a.tabIndex(), 0);
    assert.equal(b.x(), 140);
    assert.equal(centerInX(a, b), 12 + (120 - b.w()) / 2);
    assert.equal(centerOffset(320, 80), 120);
    assert.equal(fitWidth(390, 920, 16), 358);
    assert.equal(getLineHeight(15.2, 1.6), 15.2 * 1.6);
    assert.equal(insideLeft(a, 7), 19);
    assert.equal(insideTop(a, 5), 29);
  } finally {
    cleanup(a, b);
  }
});

test('directional layout helpers place components on all four sides', () => {
  const reference = new Box({ x: 200, y: 180, w: 80, h: 40 });
  const target = new Box({ w: 30, h: 20 });

  try {
    target.x = () => leftOf(reference, target, 8);
    target.y = () => above(reference, target, 6);
    assert.equal(target.x(), 162);
    assert.equal(target.y(), 154);
    assert.equal(rightOf(reference, 8), 288);
    assert.equal(below(reference, 6), 226);
    assert.equal(insideLeft(reference, 7), 207);
    assert.equal(insideRight(reference, target, 6), 244);
    assert.equal(insideTop(reference, 5), 185);
    assert.equal(insideBottom(reference, target, 4), 196);

    reference.x = 250;
    reference.y = 200;
    target.w = 40;
    target.h = 10;
    assert.equal(target.x(), 202);
    assert.equal(target.y(), 184);
  } finally {
    cleanup(reference, target);
  }
});

test('component layout methods mutate and return the current component', () => {
  const reference = new Box({
    x: 200,
    y: 180,
    w: 80,
    h: 40,
  });
  const target = new Box({ w: 30, h: 20 });

  try {
    assert.equal(
      target.below(reference, () => reference.x() / 20),
      target,
    );
    assert.equal(target.y(), 230);
    reference.x = 300;
    assert.equal(target.y(), 235);

    assert.equal(target.leftOf(reference, 8), target);
    assert.equal(target.x(), 262);
    target.w = 40;
    assert.equal(target.x(), 252);

    assert.equal(target.rightOf(reference, 8), target);
    assert.equal(target.x(), 388);

    assert.equal(target.above(reference, 6), target);
    assert.equal(target.y(), 154);
    target.h = 40;
    assert.equal(target.y(), 134);
    reference.h = 60;
    assert.equal(target.y(), 134);

    assert.equal(target.insideRight(reference, 5), target);
    assert.equal(target.x(), 335);
    target.w = 20;
    assert.equal(target.x(), 355);

    assert.equal(target.insideBottom(reference, 7), target);
    assert.equal(target.y(), 193);
    target.h = 10;
    assert.equal(target.y(), 223);

    assert.equal(
      target
        .insideLeft(reference, 9)
        .insideTop(reference, 11),
      target,
    );
    assert.equal(target.x(), 309);
    assert.equal(target.y(), 191);
    reference.y = 190;
    assert.equal(target.y(), 201);
    reference.y = 180;

    assert.equal(target.centerInX(reference), target);
    assert.equal(target.x(), 330);
    assert.equal(target.centerInY(reference), target);
    assert.equal(target.y(), 205);

    reference.x = 100;
    reference.y = 50;
    reference.w = 200;
    reference.h = 100;
    target.w = 50;
    target.h = 30;
    assert.equal(target.x(), 175);
    assert.equal(target.y(), 85);
  } finally {
    cleanup(reference, target);
  }
});

test('component style methods return the receiver and support conditions', () => {
  const box = new Box({
    active: false,
    radius: 2,
    w: 40,
  });
  const styleBase = new Style({ radius: 4 });
  const styleActive = new Style({
    radius: 8,
    x: (self) => self.w() + 100,
  });
  const styleNormal = new Style({
    radius: 5,
    x: (self) => self.w() + 10,
  });

  try {
    const result = box
      .setStyle(styleBase)
      .setStyleWhen(
        (self) => self.active(),
        styleActive,
        styleNormal,
      );
    assert.equal(result, box);
    assert.equal(box.radius(), 5);
    assert.equal(box.x(), 50);

    box.active = true;
    assert.equal(box.radius(), 8);
    assert.equal(box.x(), 140);

    box.w = 60;
    assert.equal(box.x(), 160);
    box.active = false;
    assert.equal(box.radius(), 5);
    assert.equal(box.x(), 70);

    const second = new Box({ radius: 2 });
    try {
      assert.equal(
        second.setStyleWhen(
          () => true,
          new Style({ radius: 9 }),
        ),
        second,
      );
      assert.equal(second.radius(), 9);
    } finally {
      cleanup(second);
    }
  } finally {
    cleanup(box);
  }
});

test('animate updates formulas immediately and queues transform transitions', () => {
  const box = new Box({
    x: 10,
    y: 20,
    rotation: 0,
    background: '#ffffff',
  });

  try {
    const result = box.animate(
      {
        x: () => 120,
        y: () => 80,
        rotation: () => 45,
        background: '#123456',
      },
      {
        duration: 1000,
        easing: 'ease-in-out',
      },
    );
    assert.equal(result, box);
    assert.equal(box.x(), 120);
    assert.equal(box.y(), 80);
    assert.equal(box.rotation(), 45);
    assert.equal(box.background(), '#123456');
    assert.deepEqual(
      consumeAnimationRequests(box).map(({ keys, duration, easing }) => ({
        keys,
        duration,
        easing,
      })),
      [
        {
          keys: ['x', 'y', 'rotation'],
          duration: 1000,
          easing: 'ease-in-out',
        },
      ],
    );

    box.animate({ background: '#abcdef' }, { duration: 0 });
    assert.equal(box.background(), '#abcdef');
    assert.deepEqual(consumeAnimationRequests(box), []);

    assert.throws(
      () => box.animate(null),
      /Style instance or a plain object/,
    );
    assert.throws(() => box.animate({ x: 10 }, null), /plain object/);
    assert.throws(
      () => box.animate({ x: 10 }, { duration: -1 }),
      /nonnegative/,
    );
    assert.throws(
      () => box.animate({ x: 10 }, { duration: Number.NaN }),
      /finite/,
    );
    assert.throws(
      () => box.animate({ x: 10 }, { easing: '' }),
      /non-empty string/,
    );
    assert.equal(box.x(), 120);
    assert.deepEqual(consumeAnimationRequests(box), []);

    assert.throws(
      () => new Style({ animate: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => setDefaults({ animate: () => 0 }),
      /reserved/,
    );
  } finally {
    cleanup(box);
  }
});

test('getBounds returns the rotated outer box around the global pivot', () => {
  const anchor = new Box({ x: 0, y: 0 });
  const box = new Box({
    x: 100,
    y: 50,
    w: 40,
    h: 20,
    rotation: 90,
  });

  try {
    assert.deepEqual(getBounds(box), {
      x: 110,
      y: 40,
      w: 20,
      h: 40,
    });

    box.rotationOriginX = () => anchor.x();
    box.rotationOriginY = () => anchor.y();
    const bounds = getBounds(box);
    assert.ok(Math.abs(bounds.x + 70) < 1e-9);
    assert.ok(Math.abs(bounds.y - 100) < 1e-9);
    assert.ok(Math.abs(bounds.w - 20) < 1e-9);
    assert.ok(Math.abs(bounds.h - 40) < 1e-9);
    anchor.x = 10;
    assert.ok(Math.abs(getBounds(box).x + 60) < 1e-9);

    box.rotation = 0;
    assert.deepEqual(getBounds(box), {
      x: 100,
      y: 50,
      w: 40,
      h: 20,
    });
  } finally {
    cleanup(anchor, box);
  }
});

test('copied components inherit chain methods and use their own geometry', () => {
  const reference = new Box({
    x: 100,
    y: 80,
    w: 240,
    h: 120,
  });
  const source = new Box({ w: 30, h: 20 })
    .insideRight(reference, 5)
    .insideBottom(reference, 4);
  const copy = source.copy();
  const mirror = source.copyMirror();

  try {
    assert.equal(source.x(), 305);
    assert.equal(source.y(), 176);

    copy.w = 50;
    copy.h = 30;
    assert.equal(copy.x(), 285);
    assert.equal(copy.y(), 166);
    assert.equal(source.x(), 305);
    assert.equal(source.y(), 176);

    assert.equal(mirror.insideRight(reference, 5), mirror);
    mirror.w = 60;
    assert.equal(mirror.x(), 275);
    assert.equal(source.x(), 305);
  } finally {
    cleanup(mirror, copy, source, reference);
  }
});

test('installed component methods are validated and reserved', () => {
  assert.throws(
    () => installComponentMethods(null),
    /expects a plain object/,
  );
  assert.throws(
    () => installComponentMethods({ probeMethod: 1 }),
    /must be a function/,
  );
  assert.throws(
    () => installComponentMethods({ destroy() {} }),
    /already exists/,
  );
  assert.throws(
    () => installComponentMethods({
      probeMethodGood() {},
      probeMethodBad: true,
    }),
    /must be a function/,
  );
  assert.equal('probeMethodGood' in Component.prototype, false);

  installComponentMethods({
    probeMethod(multiplier) {
      this.x = (self) => self.w() * multiplier;
      return this;
    },
  });
  const box = new Box({ w: 10 });

  try {
    assert.equal(box.probeMethod(3), box);
    assert.equal(box.x(), 30);
    assert.throws(
      () => new Box({ below: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => {
        box.below = 0;
      },
      /reserved/,
    );
    assert.throws(
      () => Object.defineProperty(box, 'setStyle', { value: 0 }),
      /reserved/,
    );
    assert.equal(typeof box.below, 'function');
    assert.equal(typeof box.setStyle, 'function');
    assert.throws(
      () => installComponentMethods({ probeMethod() {} }),
      /already exists/,
    );
    assert.throws(
      () => new Style({ probeMethod: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => new Style({ below: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => new Style({ setStyle: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => setDefaults({ setStyle: () => 0 }),
      /reserved/,
    );
    assert.throws(
      () => setDefaults({ below: () => 0 }),
      /reserved/,
    );
  } finally {
    cleanup(box);
  }
});

test('edge helpers anchor offsets and span derives nonnegative sizes', () => {
  const header = new Box({ x: 10, y: 20, w: 300, h: 40 });
  const footer = new Box({ x: 30, y: 200, w: 200, h: 50 });
  const panel = new Box();
  const top = () => topEdge(header, 10);
  const bottom = () => bottomEdge(footer, -15);
  const left = () => leftEdge(footer, 5);
  const right = () => rightEdge(header, -10);

  try {
    assert.equal(topEdge(header, -2), 18);
    assert.equal(bottomEdge(header, 6), 66);
    assert.equal(leftEdge(footer, -4), 26);
    assert.equal(rightEdge(header, 3), 313);

    panel.y = top;
    panel.h = span(top, bottom);
    panel.x = left;
    panel.w = span(left, right);
    assert.equal(panel.y(), 30);
    assert.equal(panel.h(), 205);
    assert.equal(panel.x(), 35);
    assert.equal(panel.w(), 265);

    footer.y = 240;
    footer.x = 340;
    assert.equal(panel.h(), 245);
    assert.equal(panel.w(), 0);

    header.y = 260;
    assert.equal(panel.h(), 5);
    header.y = 270;
    assert.equal(panel.h(), 0);
    assert.throws(() => span(1, 2), /update functions/);
  } finally {
    cleanup(header, footer, panel);
  }
});

test('setStackX and setStackY install reactive global-coordinate positions', () => {
  const origin = new Box({ x: 10, y: 20 });
  origin.gap = 6;
  const a = new Box({ w: 30, h: 20 });
  const b = new Box({ w: 40, h: 10 });
  const c = new Box({ w: 20, h: 30 });
  const d = new Box({ w: 40, h: 15 });

  try {
    const row = setStackX([a, b], {
      x: () => origin.x(),
      y: () => origin.y(),
      gap: () => origin.gap(),
    });

    assert.ok(row instanceof Style);
    assert.deepEqual(Object.keys(row).sort(), ['h', 'w', 'x', 'y']);
    assert.equal(runtime.components.has(row), false);
    assert.equal(row.x(), 10);
    assert.equal(row.y(), 20);
    assert.equal(row.w(), 76);
    assert.equal(row.h(), 20);
    assert.equal(a.x(), 10);
    assert.equal(a.y(), 20);
    assert.equal(b.x(), 46);
    assert.equal(b.y(), 20);

    origin.x = 14;
    origin.gap = 8;
    assert.equal(row.x(), 14);
    assert.equal(a.x(), 14);
    assert.equal(b.x(), 52);
    assert.equal(row.w(), 78);

    a.w = 50;
    assert.equal(b.x(), 72);
    assert.equal(row.w(), 98);

    const column = setStackY([c, d], {
      x: () => origin.x() + 5,
      y: () => origin.y() + 30,
      gap: 4,
      align: 'end',
    });

    assert.equal(column.x(), 19);
    assert.equal(column.y(), 50);
    assert.equal(column.w(), 40);
    assert.equal(column.h(), 49);
    assert.equal(c.x(), 39);
    assert.equal(c.y(), 50);
    assert.equal(d.x(), 19);
    assert.equal(d.y(), 84);
  } finally {
    cleanup(origin, a, b, c, d);
  }
});

test('stack gaps, alignment and hidden members stay dynamic', () => {
  const state = new Box();
  state.gapFirst = 4;
  state.gapSecond = 8;
  state.alignment = 'start';
  const a = new Box({ w: 20, h: 10 });
  const b = new Box({ w: 30, h: 20 });
  const c = new Box({ w: 40, h: 30, visible: false });

  try {
    const group = setStackX([a, b, c], {
      x: 50,
      y: 100,
      gap: 99,
      gaps: [
        () => state.gapFirst(),
        () => state.gapSecond(),
      ],
      align: () => state.alignment(),
    });

    assert.equal(a.x(), 50);
    assert.equal(b.x(), 74);
    assert.equal(a.y(), 100);
    assert.equal(b.y(), 100);
    assert.equal(group.w(), 54);
    assert.equal(group.h(), 20);

    state.alignment = 'center';
    assert.equal(a.y(), 105);
    assert.equal(b.y(), 100);
    state.alignment = 'end';
    assert.equal(a.y(), 110);
    assert.equal(b.y(), 100);
    state.gapFirst = 10;
    assert.equal(b.x(), 80);
    assert.equal(group.w(), 60);

    c.visible = true;
    assert.equal(c.x(), 118);
    assert.equal(c.y(), 100);
    assert.equal(a.y(), 120);
    assert.equal(b.y(), 110);
    assert.equal(group.w(), 108);
    assert.equal(group.h(), 30);

    b.visible = false;
    assert.equal(c.x(), 80);
    assert.equal(group.w(), 70);
    assert.equal(group.h(), 30);
  } finally {
    cleanup(state, a, b, c);
  }
});

test('stack frame wraps real content and padding without owning members', () => {
  const frame = new Box({ x: 100, y: 200, w: 0, h: 0 });
  const metrics = new Box();
  metrics.left = 10;
  metrics.top = 8;
  metrics.right = 12;
  metrics.bottom = 6;
  const a = new Box({ w: 80, h: 20 });
  const b = new Box({ w: 40, h: 15 });

  try {
    const content = setStackY([a, b], {
      frame,
      padding: {
        left: () => metrics.left(),
        top: () => metrics.top(),
        right: () => metrics.right(),
        bottom: () => metrics.bottom(),
      },
      gap: 5,
      align: 'center',
    });

    assert.ok(content instanceof Style);
    assert.equal(content.x(), 110);
    assert.equal(content.y(), 208);
    assert.equal(content.w(), 80);
    assert.equal(content.h(), 40);
    assert.equal(a.x(), 110);
    assert.equal(a.y(), 208);
    assert.equal(b.x(), 130);
    assert.equal(b.y(), 233);
    assert.equal(frame.w(), 102);
    assert.equal(frame.h(), 54);

    metrics.left = 20;
    frame.x = 50;
    a.w = 100;
    assert.equal(content.x(), 70);
    assert.equal(a.x(), 70);
    assert.equal(b.x(), 100);
    assert.equal(frame.w(), 132);

    frame.destroy();
    assert.equal(runtime.components.has(a), true);
    assert.equal(runtime.components.has(b), true);
  } finally {
    cleanup(frame, metrics, a, b);
  }
});

test('stack groups can nest and later calls replace member positions', () => {
  const anchor = new Box({ x: 100, y: 50 });
  const a = new Box({ x: 999, y: 888, w: 60, h: 20 });
  const b = new Box({ w: 30, h: 30 });
  const c = new Box({ x: -1, y: -2, w: 50, h: 10 });

  try {
    const inner = setStackY([a, b], {
      x: 0,
      y: 0,
      gap: 4,
      align: 'center',
    });
    const outer = setStackX([inner, c], {
      x: () => anchor.x(),
      y: () => anchor.y(),
      gap: 10,
      align: 'center',
    });

    assert.ok(inner instanceof Style);
    assert.ok(outer instanceof Style);
    assert.equal(inner.x(), 100);
    assert.equal(inner.y(), 50);
    assert.equal(inner.w(), 60);
    assert.equal(inner.h(), 54);
    assert.equal(a.x(), 100);
    assert.equal(a.y(), 50);
    assert.equal(b.x(), 115);
    assert.equal(b.y(), 74);
    assert.equal(c.x(), 170);
    assert.equal(c.y(), 72);
    assert.equal(outer.w(), 120);
    assert.equal(outer.h(), 54);

    anchor.x = 140;
    assert.equal(inner.x(), 140);
    assert.equal(a.x(), 140);
    assert.equal(b.x(), 155);
    assert.equal(c.x(), 210);

    const replacement = setStackX([a, b], {
      x: 500,
      y: 600,
      gap: 2,
    });
    assert.equal(replacement.x(), 500);
    assert.equal(a.x(), 500);
    assert.equal(a.y(), 600);
    assert.equal(b.x(), 562);
    assert.equal(b.y(), 600);
    a.w = 70;
    assert.equal(b.x(), 572);
  } finally {
    cleanup(anchor, a, b, c);
  }
});

test('setStackX and setStackY validate inputs before writing positions', () => {
  const a = new Box({ x: 7, y: 8, w: 10, h: 10 });
  const frame = new Box({ w: 33, h: 44 });

  try {
    assert.throws(() => setStackX('items'), /items must be an array/);
    assert.throws(
      () => setStackX(null),
      /items must be an array/,
    );
    assert.throws(
      () => setStackX([a], null),
      /options must be a plain object/,
    );
    assert.throws(
      () => setStackX([{}]),
      /item 0 must provide x\(\), y\(\), w\(\), and h\(\)/,
    );
    assert.throws(() => setStackX([a, a]), /item 1 is duplicated/);
    assert.throws(
      () => setStackX([a], { frame: {} }),
      /frame must provide/,
    );
    assert.throws(
      () => setStackX([a], { frame: a }),
      /frame cannot also be one of its items/,
    );
    assert.throws(
      () => setStackX([a], { x: Number.POSITIVE_INFINITY }),
      /stack x must be a finite number/,
    );
    assert.throws(
      () => setStackX([a], { y: '1' }),
      /stack y must be a finite number/,
    );
    assert.throws(
      () => setStackX([a], { gap: -1 }),
      /stack gap must be nonnegative/,
    );
    assert.throws(
      () => setStackX([a], { gaps: [0, -2] }),
      /stack gaps\[1\] must be nonnegative/,
    );
    assert.throws(
      () => setStackX([a], { gaps: 'wide' }),
      /gaps must be an array or an update function/,
    );
    assert.throws(
      () => setStackX([a], { align: 'middle' }),
      /align must be "start", "center", or "end"/,
    );
    assert.throws(
      () => setStackX([a], { padding: -1 }),
      /padding must be nonnegative/,
    );
    assert.throws(
      () => setStackX([a], { padding: { top: '8' } }),
      /padding\.top must be a finite number/,
    );
    assert.throws(
      () => setStackX([a], { frame, padding: [] }),
      /padding must be a number/,
    );

    assert.equal(a.x(), 7);
    assert.equal(a.y(), 8);
    assert.equal(frame.w(), 33);
    assert.equal(frame.h(), 44);
  } finally {
    cleanup(a, frame);
  }

  const first = new Box({ w: 10, h: 10 });
  const second = new Box({ w: 10, h: 10 });
  const aligned = new Box({ w: 10, h: 10 });
  const gapped = new Box({ w: 10, h: 10 });
  const trailing = new Box({ w: 10, h: 10 });

  try {
    setStackX([aligned], { align: () => 'middle' });
    assert.throws(() => aligned.y(), /align must resolve/);

    setStackX([first, second], { gap: () => -1 });
    assert.throws(() => second.x(), /gap 0 must be nonnegative/);

    setStackX([gapped, trailing], { gaps: () => 'wide' });
    assert.throws(() => trailing.x(), /must return an array/);
  } finally {
    cleanup(
      first,
      second,
      aligned,
      gapped,
      trailing,
    );
  }
});

test('Text wraps to fixed and maximum widths', () => {
  const text = new Text({
    text: '一二三四五六七八',
    fontSize: 10,
    lineHeight: 1.5,
  });
  const label = new Text({
    text: '一二三四五六七八',
    w: 35,
    fontSize: 10,
    lineHeight: 1.5,
  });

  try {
    assert.equal(text.w(), 80);
    assert.equal(text.h(), 15);
    text.maxWidth = 35;
    assert.equal(text.w(), 35);
    assert.equal(text.h(), 45);
    text.maxWidth = null;
    text.w = 20;
    assert.equal(text.h(), 60);

    assert.equal(label.w(), 35);
    assert.equal(label.h(), 45);
    label.w = 20;
    assert.equal(label.h(), 60);
    label.w = 80;
    assert.equal(label.h(), 15);
  } finally {
    cleanup(text, label);
  }
});

test('Text keeps explicit newlines and can opt out of wrapping', () => {
  const text = new Text({
    text: '一二\n三四',
    maxWidth: 10,
    fontSize: 10,
    lineHeight: 1.5,
  });

  try {
    assert.equal(text.w(), 10);
    assert.equal(text.h(), 60);
    text.whiteSpace = 'pre';
    assert.equal(text.h(), 30);
  } finally {
    cleanup(text);
  }
});

test('InlineText is one leaf component with dynamic rich text measurements', () => {
  const before = runtime.components.size;
  const plain = new Text({
    text: '<strong>abc</strong>',
    fontSize: 10,
    lineHeight: 1.5,
    maxWidth: 200,
  });
  const rich = new InlineText({
    text: '<strong>abc</strong>',
    fontSize: 10,
    lineHeight: 1.5,
    maxWidth: 200,
  });
  const richWithBreak = new InlineText({
    text: 'ab<br>cd',
    fontSize: 10,
    lineHeight: 1.5,
  });

  try {
    assert.equal(runtime.components.size, before + 3);
    assert.ok(rich instanceof Text);
    assert.equal(getInternal(rich).renderKind, 'richText');
    assert.equal(typeof rich.text, 'function');
    assert.ok(rich.w() < plain.w());
    assert.equal(rich.h(), 15);
    assert.equal(richWithBreak.w(), 12);
    assert.equal(richWithBreak.h(), 30);

    rich.text = '<strong>abcdefghij</strong>';
    assert.ok(rich.w() > 35);
    rich.maxWidth = 35;
    assert.equal(rich.w(), 35);
    assert.equal(rich.h(), 30);
    rich.w = 20;
    assert.equal(rich.h(), 60);
    rich.maxWidth = null;
    rich.w = 100;
    assert.equal(rich.w(), 100);
  } finally {
    cleanup(plain, rich, richWithBreak);
  }
});

test('Svg is one leaf component with update-function geometry and source', () => {
  const before = runtime.components.size;
  const state = new Box({
    markup: '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>',
  });
  const icon = new Svg({
    svg: () => state.markup(),
    x: () => state.x() + 4,
    y: 12,
    w: 24,
    h: 18,
  });

  try {
    assert.equal(runtime.components.size, before + 2);
    assert.equal(getInternal(icon).renderKind, 'svg');
    assert.equal(icon.x(), 4);
    assert.equal(icon.w(), 24);
    assert.equal(icon.h(), 18);
    assert.equal(typeof icon.svg, 'function');
    assert.match(icon.svg(), /viewBox="0 0 24 24"/);

    state.x = 20;
    state.markup = '<svg viewBox="0 0 16 16"></svg>';
    assert.equal(icon.x(), 24);
    assert.equal(icon.svg(), '<svg viewBox="0 0 16 16"></svg>');
  } finally {
    cleanup(icon, state);
  }
});

test('RichText applies standard library defaults while preserving update functions', () => {
  const rich = new RichText('<code>const x = 1;</code>', {
    maxWidth: 140,
  });

  try {
    assert.ok(rich instanceof InlineText);
    assert.equal(getInternal(rich).renderKind, 'richText');
    assert.equal(rich.color(), '#122033');
    assert.equal(rich.fontSize(), 14);
    assert.equal(rich.lineHeight(), 1.4);
    assert.equal(rich.pointerEvents(), 'auto');
    assert.equal(rich.zIndex(), 4);
    assert.equal(typeof rich.text, 'function');
    assert.ok(rich.w() <= 140);

    rich.text = '<strong>dynamic</strong>';
    assert.equal(rich.text(), '<strong>dynamic</strong>');
  } finally {
    cleanup(rich);
  }
});

test('NativeList is one leaf component with native ordered-list semantics', () => {
  const before = runtime.components.size;
  const stateList = new Box({
    entries: ['第一项', '第二项'],
  });
  const list = new NativeList({
    items: () => stateList.entries(),
    ordered: true,
    start: 3,
    reversed: true,
    maxWidth: 120,
    fontSize: 14,
    lineHeight: 1.5,
  });

  try {
    assert.equal(runtime.components.size, before + 2);
    assert.ok(list instanceof Native);
    assert.equal(getInternal(list).renderKind, 'nativeList');
    assert.equal(typeof list.items, 'function');
    assert.deepEqual(list.items(), ['第一项', '第二项']);
    assert.equal(list.ordered(), true);
    assert.equal(list.start(), 3);
    assert.equal(list.reversed(), true);
    assert.ok(list.w() <= 120);
    const heightTwo = list.h();
    assert.ok(heightTwo > 0);

    stateList.entries = ['一', '二', '三', '四'];
    assert.deepEqual(list.items(), ['一', '二', '三', '四']);
    assert.ok(list.h() > heightTwo);

    const copy = list.copy();
    assert.equal(copy.items().length, 4);
    assert.equal(copy.ordered(), true);
    assert.equal(copy.start(), 3);
    assert.equal(copy.reversed(), true);
    list.destroy();
    assert.equal(runtime.components.has(copy), true);
    copy.destroy();

    assert.throws(
      () => list.setText('ignored'),
      /controlled by its items property/,
    );
  } finally {
    cleanup(list, stateList);
  }
});

test('List applies standard library defaults to NativeList', () => {
  const list = new List(['甲', '乙'], {
    ordered: true,
    maxWidth: 160,
  });

  try {
    assert.ok(list instanceof NativeList);
    assert.equal(list.color(), '#122033');
    assert.equal(list.fontSize(), 14);
    assert.equal(list.lineHeight(), 1.4);
    assert.equal(list.indent(), 24);
    assert.equal(list.selectable(), true);
    assert.equal(list.pointerEvents(), 'auto');
    assert.equal(list.zIndex(), 4);
    assert.equal(list.ordered(), true);
    assert.ok(list.w() <= 160);

    list.items = ['丙', '丁', '戊'];
    assert.deepEqual(list.items(), ['丙', '丁', '戊']);
    assert.ok(list.h() > 0);
  } finally {
    cleanup(list);
  }
});

test('Component classes can compose independent components with create', () => {
  class Pair extends Component {
    constructor() {
      super();
      this.left = this.create(Box, { w: 30, x: 10 });
      this.right = this.create(Box, {
        x: () => rightOf(this.left, 5),
      });
    }
  }

  const pair = new Pair();
  try {
    assert.equal(pair.right.x(), 45);
    pair.left.w = 40;
    assert.equal(pair.right.x(), 55);
    pair.destroy();
    assert.equal(runtime.components.has(pair.left), false);
    assert.equal(runtime.components.has(pair.right), false);
  } finally {
    cleanup(pair);
  }
});

test('create and setDefaults explain ownership and later direct creations', () => {
  class Sample extends Component {
    constructor() {
      super();
      this.before = this.create(Text, { text: 'before' });
      this.setDefaults({
        fontFamily: 'Local Sans',
        lineHeight: 1.25,
        x: 12,
        color: '#123456',
      });
      this.label = this.create(Text, {
        text: 'after',
        color: '#abcdef',
      });
      this.box = this.create(Box);
      this.mirror = this.create(() => this.label.copyMirror());
    }
  }

  const sample = new Sample();
  try {
    assert.equal(sample.before.fontFamily().startsWith('"Segoe UI'), true);
    assert.equal(sample.before.x(), 0);
    assert.equal(sample.label.fontFamily(), 'Local Sans');
    assert.equal(sample.label.x(), 12);
    assert.equal(sample.label.color(), '#abcdef');
    assert.equal(sample.box.x(), 12);
    assert.equal(sample.mirror.x(), 12);
    sample.destroy();
    assert.equal(runtime.components.has(sample.label), false);
    assert.equal(runtime.components.has(sample.box), false);
  } finally {
    cleanup(sample);
  }
});

test('global setDefaults layers below local and explicit defaults', () => {
  const before = new Box();
  let box;
  let text;
  let label;
  let themedButton;
  let explicitButton;
  let owner;

  try {
    setDefaults({
      x: 7,
      color: '#123456',
      fontFamily: 'Global Sans',
      fontSize: 13,
      background: '#abcdef',
      radius: 5,
    });

    const raw = new Component();
    box = new Box({ x: 40 });
    text = new Text();
    label = new Text();
    themedButton = new Button({ text: '默认按钮' });
    explicitButton = new Button({
      text: '显式按钮',
      background: '#ff0000',
      fontSize: 20,
    });

    class Owner extends Component {
      constructor() {
        super();
        this.setDefaults({
          color: '#fedcba',
          radius: 12,
        });
        this.child = this.create(Text);
        this.explicit = this.create(Text, { color: '#000000' });
      }
    }
    owner = new Owner();

    try {
      assert.equal(before.x(), 0);
      assert.equal(before.background(), '#ffffff');
      assert.equal(raw.x(), 7);
      assert.equal(raw.color(), '#123456');
      assert.equal(box.x(), 40);
      assert.equal(box.background(), '#abcdef');
      assert.equal(box.radius(), 5);
      assert.equal(text.fontFamily(), 'Global Sans');
      assert.equal(text.fontSize(), 13);
      assert.equal(label.color(), '#123456');
      assert.equal(label.fontFamily(), 'Global Sans');
      assert.equal(themedButton.box.background(), '#abcdef');
      assert.equal(themedButton.box.color(), '#123456');
      assert.equal(themedButton.label.color(), '#123456');
      assert.equal(themedButton.label.fontFamily(), 'Global Sans');
      assert.equal(explicitButton.box.background(), '#ff0000');
      assert.equal(explicitButton.label.fontSize(), 20);
      assert.equal(owner.child.color(), '#fedcba');
      assert.equal(owner.child.radius(), 12);
      assert.equal(owner.explicit.color(), '#000000');
    } finally {
      raw.destroy();
    }
  } finally {
    setDefaults({});
    cleanup(
      before,
      box,
      text,
      label,
      themedButton,
      explicitButton,
      owner,
    );
  }
});

test('global setDefaults validates keys and can be cleared', () => {
  assert.throws(() => setDefaults(null), /expects a plain object/);
  assert.throws(
    () => setDefaults({ destroy: true }),
    /Default property "destroy" is reserved/,
  );

  try {
    setDefaults({ radius: 18 });
    const rounded = new Box();
    assert.equal(rounded.radius(), 18);
    rounded.destroy();

    setDefaults({});
    const plain = new Box();
    assert.equal(plain.radius(), 0);
    plain.destroy();
  } finally {
    setDefaults({});
  }
});

test('per-side border properties are ordinary component update functions', () => {
  const state = new Box({
    visible: false,
    mode: 'override',
  });
  const box = new Box({
    borderWidth: 2,
    borderColor: '#111827',
    borderBottomWidth: () =>
      state.mode() === 'override' ? 4 : undefined,
    borderBottomColor: '#dc2626',
    borderLeftWidth: 0,
  });

  try {
    assert.equal(box.borderWidth(), 2);
    assert.equal(box.borderBottomWidth(), 4);
    assert.equal(box.borderBottomColor(), '#dc2626');
    assert.equal(box.borderLeftWidth(), 0);

    state.mode = 'fallback';
    assert.equal(box.borderBottomWidth(), undefined);

    state.mode = 'override';
    assert.equal(box.borderBottomWidth(), 4);

    box.borderBottomWidth = () => 6;
    assert.equal(box.borderBottomWidth(), 6);
  } finally {
    cleanup(state, box);
  }
});

test('Style applies reusable update functions to independent components', () => {
  class StatusStyle extends Style {
    background = function () {
      return this.active() ? '#123456' : '#ffffff';
    };

    borderColor = () => '#30a0ff';
    borderWidth = 2;
  }

  const style = new StatusStyle();
  const first = new Box({ active: false, radius: 8 });
  const second = new Box({ active: true, radius: 2 });

  try {
    assert.equal(setStyle(first, style), first);
    setStyle(second, style);

    assert.equal(runtime.components.has(style), false);
    assert.equal(first.background(), '#ffffff');
    assert.equal(second.background(), '#123456');
    assert.equal(first.borderColor(), '#30a0ff');
    assert.equal(second.borderWidth(), 2);
    assert.equal(first.radius(), 8);
    assert.equal(second.radius(), 2);

    first.active = true;
    assert.equal(first.background(), '#123456');
  } finally {
    cleanup(first, second);
  }
});

test('setStyle applies one Style to a batch of components and styles', () => {
  const style = new Style({
    background: function () {
      return this.active() ? '#123456' : '#ffffff';
    },
    borderWidth: 2,
  });
  const first = new Box({ active: false });
  const second = new Box({ active: true });
  const derived = new Style({ padding: 8 });
  const targets = [first, derived, second];

  try {
    assert.equal(setStyle(targets, style), targets);
    assert.equal(first.background(), '#ffffff');
    assert.equal(second.background(), '#123456');
    assert.equal(first.borderWidth(), 2);
    assert.equal(second.borderWidth(), 2);
    assert.equal(derived.background, style.background);
    assert.equal(derived.borderWidth, 2);
    assert.equal(derived.padding, 8);

    second.active = false;
    assert.equal(second.background(), '#ffffff');
    assert.equal(first.background(), '#ffffff');
  } finally {
    cleanup(first, second);
  }
});

test('setStyle applies plain objects to components and styles', () => {
  const first = new Box({ active: false, radius: 12 });
  const second = new Box({ active: true });
  const derived = new Style({ padding: 8 });
  const source = {
    background: function () {
      return this.active() ? '#123456' : '#ffffff';
    },
    radius: 6,
    color: undefined,
  };
  const targets = [first, derived, second];

  try {
    assert.equal(setStyle(targets, source), targets);
    assert.equal(first.background(), '#ffffff');
    assert.equal(second.background(), '#123456');
    assert.equal(first.radius(), 6);
    assert.equal(second.radius(), 6);
    assert.equal(derived.background, source.background);
    assert.equal(derived.radius, 6);
    assert.equal(derived.padding, 8);
    assert.equal('color' in derived, false);

    second.active = false;
    assert.equal(second.background(), '#ffffff');
    assert.equal(first.background(), '#ffffff');
  } finally {
    cleanup(first, second);
  }
});

test('Style and setStyle validate entries before changing a component', () => {
  assert.throws(() => new Style(null), /plain object/);
  assert.throws(() => new Style({ destroy: () => {} }), /reserved/);
  assert.throws(() => new Style({ onClick: () => {} }), /event handler/);

  const box = new Box({ radius: 12 });
  const second = new Box({ radius: 12 });
  const style = new Style({ radius: 4 });
  style.destroy = () => {};

  try {
    assert.throws(() => setStyle(box, style), /reserved/);
    assert.equal(box.radius(), 12);
    assert.throws(
      () => setStyle(box, { radius: 0, onClick: () => {} }),
      /event handler/,
    );
    assert.equal(box.radius(), 12);
    assert.throws(() => setStyle(box, null), /plain object/);
    assert.throws(() => setStyle(box, []), /plain object/);
    assert.throws(() => setStyle({}, new Style()), /Component/);
    assert.throws(
      () => setStyle([box, second, {}], new Style({ radius: 4 })),
      /Component/,
    );
    assert.equal(box.radius(), 12);
    assert.equal(second.radius(), 12);
    assert.throws(
      () => setStyle([box, [second]], new Style({ radius: 4 })),
      /one-level target array/,
    );
    assert.equal(box.radius(), 12);
    assert.equal(second.radius(), 12);
  } finally {
    cleanup(box, second);
  }

  assert.throws(
    () => setStyle(box, new Style({ radius: 0 })),
    /destroyed component/,
  );
});

test('setStyle copies one Style instance into another', () => {
  const base = new Style({
    background: '#ffffff',
    color: '#334155',
    radius: 6,
  });
  const active = new Style({
    background: function () {
      return this.hovered() ? '#eef6ff' : '#ffffff';
    },
    borderWidth: 1,
  });
  const derived = new Style({
    color: '#111827',
    padding: 8,
  });

  assert.equal(setStyle(derived, base), derived);
  assert.equal(setStyle(derived, active), derived);
  assert.equal(derived.background, active.background);
  assert.equal(derived.color, '#334155');
  assert.equal(derived.radius, 6);
  assert.equal(derived.borderWidth, 1);
  assert.equal(derived.padding, 8);

  const box = new Box({ hovered: true });
  try {
    setStyle(box, derived);
    assert.equal(box.background(), '#eef6ff');
    assert.equal(box.color(), '#334155');
    assert.equal(box.radius(), 6);
    assert.equal(box.borderWidth(), 1);
    assert.equal(box.padding(), 8);
  } finally {
    cleanup(box);
  }
});

test('setStyle validates a Style-to-Style copy before changing the target', () => {
  const invalid = new Style({ radius: 2, color: '#000000' });
  invalid.destroy = () => {};
  const target = new Style({ radius: 10, borderWidth: 1 });

  assert.throws(() => setStyle(target, invalid), /reserved/);
  assert.equal(target.radius, 10);
  assert.equal(target.borderWidth, 1);
  assert.equal('color' in target, false);
  assert.equal(setStyle(target, { radius: 0, color: '#ffffff' }), target);
  assert.equal(target.radius, 0);
  assert.equal(target.color, '#ffffff');
  assert.throws(() => setStyle({}, new Style()), /Component/);
});

test('setStyleWhen overrides existing properties only while the condition holds', () => {
  const box = new Box({
    x: 5,
    w: 40,
    radius: 2,
    color: '#000000',
  });
  box.y = () => box.x() + 10;
  box.active = false;

  const whenTrue = new Style({
    x: (self) => self.w() + 100,
    radius: 8,
  });

  try {
    assert.equal(
      setStyleWhen(box, (self) => self.active(), whenTrue),
      box,
    );
    assert.equal(box.x(), 5);
    assert.equal(box.y(), 15);
    assert.equal(box.radius(), 2);
    assert.equal(box.color(), '#000000');

    box.active = true;
    assert.equal(box.x(), 140);
    assert.equal(box.y(), 150);
    assert.equal(box.radius(), 8);
    assert.equal(box.color(), '#000000');

    box.w = 60;
    assert.equal(box.x(), 160);
    assert.equal(box.y(), 170);

    box.active = false;
    assert.equal(box.x(), 5);
    assert.equal(box.y(), 15);
    assert.equal(box.radius(), 2);
    assert.equal(box.color(), '#000000');
  } finally {
    cleanup(box);
  }
});

test('setStyleWhen applies batch styles with each target as receiver', () => {
  const previousWidth = viewport.w;
  const first = new Box({ w: 40, radius: 2, color: '#000000' });
  const second = new Box({ w: 60, radius: 6, color: '#111111' });
  const derived = new Style({ radius: 1 });
  const copied = new Box({ w: 20 });
  const style = new Style({
    x: function () {
      return this.w() + 100;
    },
    radius: 9,
  });
  const styleNormal = new Style({
    radius: 5,
    color: '#334155',
  });
  const targets = [first, derived, second];

  try {
    viewport.w = 800;
    assert.equal(
      setStyleWhen(targets, isViewportNarrow, style, styleNormal),
      targets,
    );
    setStyle(copied, derived);

    assert.equal(first.x(), 0);
    assert.equal(first.radius(), 5);
    assert.equal(first.color(), '#334155');
    assert.equal(second.x(), 0);
    assert.equal(second.radius(), 5);
    assert.equal(second.color(), '#334155');
    assert.equal(copied.radius(), 5);
    assert.equal(copied.color(), '#334155');

    viewport.w = 640;
    assert.equal(first.x(), 140);
    assert.equal(first.radius(), 9);
    assert.equal(first.color(), '#334155');
    assert.equal(second.x(), 160);
    assert.equal(second.radius(), 9);
    assert.equal(second.color(), '#334155');
    assert.equal(copied.x(), 120);
    assert.equal(copied.radius(), 9);
    assert.equal(copied.color(), '#334155');

    viewport.w = 800;
    assert.equal(first.x(), 0);
    assert.equal(second.x(), 0);
    assert.equal(first.radius(), 5);
    assert.equal(second.radius(), 5);
    assert.equal(copied.radius(), 5);
  } finally {
    viewport.w = previousWidth;
    cleanup(first, second, copied);
  }
});

test('setStyleWhen applies a normal Style before conditional overrides', () => {
  const previousWidth = viewport.w;
  const title = new Text({ fontSize: 20, padding: 4 });
  const styleBase = new Style({
    fontSize: 48,
    color: '#111111',
  });
  const styleNarrow = new Style({
    fontSize: 32,
  });
  const styleCombined = new Style();
  const panel = new Box();

  try {
    viewport.w = 800;
    setStyle(styleCombined, styleBase);
    setStyleWhen(styleCombined, isViewportNarrow, styleNarrow);
    setStyle(panel, styleCombined);
    assert.equal(
      setStyleWhen(
        title,
        () => viewport.w() <= 640,
        styleNarrow,
        new Style({ fontSize: 36, color: '#222222' }),
      ),
      title,
    );

    assert.equal(isViewportNarrow(), false);
    assert.equal(title.fontSize(), 36);
    assert.equal(title.color(), '#222222');
    assert.equal(title.padding(), 4);
    assert.equal(panel.fontSize(), 48);
    assert.equal(panel.color(), '#111111');

    viewport.w = 641;
    assert.equal(isViewportNarrow(), false);
    assert.equal(title.fontSize(), 36);
    assert.equal(panel.fontSize(), 48);

    viewport.w = 640;
    assert.equal(isViewportNarrow(), true);
    assert.equal(title.fontSize(), 32);
    assert.equal(title.color(), '#222222');
    assert.equal(title.padding(), 4);
    assert.equal(panel.fontSize(), 32);
    assert.equal(panel.color(), '#111111');

    viewport.w = 800;
    assert.equal(isViewportNarrow(), false);
    assert.equal(title.fontSize(), 36);
    assert.equal(panel.fontSize(), 48);
    assert.equal(panel.color(), '#111111');
  } finally {
    viewport.w = previousWidth;
    cleanup(title, panel);
  }
});

test('setStyleWhen accepts plain objects for both style states', () => {
  const previousWidth = viewport.w;
  const first = new Box({ w: 40, radius: 2, color: '#000000' });
  const second = new Box({ w: 60, radius: 6, color: '#111111' });
  const styleConditional = {
    x: function () {
      return this.w() + 100;
    },
    radius: 8,
    color: undefined,
  };
  const styleNormal = {
    radius: 5,
    color: '#334155',
  };
  const targets = [first, second];

  try {
    viewport.w = 800;
    assert.equal(
      setStyleWhen(targets, isViewportNarrow, styleConditional, styleNormal),
      targets,
    );
    assert.equal(first.x(), 0);
    assert.equal(first.radius(), 5);
    assert.equal(first.color(), '#334155');
    assert.equal(second.x(), 0);
    assert.equal(second.radius(), 5);
    assert.equal(second.color(), '#334155');

    viewport.w = 640;
    assert.equal(first.x(), 140);
    assert.equal(first.radius(), 8);
    assert.equal(first.color(), '#334155');
    assert.equal(second.x(), 160);
    assert.equal(second.radius(), 8);
    assert.equal(second.color(), '#334155');

    viewport.w = 800;
    assert.equal(first.x(), 0);
    assert.equal(first.radius(), 5);
    assert.equal(second.x(), 0);
    assert.equal(second.radius(), 5);
  } finally {
    viewport.w = previousWidth;
    cleanup(first, second);
  }
});

test('setStyleWhen validates inputs before mutating the target', () => {
  const box = new Box({ x: 5, radius: 2 });
  const styleConditional = new Style({ x: 10 });
  const styleNormal = new Style({ radius: 6 });
  const eventStyle = new Style({ radius: 99 });
  const reservedStyle = new Style({ radius: 99 });
  eventStyle.onClick = () => {};
  reservedStyle.destroy = () => {};

  try {
    assert.throws(
      () => setStyleWhen(box, true, styleConditional, styleNormal),
      /update function/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, null),
      /Style instances or plain objects/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, []),
      /Style instances or plain objects/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, styleConditional, null),
      /Style instances or plain objects/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, eventStyle),
      /event handler/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, styleConditional, eventStyle),
      /event handler/,
    );
    assert.throws(
      () => setStyleWhen(box, () => true, reservedStyle),
      /reserved/,
    );
    assert.throws(
      () =>
        setStyleWhen(
          box,
          () => true,
          { x: 10 },
          { radius: 99, destroy: () => {} },
        ),
      /reserved/,
    );
    assert.throws(
      () => setStyleWhen({}, () => true, styleConditional),
      /Component/,
    );
    assert.equal(box.x(), 5);
    assert.equal(box.radius(), 2);
  } finally {
    cleanup(box);
  }

  const destroyed = new Box();
  destroyed.destroy();
  assert.throws(
    () => setStyleWhen(destroyed, () => true, styleConditional),
    /destroyed component/,
  );

  const target = new Box({ x: 1 });
  const writer = new Box();
  try {
    writer.x = () => {
      setStyleWhen(target, () => true, new Style({ x: 9 }));
      return 1;
    };
    assert.throws(
      () => writer.x(),
      (error) =>
        error instanceof FormulaError &&
        /not allowed inside an update function/.test(error.message),
    );
    assert.equal(target.x(), 1);
  } finally {
    cleanup(target, writer);
  }
});

test('standard visibility styles hide and show a batch of targets', () => {
  const first = new Box();
  const second = new Box();
  first.shown = false;

  try {
    assert.ok(styleVisible instanceof Style);
    assert.ok(styleHidden instanceof Style);
    assert.equal(Object.isFrozen(styleVisible), true);
    assert.equal(Object.isFrozen(styleHidden), true);

    setStyleWhen(
      [first, second],
      () => first.shown(),
      styleVisible,
      styleHidden,
    );
    assert.equal(first.visible(), false);
    assert.equal(second.visible(), false);

    first.shown = true;
    assert.equal(first.visible(), true);
    assert.equal(second.visible(), true);

    first.shown = false;
    assert.equal(first.visible(), false);
    assert.equal(second.visible(), false);
  } finally {
    cleanup(first, second);
  }
});

test('Group scans composite members and preserves their own visibility', () => {
  const flag = new Box({ shown: true });

  class Card {
    constructor() {
      this.shown = () => flag.shown();
      this.box = new Box({ w: 40 });
      this.box.enabled = true;
      this.box.visible = (self) => self.enabled();
      this.badge = new Badge('状态');
      this.stylePlain = new Style({ x: 8 });
      this.row = setStackX([this.box, this.badge.box], {
        gap: 6,
      });
      this.self = this;
      this.alias = this.box;
      this.group = new Group(this);
    }

    destroy() {
      this.box.destroy();
      this.badge.destroy();
    }
  }

  const card = new Card();
  try {
    assert.equal(card.group.isVisible(), true);
    assert.equal(setVisibleWhen(card.group, card.shown), card.group);
    assert.equal(card.box.visible(), true);
    assert.equal(card.badge.box.visible(), true);
    assert.equal(card.badge.label.visible(), true);
    assert.equal('visible' in card.stylePlain, false);

    card.box.enabled = false;
    assert.equal(card.box.visible(), false);
    assert.equal(card.badge.box.visible(), true);
    card.box.enabled = true;
    assert.equal(card.box.visible(), true);

    flag.shown = false;
    assert.equal(card.group.isVisible(), false);
    assert.equal(card.box.visible(), false);
    assert.equal(card.badge.box.visible(), false);
    assert.equal(card.badge.label.visible(), false);
    assert.equal(card.row.visible(), false);
    assert.equal('visible' in card.stylePlain, false);

    flag.shown = true;
    assert.equal(card.box.visible(), true);
    assert.equal(card.badge.box.visible(), true);
    assert.equal(card.badge.label.visible(), true);
    assert.equal(card.row.visible(), undefined);
  } finally {
    card.destroy();
    flag.destroy();
  }
});

test('Group stacks parent, child, and independent visibility conditions', () => {
  class Row {
    constructor() {
      this.box = new Box({ w: 80 });
      this.group = new Group(this);
    }
  }

  class Section {
    constructor(rows) {
      this.rows = rows;
      this.title = new Box({ w: 120 });
      this.group = new Group(this);
    }
  }

  const firstRow = new Row();
  const secondRow = new Row();
  const section = new Section([firstRow, firstRow, secondRow]);
  const shared = new Box();
  const firstOwner = { shared };
  const secondOwner = { shared };
  const firstGroup = new Group(firstOwner);
  const secondGroup = new Group(secondOwner);
  const flagRows = new Box({ shown: true });
  const flagSection = new Box({ shown: true });
  const flagFirst = new Box({ shown: true });
  const flagSecond = new Box({ shown: true });

  try {
    setVisibleWhen(firstRow.group, () => flagRows.shown());
    setVisibleWhen(secondRow.group, () => flagRows.shown());
    setVisibleWhen(section.group, () => flagSection.shown());
    setVisibleWhen(firstGroup, () => flagFirst.shown());
    setVisibleWhen(secondGroup, () => flagSecond.shown());

    flagRows.shown = false;
    assert.equal(firstRow.box.visible(), false);
    assert.equal(secondRow.box.visible(), false);
    assert.equal(section.title.visible(), true);

    flagRows.shown = true;
    assert.equal(firstRow.box.visible(), true);
    assert.equal(secondRow.box.visible(), true);
    flagSection.shown = false;
    assert.equal(firstRow.box.visible(), false);
    assert.equal(secondRow.box.visible(), false);
    assert.equal(section.title.visible(), false);

    flagRows.shown = false;
    flagSection.shown = true;
    assert.equal(firstRow.box.visible(), false);
    assert.equal(section.title.visible(), true);

    flagFirst.shown = false;
    assert.equal(shared.visible(), false);
    flagFirst.shown = true;
    assert.equal(shared.visible(), true);
    flagSecond.shown = false;
    assert.equal(shared.visible(), false);
    flagSecond.shown = true;
    assert.equal(shared.visible(), true);
  } finally {
    cleanup(
      firstRow.box,
      secondRow.box,
      section.title,
      shared,
      flagRows,
      flagSection,
      flagFirst,
      flagSecond,
    );
  }
});

test('Group controls layout results and members added through refresh or add', () => {
  const first = new Box({ w: 40, h: 20 });
  const second = new Box({ w: 40, h: 20 });
  const stack = setStackY([first, second], { gap: 5 });
  const root = { stack };
  const group = new Group(root);
  const addedLater = new Box();
  const nestedAdded = new Box();
  const childRoot = { nestedAdded };
  const childGroup = new Group(childRoot);
  const flag = new Box({ shown: true });
  const addedObject = { third: new Box() };

  try {
    setVisibleWhen(group, () => flag.shown());
    flag.shown = false;
    assert.equal(stack.visible(), false);
    assert.equal(first.visible(), false);
    assert.equal(second.visible(), false);

    root.addedLater = addedLater;
    group.refresh();
    assert.equal(addedLater.visible(), false);

    group.add(childGroup);
    assert.equal(nestedAdded.visible(), false);

    group.add(addedObject);
    assert.equal(addedObject.third.visible(), false);

    flag.shown = true;
    assert.equal(stack.visible(), undefined);
    assert.equal(addedLater.visible(), true);
    assert.equal(nestedAdded.visible(), true);
    assert.equal(addedObject.third.visible(), true);

    root.addedLater = undefined;
    group.refresh();
    flag.shown = false;
    assert.equal(addedLater.visible(), true);
    assert.equal(stack.visible(), false);
    flag.shown = true;

    assert.throws(() => new Group(null), /composite object/);
    assert.throws(() => new Group(), /composite object/);
    assert.throws(
      () => setVisibleWhen({}, () => true),
      /Group instance/,
    );
    assert.throws(
      () => setVisibleWhen(group, true),
      /update function/,
    );
  } finally {
    cleanup(
      first,
      second,
      addedLater,
      nestedAdded,
      addedObject.third,
      flag,
    );
  }
});

test('Group startCollect collects new components until another group starts', () => {
  const before = new Box();
  const groupFirst = new Group({});
  const groupSecond = new Group({});
  const flagFirst = new Box({ shown: true });
  const flagSecond = new Box({ shown: true });
  const components = [];

  try {
    groupFirst.startCollect();
    const boxFirst = new Box({ w: 40 });
    const boxMirror = boxFirst.copyMirror();
    components.push(boxFirst, boxMirror);

    groupSecond.startCollect();
    const boxSecond = new Box({ w: 60 });
    boxSecond.x = () => boxFirst.x() + 10;
    const boxCopy = boxFirst.copy();
    components.push(boxSecond, boxCopy);
    groupSecond.endCollect();

    const after = new Box();
    components.push(after);
    setVisibleWhen(groupFirst, () => flagFirst.shown());
    setVisibleWhen(groupSecond, () => flagSecond.shown());

    flagFirst.shown = false;
    assert.equal(boxFirst.visible(), false);
    assert.equal(boxMirror.visible(), false);
    assert.equal(before.visible(), true);
    assert.equal(boxSecond.visible(), true);
    assert.equal(boxCopy.visible(), true);
    assert.equal(after.visible(), true);

    flagFirst.shown = true;
    flagSecond.shown = false;
    assert.equal(boxFirst.visible(), true);
    assert.equal(boxMirror.visible(), true);
    assert.equal(boxSecond.visible(), false);
    assert.equal(boxCopy.visible(), false);
    assert.equal(after.visible(), true);

    flagSecond.shown = true;
    assert.equal(before.visible(), true);
    assert.equal(after.visible(), true);
  } finally {
    groupSecond.endCollect();
    cleanup(before, groupFirst, groupSecond, flagFirst, flagSecond, components);
  }
});

test('Group startCollect extends ordinary groups and validates collection state', () => {
  const boxOriginal = new Box();
  const group = new Group({ boxOriginal });
  const groupOther = new Group({});
  const flag = new Box({ shown: true });
  const components = [boxOriginal];

  try {
    group.startCollect();
    const boxCollected = new Box();
    components.push(boxCollected);
    group.endCollect();

    setVisibleWhen(group, () => flag.shown());
    flag.shown = false;
    assert.equal(boxOriginal.visible(), false);
    assert.equal(boxCollected.visible(), false);
    flag.shown = true;
    assert.equal(boxOriginal.visible(), true);
    assert.equal(boxCollected.visible(), true);

    assert.equal(group.endCollect(), group);

    groupOther.startCollect();
    assert.throws(
      () => group.endCollect(),
      /active collecting group/,
    );
    groupOther.endCollect();

    const writer = new Box();
    components.push(writer);
    writer.x = () => {
      group.startCollect();
      return 1;
    };
    assert.throws(
      () => writer.x(),
      (error) =>
        error instanceof FormulaError &&
        /startCollect\(\) is not allowed inside an update function/.test(
          error.message,
        ),
    );

    groupOther.startCollect();
    writer.y = () => {
      groupOther.endCollect();
      return 1;
    };
    assert.throws(
      () => writer.y(),
      (error) =>
        error instanceof FormulaError &&
        /endCollect\(\) is not allowed inside an update function/.test(
          error.message,
        ),
    );
    groupOther.endCollect();
  } finally {
    group.endCollect();
    groupOther.endCollect();
    cleanup(flag, components);
  }
});

test('Group remove detaches members without destroying or re-adding them', () => {
  const first = new Box({ w: 40 });
  const second = new Box({ w: 60 });
  const root = { first, second };
  const group = new Group(root);
  const flag = new Box({ shown: false });
  let destroyCount = 0;
  const stopListening = first.listenDestroy(() => {
    destroyCount += 1;
  });

  try {
    setVisibleWhen(group, () => flag.shown());
    assert.equal(first.visible(), false);
    assert.equal(second.visible(), false);

    assert.equal(group.remove(first), group);
    assert.equal(first.isDestroyed(), false);
    assert.equal(first.visible(), true);
    assert.equal(second.visible(), false);

    group.refresh();
    assert.equal(first.visible(), true);
    assert.equal(second.visible(), false);

    group.add(first);
    assert.equal(first.visible(), false);

    group.remove(first);
    flag.shown = true;
    group.refresh();
    assert.equal(first.visible(), true);
    assert.equal(second.visible(), true);
    assert.equal(destroyCount, 0);
  } finally {
    stopListening();
    cleanup(first, second, flag);
  }
});

test('Group remove excludes a nested member only from the current group', () => {
  const childBox = new Box({ w: 60 });
  const childRoot = { childBox };
  const childGroup = new Group(childRoot);
  const parentGroup = new Group({ child: childRoot });
  const parentFlag = new Box({ shown: false });
  const childFlag = new Box({ shown: false });

  try {
    setVisibleWhen(parentGroup, () => parentFlag.shown());
    setVisibleWhen(childGroup, () => childFlag.shown());
    assert.equal(childBox.visible(), false);

    parentGroup.remove(childBox);
    assert.equal(childBox.visible(), false);

    childFlag.shown = true;
    assert.equal(childBox.visible(), true);
    parentFlag.shown = true;
    assert.equal(childBox.visible(), true);

    parentFlag.shown = false;
    parentGroup.refresh();
    assert.equal(childBox.visible(), true);

    parentGroup.add(childBox);
    assert.equal(childBox.visible(), false);
  } finally {
    cleanup(childBox, parentFlag, childFlag, parentGroup, childGroup);
  }
});

test('Group disband clears nested ownership without destroying components', () => {
  const parentBox = new Box({ w: 40 });
  const childBox = new Box({ w: 60 });
  const childRoot = { childBox };
  const childGroup = new Group(childRoot);
  const parentRoot = { parentBox, child: childRoot };
  const parentGroup = new Group(parentRoot);
  const flag = new Box({ shown: false });
  const addedLater = new Box({ w: 20 });

  try {
    setVisibleWhen(parentGroup, () => flag.shown());
    assert.equal(parentBox.visible(), false);
    assert.equal(childBox.visible(), false);

    assert.equal(parentGroup.disband(), parentGroup);
    assert.equal(parentBox.isDestroyed(), false);
    assert.equal(childBox.isDestroyed(), false);
    assert.equal(parentBox.visible(), true);
    assert.equal(childBox.visible(), true);

    assert.equal(parentGroup.disband(), parentGroup);
    assert.equal(parentGroup.refresh(), parentGroup);
    assert.equal(parentGroup.remove(parentBox), parentGroup);
    assert.equal(parentGroup.destroyMembers(), parentGroup);
    assert.throws(() => parentGroup.add(parentBox), /disbanded Group/);
    assert.throws(() => parentGroup.startCollect(), /disbanded Group/);
    assert.throws(
      () => setVisibleWhen(parentGroup, () => true),
      /disbanded Group/,
    );

    childGroup.add(addedLater);
    setVisibleWhen(childGroup, () => flag.shown());
    flag.shown = false;
    assert.equal(childBox.visible(), false);
    assert.equal(addedLater.visible(), false);
    assert.equal(parentBox.visible(), true);
  } finally {
    cleanup(
      parentBox,
      childBox,
      addedLater,
      flag,
      parentGroup,
      childGroup,
    );
  }
});

test('Group destroyMembers destroys nested components and keeps the group usable', () => {
  const parentBox = new Box({ w: 40 });
  const childBox = new Box({ w: 60 });
  const sharedSibling = new Box({ w: 30 });
  const childRoot = { childBox };
  const childGroup = new Group(childRoot);
  const parentGroup = new Group({ parentBox, child: childRoot });
  const sharedGroup = new Group({ childBox, sharedSibling });
  const parentFlag = new Box({ shown: false });
  const sharedFlag = new Box({ shown: false });
  const replacement = new Box({ w: 80 });

  try {
    setVisibleWhen(parentGroup, () => parentFlag.shown());
    setVisibleWhen(sharedGroup, () => sharedFlag.shown());
    assert.equal(parentBox.visible(), false);
    assert.equal(childBox.visible(), false);
    assert.equal(sharedSibling.visible(), false);

    assert.equal(parentGroup.destroyMembers(), parentGroup);
    assert.equal(parentBox.isDestroyed(), true);
    assert.equal(childBox.isDestroyed(), true);
    assert.equal(sharedSibling.isDestroyed(), false);

    parentGroup.add(replacement);
    assert.equal(replacement.visible(), false);
    sharedFlag.shown = true;
    assert.equal(sharedSibling.visible(), true);
    parentFlag.shown = true;
    assert.equal(replacement.visible(), true);
  } finally {
    cleanup(
      parentBox,
      childBox,
      sharedSibling,
      replacement,
      parentFlag,
      sharedFlag,
      parentGroup,
      childGroup,
      sharedGroup,
    );
  }
});

test('component destroy listeners run once and support unsubscribing', () => {
  const box = new Box();
  let countFirst = 0;
  let countSecond = 0;
  const stopFirst = box.listenDestroy(() => {
    countFirst += 1;
  });
  const stopSecond = box.listenDestroy(() => {
    countSecond += 1;
  });

  try {
    assert.equal(box.isDestroyed(), false);
    stopFirst();
    box.destroy();
    box.destroy();
    assert.equal(box.isDestroyed(), true);
    assert.equal(countFirst, 0);
    assert.equal(countSecond, 1);
    assert.equal(typeof stopSecond(), 'boolean');
  } finally {
    stopSecond();
    box.destroy();
  }
});

test('standard composite widgets expose their own groups after copying', () => {
  const button = new Button('继续');
  const field = new Field('账号');
  const badge = new Badge('状态');
  const linkButton = new LinkButton('打开');
  const flagButton = new Box({ shown: true });
  const flagCopy = new Box({ shown: true });
  let buttonCopy;
  let fieldCopy;
  let badgeCopy;
  let linkButtonCopy;

  try {
    for (const widget of [button, field, badge, linkButton]) {
      assert.ok(widget.group instanceof Group);
    }
    setVisibleWhen(button.group, () => flagButton.shown());
    buttonCopy = button.copy();
    setVisibleWhen(buttonCopy.group, () => flagCopy.shown());
    assert.notEqual(buttonCopy.group, button.group);

    flagButton.shown = false;
    assert.equal(button.box.visible(), false);
    assert.equal(button.label.visible(), false);
    assert.equal(buttonCopy.box.visible(), true);
    assert.equal(buttonCopy.label.visible(), true);

    flagButton.shown = true;
    flagCopy.shown = false;
    assert.equal(button.box.visible(), true);
    assert.equal(button.label.visible(), true);
    assert.equal(buttonCopy.box.visible(), false);
    assert.equal(buttonCopy.label.visible(), false);

    fieldCopy = field.copy();
    badgeCopy = badge.copy();
    linkButtonCopy = linkButton.copy();
    setVisibleWhen(fieldCopy.group, () => false);
    setVisibleWhen(badgeCopy.group, () => false);
    setVisibleWhen(linkButtonCopy.group, () => false);
    assert.equal(fieldCopy.box.visible(), false);
    assert.equal(fieldCopy.label.visible(), false);
    assert.equal(field.box.visible(), true);
    assert.equal(badgeCopy.box.visible(), false);
    assert.equal(badge.box.visible(), true);
    assert.equal(linkButtonCopy.box.visible(), false);
    assert.equal(linkButton.box.visible(), true);
  } finally {
    cleanup(
      button,
      field,
      badge,
      linkButton,
      buttonCopy,
      fieldCopy,
      badgeCopy,
      linkButtonCopy,
      flagButton,
      flagCopy,
    );
  }
});

test('copied composites keep dynamic group members directed at the copy', () => {
  class DynamicCard {
    constructor() {
      this.box = new Box();
      this.group = new Group(this);
    }
  }

  const source = new DynamicCard();
  source.extra = new Box();
  source.group.refresh();
  const flagSource = new Box({ shown: true });
  const flagCopy = new Box({ shown: true });
  setVisibleWhen(source.group, () => flagSource.shown());
  flagSource.shown = false;
  const copy = copyComposite(source);

  try {
    assert.notEqual(copy.group, source.group);
    assert.equal(copy.box.visible(), false);
    assert.equal(copy.extra.visible(), false);
    setVisibleWhen(copy.group, () => flagCopy.shown());
    assert.equal(copy.box.visible(), true);
    assert.equal(copy.extra.visible(), true);
    assert.equal(source.box.visible(), false);
    assert.equal(source.extra.visible(), false);

    flagCopy.shown = false;
    assert.equal(copy.extra.visible(), false);
    flagSource.shown = true;
    assert.equal(source.extra.visible(), true);
    assert.equal(copy.extra.visible(), false);
  } finally {
    cleanup(source, copy, flagSource, flagCopy);
  }
});

test('plain component properties hold component objects directly', () => {
  const child = new Box();
  const parent = new Box();
  parent.child = child;

  try {
    assert.equal(parent.child, child);
    assert.equal(parent.child.x(), 0);
  } finally {
    cleanup(parent, child);
  }
});

test('composite Button exposes box and label components directly', () => {
  const button = new Button({
    text: '继续',
    x: 30,
    y: 40,
    w: 140,
    h: 44,
    fontSize: 15,
  });

  try {
    assert.equal(button instanceof Component, false);
    assert.ok(button.box instanceof Box);
    assert.ok(button.label instanceof Text);
    assert.equal(button.label.text(), '继续');
    assert.equal(button.label.fontSize(), 15);
    assert.equal(button.box.x(), 30);
    assert.equal(button.box.w(), 140);
    assert.equal(button.label.x(), centerInX(button.box, button.label));
    assert.equal(button.label.y(), centerInY(button.box, button.label));

    button.box.x = 80;
    button.box.variant = 'danger';
    button.box.disabled = true;
    button.box.visible = false;
    assert.equal(button.box.background(), '#e6b7bc');
    assert.equal(button.box.pointerEvents(), 'none');
    assert.equal(button.box.tabIndex(), -1);
    assert.equal(button.label.visible(), false);
    assert.equal(button.label.x(), centerInX(button.box, button.label));

    const handler = () => 'clicked';
    button.box.onClick = handler;
    assert.equal(button.box.onClick, handler);
  } finally {
    button.destroy();
  }
  assert.equal(runtime.components.has(button.box), false);
  assert.equal(runtime.components.has(button.label), false);
});

test('StyleButton packages independent box and label styles', () => {
  const styleBox = new Style({
    x: 24,
    background: function () {
      return this.disabled() ? '#cccccc' : '#3070ff';
    },
  });
  const buttonStyle = new StyleButton({
    box: styleBox,
    label: {
      fontSize: 18,
      fontWeight: 400,
    },
  });
  const first = new Button('登录');
  const second = new Button('注册');

  try {
    assert.equal(runtime.components.has(buttonStyle), false);
    assert.equal(buttonStyle.box, styleBox);
    assert.ok(buttonStyle.label instanceof Style);
    assert.throws(
      () => new StyleButton({ box: { destroy: () => {} } }),
      /reserved/,
    );

    assert.equal(setButtonStyle(first, buttonStyle), first);
    assert.equal(setButtonStyle(second, buttonStyle), second);
    assert.notEqual(first.box, second.box);
    assert.notEqual(first.label, second.label);
    assert.equal(first.box.x(), 24);
    assert.equal(first.box.background(), '#3070ff');
    assert.equal(first.label.fontSize(), 18);
    assert.equal(first.label.fontWeight(), 400);
    assert.equal(
      first.box.w(),
      Math.max(
        first.box.minWidth(),
        first.box.paddingX() * 2 + first.label.w(),
      ),
    );
    assert.equal(first.label.x(), centerInX(first.box, first.label));

    first.box.disabled = true;
    first.box.x = 60;
    assert.equal(first.box.background(), '#cccccc');
    assert.equal(second.box.background(), '#3070ff');
    assert.equal(second.box.x(), 24);
  } finally {
    cleanup(first, second);
  }
});

test('Badge sizes and centers its own label', () => {
  const badge = new Badge({
    text: '实时计算',
    x: 50,
    y: 20,
  });

  try {
    const narrowWidth = badge.box.w();
    assert.equal(badge.label.x(), centerInX(badge.box, badge.label));
    badge.label.text = '实时计算与自动布局';
    assert.ok(badge.box.w() > narrowWidth);
    assert.equal(badge.box.x(), 50);
    assert.equal(badge.box.color(), '#0b7353');
    badge.box.visible = false;
    assert.equal(badge.label.visible(), false);
  } finally {
    badge.destroy();
  }
});

test('Link carries its own text while an empty Link remains a link box', () => {
  const emptyLink = new Link({ href: '#empty' });
  const textLink = new Link({
    text: '查看',
    x: 10,
    y: 20,
    href: 'https://example.com/',
    target: '_blank',
    color: (self) => (self.hovered() ? '#0088aa' : '#111111'),
    fontSize: 16,
    lineHeight: 1.5,
    zIndex: 3,
  });
  const fixedLink = new Link({
    text: '固定尺寸',
    w: 240,
    h: 80,
  });
  const textLinkCopy = textLink.copy();

  try {
    assert.equal(emptyLink.text(), '');
    assert.equal(emptyLink.w(), 0);
    assert.equal(emptyLink.h(), 0);
    assert.equal(emptyLink.focusColor(), 'rgba(37, 99, 235, 0.38)');

    assert.equal(textLink.text(), '查看');
    assert.equal(textLink.href(), 'https://example.com/');
    assert.equal(textLink.target(), '_blank');
    assert.equal(textLink.color(), '#111111');
    assert.ok(textLink.w() > 0);
    assert.ok(textLink.h() > 0);

    const initialWidth = textLink.w();
    textLink.text = '查看更详细的内容';
    assert.ok(textLink.w() > initialWidth);
    assert.equal(textLink.color(), '#111111');
    textLink.hovered = true;
    assert.equal(textLink.color(), '#0088aa');

    fixedLink.text = '更长的一段文字';
    assert.equal(fixedLink.w(), 240);
    assert.equal(fixedLink.h(), 80);

    textLinkCopy.text = '副本';
    textLinkCopy.href = '#copy';
    assert.equal(textLink.text(), '查看更详细的内容');
    assert.equal(textLink.href(), 'https://example.com/');
    assert.equal(textLinkCopy.text(), '副本');
    assert.equal(textLinkCopy.href(), '#copy');

    textLink.hovered = false;
    for (const handler of getInternal(textLinkCopy).eventListeners.get('pointerenter')) {
      handler();
    }
    assert.equal(textLinkCopy.hovered(), true);
    assert.equal(textLink.hovered(), false);
    assert.equal(textLinkCopy.color(), '#0088aa');
    assert.equal(textLink.color(), '#111111');

    textLinkCopy.destroy();
    assert.equal(runtime.components.has(textLinkCopy), false);
    assert.equal(runtime.components.has(textLink), true);
  } finally {
    emptyLink.destroy();
    textLink.destroy();
    fixedLink.destroy();
    textLinkCopy.destroy();
  }
  assert.equal(runtime.components.has(textLink), false);
});

test('LinkButton exposes independent link and label components', () => {
  const linkButton = new LinkButton({
    text: '打开项目',
    href: 'https://example.com/project',
    target: '_blank',
    rel: 'noopener',
    paddingX: 20,
    paddingY: 10,
    fontSize: 15.2,
    fontWeight: 700,
    lineHeight: 1.6,
    palette: {
      background: '#123456',
      hover: '#234567',
      color: '#ffffff',
      border: 'transparent',
    },
  });

  try {
    assert.equal(linkButton.box.href(), 'https://example.com/project');
    assert.equal(linkButton.box.target(), '_blank');
    assert.equal(linkButton.box.rel(), 'noopener');
    assert.equal(linkButton.box.background(), '#123456');
    assert.equal(linkButton.label.color(), '#ffffff');
    assert.equal(linkButton.box.w(), linkButton.label.w() + 40);
    assert.equal(linkButton.box.h(), linkButton.label.h() + 20);

    linkButton.box.hovered = true;
    assert.equal(linkButton.box.background(), '#234567');
    linkButton.box.disabled = true;
    assert.equal(linkButton.box.pointerEvents(), 'none');
    assert.equal(linkButton.box.tabIndex(), -1);
    assert.equal(linkButton.box.opacity(), 0.55);
    linkButton.box.visible = false;
    assert.equal(linkButton.label.visible(), false);
  } finally {
    linkButton.destroy();
  }
  assert.equal(runtime.components.has(linkButton.box), false);
  assert.equal(runtime.components.has(linkButton.label), false);
});

test('standard fields remain single components', () => {
  const label = new Text({ text: '文字', fontSize: 20 });
  const panel = new Box();
  const field = new Input();

  try {
    assert.ok(label instanceof Text);
    assert.ok(panel instanceof Box);
    assert.ok(field instanceof Input);
    assert.equal(label.fontSize(), 20);
    assert.equal(field.value(), '');
  } finally {
    cleanup(label, panel, field);
  }
});

test('standard controls use square corners unless explicitly styled', () => {
  const input = new Input();
  const panel = new Box();
  const field = new Input();
  const roundedField = new Input({ radius: 6 });
  const button = new Button('继续');
  const linkButton = new LinkButton({
    text: '打开',
    href: 'https://example.com/',
  });
  const badge = new Badge('状态');

  try {
    assert.equal(input.radius(), 0);
    assert.equal(panel.radius(), 0);
    assert.equal(field.radius(), 0);
    assert.equal(roundedField.radius(), 6);
    assert.equal(button.box.radius(), 0);
    assert.equal(linkButton.box.radius(), 0);
    assert.equal(badge.box.radius(), 999);
  } finally {
    cleanup(input, panel, field, roundedField, button, linkButton, badge);
  }
});

test('Field composes a label and input while preserving global coordinates', () => {
  const field = new Field('账号', {
    x: 30,
    y: 40,
    name: 'user_id',
    autocomplete: 'username',
    placeholder: '请输入账号',
  });
  const form = new Form();

  try {
    assert.equal(field instanceof Component, false);
    assert.ok(field.label instanceof Text);
    assert.ok(field.box instanceof Input);
    assert.equal(field.input, field.box);
    assert.equal(field.label.text(), '账号');
    assert.equal(field.box.name(), 'user_id');
    assert.equal(field.box.ariaLabel(), '账号');
    assert.equal(field.label.x(), 30);
    assert.equal(field.label.y(), 40);
    assert.equal(field.box.x(), 30);
    assert.equal(field.box.y(), below(field.label, 8));

    field.label.y = 60;
    assert.equal(field.box.y(), below(field.label, 8));
    field.box.x = 80;
    assert.equal(field.label.x(), 80);

    field.box.visible = false;
    assert.equal(field.label.visible(), false);

    assert.equal(form.add(field), form);
    assert.equal(getFormRecord(form).controls.has(field.box), true);
  } finally {
    form.destroy();
    field.destroy();
  }
  assert.equal(runtime.components.has(field.box), false);
  assert.equal(runtime.components.has(field.label), false);
});

test('Input exposes browser form semantics as update functions', () => {
  const field = new Input({
    name: 'user_id',
    autocomplete: 'username',
    disabled: true,
    readOnly: true,
  });

  try {
    assert.equal(field.name(), 'user_id');
    assert.equal(field.autocomplete(), 'username');
    assert.equal(field.disabled(), true);
    assert.equal(field.readOnly(), true);
    field.disabled = false;
    assert.equal(field.disabled(), false);
  } finally {
    field.destroy();
  }

  const plain = new Input();
  try {
    assert.equal(plain.name(), '');
    assert.equal(plain.autocomplete(), 'off');
    assert.equal(plain.disabled(), false);
    assert.equal(plain.readOnly(), false);
  } finally {
    plain.destroy();
  }
});

test('Form groups later-chosen inputs and a composite Button submission', () => {
  const account = new Input({
    name: 'user_id',
    autocomplete: 'username',
  });
  const password = new Input({
    inputType: 'password',
    name: 'user_password',
    autocomplete: 'current-password',
  });
  const loginButton = new Button({ text: '登录' });
  const login = new Form();

  try {
    assert.equal(login instanceof Component, false);
    assert.equal(login.add(account, password).submitButton(loginButton), login);

    const record = getFormRecord(login);
    assert.deepEqual([...record.controls], [account, password]);
    assert.equal(record.submitButton, loginButton.box);
    assert.equal(record.id > 0, true);

    login.submitButton(null);
    assert.equal(getFormRecord(login).submitButton, null);
    login.submitButton(loginButton.box);
    assert.equal(getFormRecord(login).submitButton, loginButton.box);
  } finally {
    login.destroy();
    account.destroy();
    password.destroy();
    loginButton.destroy();
  }

  assert.equal(getFormRecord(login), null);
  assert.equal(runtime.components.has(account), false);
  assert.equal(runtime.components.has(loginButton.box), false);
});

test('Form rebinds controls and submit buttons without creating a tree', () => {
  const field = new Input();
  const firstButton = new Button({ text: '第一页' });
  const secondButton = new Button({ text: '第二页' });
  const first = new Form();
  const second = new Form();

  try {
    first.add(field, field).submitButton(firstButton);
    assert.deepEqual([...getFormRecord(first).controls], [field]);
    assert.equal(getFormRecord(first).submitButton, firstButton.box);

    second.add([field, field]);
    assert.equal(getFormRecord(first).controls.size, 0);
    assert.deepEqual([...getFormRecord(second).controls], [field]);

    second.submitButton(secondButton);
    assert.equal(getFormRecord(second).submitButton, secondButton.box);
    first.submitButton(secondButton);
    assert.equal(getFormRecord(second).submitButton, null);
    assert.equal(getFormRecord(first).submitButton, secondButton.box);

    first.remove(secondButton, field);
    assert.equal(getFormRecord(first).controls.size, 0);
    assert.equal(getFormRecord(first).submitButton, null);
    assert.equal(runtime.components.has(field), true);

    second.add(field).submitButton(firstButton);
    second.clear();
    assert.equal(getFormRecord(second).controls.size, 0);
    assert.equal(getFormRecord(second).submitButton, null);
  } finally {
    first.destroy();
    second.destroy();
    field.destroy();
    firstButton.destroy();
    secondButton.destroy();
  }
});

test('Form rejects wrong controls, destroyed components and changes after destroy', () => {
  const form = new Form();
  const field = new Input();
  const button = new Button();
  const plainBox = new Box();

  try {
    assert.throws(() => form.add(button), /expects Input components/);
    assert.throws(() => form.add(plainBox), /expects Input components/);
    assert.throws(() => form.submitButton(field), /expects a Button/);
    assert.throws(() => form.submitButton(plainBox), /expects a Button/);
    assert.throws(() => form.add(null), /expects a component/);
    assert.throws(() => form.submitButton({}), /expects a component/);
    assert.throws(() => form.remove('field'), /expects a component/);

    const gone = new Input();
    gone.destroy();
    assert.throws(() => form.add(gone), /destroyed component/);
  } finally {
    form.destroy();
    field.destroy();
    button.destroy();
    plainBox.destroy();
  }

  assert.throws(() => form.add(field), /destroyed Form/);
  assert.throws(() => form.clear(), /destroyed Form/);
  form.destroy();
});

test('runtime subscribers receive one coalesced notification', async () => {
  let notifications = 0;
  const unsubscribe = runtime.subscribe(() => {
    notifications += 1;
  });
  const component = new Box();

  try {
    await runtime.settle();
    const afterCreate = notifications;
    assert.ok(afterCreate >= 1);
    component.x = 1;
    component.y = 2;
    await runtime.settle();
    assert.equal(notifications, afterCreate + 1);

    unsubscribe();
    component.x = 3;
    await runtime.settle();
    assert.equal(notifications, afterCreate + 1);
  } finally {
    unsubscribe();
    cleanup(component);
  }
});

test('scroll invalidation stays scroll-only and discovers formula dependencies', async () => {
  const page = new Box();
  const mirror = page.copyMirror();
  const follower = new Box();
  const fixed = new Box();
  const notifications = [];

  page.y = () => 120 - viewport.scrollY();
  follower.y = () => page.y() + 40;
  fixed.y = 30;

  assert.equal(page.y(), 120);
  assert.equal(mirror.y(), 120);
  assert.equal(follower.y(), 160);
  const pageRevision = getInternal(page).dependencyRevision;
  const fixedRevision = getInternal(fixed).dependencyRevision;
  assert.equal(
    runtime.dependsOnAny(
      getInternal(page),
      getInternal(viewport),
      'scrollY',
    ),
    true,
  );
  assert.equal(
    runtime.dependsOnAny(
      getInternal(mirror),
      getInternal(viewport),
      'scrollY',
    ),
    true,
  );
  assert.equal(
    runtime.dependsOnAny(
      getInternal(follower),
      getInternal(viewport),
      'scrollY',
    ),
    true,
  );
  assert.equal(
    runtime.dependsOnAny(
      getInternal(fixed),
      getInternal(viewport),
      'scrollY',
    ),
    false,
  );

  const unsubscribe = runtime.subscribe((_revision, change) => {
    notifications.push(change.kind);
  });
  try {
    await runtime.settle();
    notifications.length = 0;
    setViewportScrollY(45);
    await runtime.settle();

    assert.deepEqual(notifications, ['scroll']);
    assert.equal(page.y(), 75);
    assert.equal(mirror.y(), 75);
    assert.equal(follower.y(), 115);
    assert.equal(fixed.y(), 30);
    assert.ok(getInternal(page).dependencyRevision > pageRevision);
    assert.equal(getInternal(fixed).dependencyRevision, fixedRevision);
  } finally {
    unsubscribe();
    setViewportScrollY(0);
    await runtime.settle();
    cleanup(page, mirror, follower, fixed);
  }
});

test('copyMirror fixes its property set and follows source updates', () => {
  const source = new Box();
  const child = new Box();
  const handler = () => 'first';
  source.x = 10;
  source.y = () => source.x() * 2;
  source.widthLabel = 'source';
  source.child = child;
  source.onClick = handler;

  const copy = source.copyMirror();
  try {
    assert.equal(copy.x(), 10);
    assert.equal(copy.y(), 20);
    assert.equal(copy.child, child);
    assert.equal(copy.onClick, handler);

    source.x = 25;
    assert.equal(copy.x(), 25);
    assert.equal(copy.y(), 50);

    source.onClick = () => 'second';
    assert.equal(copy.onClick(), 'second');

    source.afterCopy = 8;
    assert.equal('afterCopy' in copy, false);

    copy.x = 7;
    assert.equal(copy.x(), 7);
    assert.equal(source.x(), 25);
    source.y = () => source.x() + 200;
    assert.equal(copy.y(), 225);
  } finally {
    cleanup(copy, child, source);
  }
});

test('copyMirror participates in cycles and has independent lifecycle', () => {
  const source = new Box();
  const copy = source.copyMirror();
  let sourceClicks = 0;
  let copyClicks = 0;
  source.listen('click', () => {
    sourceClicks += 1;
  });
  copy.listen('click', () => {
    copyClicks += 1;
  });

  try {
    source.x = () => copy.x() + 1;
    assert.throws(() => copy.x(), /Dependency cycle/);
    source.x = 12;
    assert.equal(copy.x(), 12);
    copy.destroy();
    assert.equal(runtime.components.has(copy), false);
    assert.equal(runtime.components.has(source), true);
    assert.equal(sourceClicks, 0);
    assert.equal(copyClicks, 0);
  } finally {
    cleanup(source);
  }
});

test('restoreFormulas rehomes declared formulas while style keeps mirroring', () => {
  class MetricCard extends Component {
    constructor(label = '') {
      super();
      this.label = label;
      this.scale = 1;
      this.tone = 'slate';
      this.total = formula((self) => self.label().length * self.scale());
      this.detail = formula((self) => `${self.label()}:${self.total()}`);
    }
  }

  const source = new MetricCard('abc');
  const copy = source.copyMirror();
  try {
    copy.label = 'abcdef';
    copy.scale = 2;
    assert.equal(copy.total(), 3);
    assert.equal(copy.detail(), 'abc:3');

    copy.restoreFormulas('total');
    assert.equal(copy.total(), 12);
    assert.equal(copy.detail(), 'abc:3');
    copy.restoreFormulas();
    assert.equal(copy.detail(), 'abcdef:12');

    source.label = 'changed';
    source.scale = 5;
    assert.equal(copy.total(), 12);
    assert.equal(copy.detail(), 'abcdef:12');
    source.tone = 'emerald';
    assert.equal(copy.tone(), 'emerald');
  } finally {
    cleanup(copy, source);
  }
});

test('restoreFormulas restores Text measurements across mirror chains', () => {
  const source = new Text();
  source.text = 'short';
  const copy = source.copyMirror();
  copy.text = 'a much longer caption';
  const projection = copy.copyMirror();
  projection.text = 'the longest caption in the test';
  const expected = new Text();

  try {
    projection.restoreFormulas('w', 'h');
    expected.text = projection.text();
    assert.equal(projection.w(), expected.w());
    assert.equal(projection.h(), expected.h());
    source.text = 'changed source text';
    assert.equal(projection.w(), expected.w());
    assert.equal(projection.h(), expected.h());
  } finally {
    cleanup(expected, projection, copy, source);
  }
});

test('copy rebuilds constructor formulas and copies current state', () => {
  class Card extends Component {
    constructor() {
      super();
      this.origin = this.create(Box);
      this.a = this.create(Box);
      this.b = this.create(Box);
      this.a.w = 30;
      this.a.x = () => this.origin.x() + 4;
      this.b.x = () => rightOf(this.a, 5);
      this.config = { gap: 5 };
    }
  }

  const source = new Card();
  source.origin.x = 10;
  source.a.w = 40;
  source.config().gap = 12;
  const copy = source.copy();
  try {
    assert.notEqual(copy, source);
    assert.notEqual(copy.origin, source.origin);
    assert.equal(copy.origin.x(), 10);
    assert.equal(copy.a.w(), 40);
    assert.equal(copy.b.x(), 59);

    copy.origin.x = 100;
    assert.equal(copy.b.x(), 149);
    assert.equal(source.b.x(), 59);
    source.origin.x = 200;
    assert.equal(copy.b.x(), 149);
    assert.equal(source.b.x(), 249);

    copy.config().gap = 20;
    assert.equal(source.config().gap, 12);
  } finally {
    copy.destroy();
    assert.ok(runtime.components.has(source.a));
    cleanup(source);
  }
});

test('copy keeps direct references while self follows the copied component', () => {
  const source = new Box();
  source.x = 5;
  source.y = () => source.x() * 3;
  source.z = (self) => self.x() * 4;
  source.total = (self) => self.x() + source.x();
  const copy = source.copy();

  try {
    assert.equal(copy.y(), 15);
    assert.equal(copy.z(), 20);
    assert.equal(copy.total(), 10);

    copy.x = 8;
    assert.equal(copy.y(), 15);
    assert.equal(copy.z(), 32);
    assert.equal(copy.total(), 13);

    source.x = 9;
    assert.equal(source.y(), 27);
    assert.equal(copy.y(), 27);
    assert.equal(copy.z(), 32);
    assert.equal(copy.total(), 17);
  } finally {
    cleanup(copy, source);
  }
});

test('copy accepts a factory and preserves cycles and aliases', () => {
  class NamedCard extends Component {
    constructor(title) {
      super();
      if (title === undefined) {
        throw new Error('title is required');
      }
      this.title = title;
      this.label = this.create(Box);
      this.label.x = () => this.title().length * 8;
      const shared = { count: 1, owner: this };
      this.shared = shared;
      this.alias = shared;
      this.self = this;
    }
  }

  const source = new NamedCard('source');
  source.title = 'copied';
  source.shared().count = 9;
  const copy = source.copy(() => new NamedCard(source.title()));
  try {
    assert.equal(copy.title(), 'copied');
    assert.equal(copy.label.x(), 48);
    assert.equal(copy.alias(), copy.shared());
    assert.equal(copy.shared().owner, copy);
    assert.equal(copy.self, copy);
    assert.equal(copy.shared().count, 9);
  } finally {
    cleanup(copy, source);
  }
});

test('copyComposite clones component graphs and rewires sibling references', () => {
  let pairCount = 0;

  class Pair {
    constructor() {
      pairCount += 1;
      this.left = new Box({ x: 4 });
      this.right = new Box({ x: 10 });
      this.left.peer = this.right;
      this.right.peer = this.left;
      this.primary = this.left;
      this.items = [this.left, this.right];
      const config = { scale: 2, owner: this.left };
      this.config = config;
      this.alias = config;
      this.right.config = config;
      this.left.x = (self) => rightOf(self.peer, 5);
      this.right.y = (self) => self.peer.x() * self.config().scale;
    }

    destroy() {
      this.left.destroy();
      this.right.destroy();
    }
  }

  const source = new Pair();
  const anchor = new Box({ x: 20 });
  source.right.x = 10;
  source.right.offset = (self) => anchor.x() + self.peer.x();
  let copy;
  let factoryCopy;

  try {
    copy = copyComposite(source);
    assert.equal(pairCount, 1);
    assert.notEqual(copy, source);
    assert.notEqual(copy.left, source.left);
    assert.notEqual(copy.right, source.right);
    assert.equal(copy.left.peer, copy.right);
    assert.equal(copy.right.peer, copy.left);
    assert.equal(copy.primary, copy.left);
    assert.equal(copy.items[0], copy.left);
    assert.equal(copy.items[1], copy.right);
    assert.equal(copy.alias, copy.config);
    assert.equal(copy.right.config(), copy.config);
    assert.equal(copy.config.owner, copy.left);
    assert.equal(copy.left.x(), 15);
    assert.equal(copy.right.y(), 30);
    assert.equal(copy.right.offset(), 35);

    copy.right.x = 30;
    copy.config.scale = 3;
    anchor.x = 50;
    assert.equal(copy.left.x(), 35);
    assert.equal(copy.right.y(), 105);
    assert.equal(copy.right.offset(), 85);
    assert.equal(source.left.x(), 15);
    assert.equal(source.right.y(), 30);
    assert.equal(source.config.scale, 2);

    let factoryCalls = 0;
    factoryCopy = copyComposite(source, () => {
      factoryCalls += 1;
      return new Pair();
    });
    assert.equal(factoryCalls, 1);
    assert.equal(factoryCopy.left.peer, factoryCopy.right);
    assert.equal(factoryCopy.right.offset(), 65);
    assert.equal(factoryCopy.primary, factoryCopy.left);
  } finally {
    cleanup(factoryCopy, copy, source, anchor);
  }
});

test('standard composite copies keep component wiring and constructor listeners', () => {
  const button = new Button({ text: '继续', x: 10 });
  const field = new Field('账号', {
    x: 30,
    y: 40,
    name: 'user_id',
  });
  const styleButton = new StyleButton({
    box: { x: 12 },
    label: { fontSize: 18 },
  });
  const clickHandler = () => 'clicked';
  button.box.onClick = clickHandler;
  let buttonCopy;
  let fieldCopy;
  let styleCopy;

  try {
    buttonCopy = button.copy();
    assert.notEqual(buttonCopy, button);
    assert.notEqual(buttonCopy.box, button.box);
    assert.notEqual(buttonCopy.label, button.label);
    assert.equal(buttonCopy.box.label, buttonCopy.label);
    assert.equal(buttonCopy.label.box, buttonCopy.box);
    assert.equal(buttonCopy.label.text(), '继续');
    assert.equal(buttonCopy.box.onClick, clickHandler);

    const pointerEnterListeners = getInternal(buttonCopy.box).eventListeners.get(
      'pointerenter',
    );
    assert.equal(pointerEnterListeners?.size, 1);
    for (const listener of pointerEnterListeners ?? []) {
      listener({});
    }
    assert.equal(buttonCopy.box.hovered(), true);
    assert.equal(button.box.hovered(), false);
    assert.equal(buttonCopy.box.background(), '#1e4bbd');
    assert.equal(button.box.background(), '#2557d6');

    buttonCopy.box.x = 80;
    buttonCopy.label.text = '复制后的按钮';
    assert.equal(buttonCopy.label.x(), centerInX(buttonCopy.box, buttonCopy.label));
    assert.equal(button.box.x(), 10);
    assert.equal(button.label.text(), '继续');

    fieldCopy = field.copy();
    assert.equal(fieldCopy.input, fieldCopy.box);
    assert.notEqual(fieldCopy.box, field.box);
    assert.notEqual(fieldCopy.label, field.label);
    assert.equal(fieldCopy.box.label, fieldCopy.label);
    assert.equal(fieldCopy.label.box, fieldCopy.box);
    assert.equal(fieldCopy.label.text(), '账号');
    assert.equal(fieldCopy.box.name(), 'user_id');

    fieldCopy.box.x = 90;
    fieldCopy.label.y = 50;
    assert.equal(fieldCopy.label.x(), 90);
    assert.equal(fieldCopy.box.y(), below(fieldCopy.label, 8));
    assert.equal(field.box.x(), 30);
    assert.equal(field.box.y(), below(field.label, 8));

    styleCopy = styleButton.copy();
    assert.notEqual(styleCopy, styleButton);
    assert.notEqual(styleCopy.box, styleButton.box);
    assert.notEqual(styleCopy.label, styleButton.label);
    assert.ok(styleCopy.box instanceof Style);
    assert.ok(styleCopy.label instanceof Style);
    assert.equal(styleCopy.box.x, 12);
    assert.equal(styleCopy.label.fontSize, 18);
  } finally {
    cleanup(fieldCopy, buttonCopy, field, button);
  }
});

test('copyObject cleans up factory components when copying fails', () => {
  class SpecialBox extends Box {}

  const stable = new Box();
  const special = new SpecialBox();
  const source = { stable, special };
  let factoryStable;
  let factorySpecial;

  try {
    assert.throws(
      () =>
        copyObject(source, () => {
          factoryStable = new Box();
          factorySpecial = new Box();
          return {
            stable: factoryStable,
            special: factorySpecial,
          };
        }),
      /factory component .* must match/,
    );
    assert.equal(runtime.components.has(factoryStable), false);
    assert.equal(runtime.components.has(factorySpecial), false);
    assert.equal(runtime.components.has(stable), true);
    assert.equal(runtime.components.has(special), true);
  } finally {
    cleanup(stable, special);
  }
});

test('copyObject cleans up nested components when copying fails', () => {
  class SpecialBox extends Box {}

  const holderList = [];
  class HolderBox extends Box {
    constructor() {
      super();
      this.child = new Box();
      holderList.push(this);
    }
  }

  const sourceHolder = new HolderBox();
  sourceHolder.child = new SpecialBox();
  const sourceChild = sourceHolder.child;

  try {
    assert.throws(
      () => copyObject({ holder: sourceHolder }),
      /factory component .* must match/,
    );
    assert.equal(holderList.length, 2);

    const copiedHolder = holderList[1];
    const copiedChild = copiedHolder.child;
    assert.equal(runtime.components.has(copiedHolder), false);
    assert.equal(runtime.components.has(copiedChild), false);
    assert.equal(runtime.components.has(sourceHolder), true);
    assert.equal(runtime.components.has(sourceChild), true);
  } finally {
    cleanup(sourceHolder, sourceChild);
  }
});

test('copyObject validates its input and factory result', () => {
  const source = {};
  const invalidResult = new Box();

  try {
    assert.throws(() => copyObject(null), /expects an object/);
    assert.throws(() => copyObject(source, 'invalid'), /factory function/);
    assert.throws(
      () => copyObject(source, () => null),
      /must produce an object/,
    );
    assert.throws(
      () => copyObject(source, () => invalidResult),
      /not a Component/,
    );
    assert.equal(runtime.components.has(invalidResult), false);
    assert.throws(
      () => copyObject(source, () => source),
      /rather than reuse its source/,
    );
  } finally {
    cleanup(source);
  }
});

test('copySnapshot evaluates and deep-copies the component graph', () => {
  class SnapshotCard extends Component {
    constructor() {
      super();
      this.origin = this.create(Box);
      this.a = this.create(Box);
      this.b = this.create(Box);
      this.cells = [this.a, this.b];
      const config = { gap: 7, owner: this };
      this.config = config;
      this.alias = config;
      this.self = this;
      this.a.w = 25;
      this.a.x = () => this.origin.x() + 5;
      this.b.x = () => rightOf(this.a, this.config().gap);
    }
  }

  const source = new SnapshotCard();
  source.origin.x = 20;
  source.config().gap = 9;
  source.config().self = source.config();
  const handler = () => 'clicked';
  source.onClick = handler;
  const snapshot = source.copySnapshot();

  try {
    assert.notEqual(snapshot.origin, source.origin);
    assert.equal(snapshot.cells()[0], snapshot.a);
    assert.equal(snapshot.config().owner, snapshot);
    assert.equal(snapshot.config().self, snapshot.config());
    assert.equal(snapshot.alias(), snapshot.config());
    assert.equal(snapshot.self, snapshot);
    assert.equal(snapshot.onClick, handler);
    assert.equal(snapshot.b.x(), 59);

    source.origin.x = 80;
    source.config().gap = 30;
    assert.equal(snapshot.b.x(), 59);
    snapshot.a.w = 100;
    assert.equal(snapshot.b.x(), 59);
  } finally {
    cleanup(snapshot, source);
  }
});

test('copy APIs reject invalid inputs and destroyed components', () => {
  const source = new Box();
  let copy;
  try {
    assert.throws(
      () => source.copy(() => source),
      /new component rather than reuse its source/,
    );
    assert.throws(() => source.copy(() => ({})), /must produce a Component/);
    assert.throws(() => source.copy('invalid'), /expects a function/);
    copy = source.copy(() => new Box());
  } finally {
    cleanup(copy, source);
  }

  const destroyed = new Box();
  destroyed.destroy();
  assert.throws(() => destroyed.copy(), /destroyed component/);
  assert.throws(() => destroyed.copySnapshot(), /destroyed component/);
  assert.throws(() => destroyed.copyMirror(), /destroyed component/);
  assert.throws(() => destroyed.restoreFormulas(), /destroyed component/);
});
