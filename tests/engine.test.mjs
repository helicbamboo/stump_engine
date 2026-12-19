import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Box,
  Component,
  FormulaError,
  Form,
  Input,
  Link,
  Style,
  Text,
  fixedPoint,
  formula,
  runtime,
  setDefaults,
  setStyle,
  viewport,
} from '../engine/index.js';
import {
  Badge,
  Button,
  Field,
  Label,
  LinkButton,
  Panel,
  TextField,
  TextLink,
  above,
  below,
  bottomEdge,
  centerOffset,
  centerX,
  centerY,
  fitWidth,
  leftEdge,
  leftOf,
  lineBox,
  rightEdge,
  rightOf,
  span,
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
    assert.equal(centerX(a, b), 12 + (120 - b.w()) / 2);
    assert.equal(centerOffset(320, 80), 120);
    assert.equal(fitWidth(390, 920, 16), 358);
    assert.equal(lineBox(15.2, 1.6), 15.2 * 1.6);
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

test('Text and Label wrap to fixed and maximum widths', () => {
  const text = new Text({
    text: '一二三四五六七八',
    fontSize: 10,
    lineHeight: 1.5,
  });
  const label = new Label({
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
      this.before = this.create(Label, { text: 'before' });
      this.setDefaults({
        fontFamily: 'Local Sans',
        lineHeight: 1.25,
        x: 12,
        color: '#123456',
      });
      this.label = this.create(Label, {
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
    label = new Label();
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
        this.child = this.create(Label);
        this.explicit = this.create(Label, { color: '#000000' });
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

test('Style and setStyle validate entries before changing a component', () => {
  assert.throws(() => new Style(null), /plain object/);
  assert.throws(() => new Style({ destroy: () => {} }), /reserved/);
  assert.throws(() => new Style({ onClick: () => {} }), /event handler/);

  const box = new Box({ radius: 12 });
  const style = new Style({ radius: 4 });
  style.destroy = () => {};

  try {
    assert.throws(() => setStyle(box, style), /reserved/);
    assert.equal(box.radius(), 12);
    assert.throws(() => setStyle(box, { radius: 0 }), /Style instance/);
    assert.throws(() => setStyle({}, new Style()), /Component/);
  } finally {
    cleanup(box);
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
  assert.throws(() => setStyle(target, { radius: 0 }), /Style instance/);
  assert.throws(() => setStyle({}, new Style()), /Component/);
});

test('plain component properties hold component objects directly', () => {
  const child = new Box();
  const parent = new Panel();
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
    assert.ok(button.label instanceof Label);
    assert.equal(button.label.text(), '继续');
    assert.equal(button.label.fontSize(), 15);
    assert.equal(button.box.x(), 30);
    assert.equal(button.box.w(), 140);
    assert.equal(button.label.x(), centerX(button.box, button.label));
    assert.equal(button.label.y(), centerY(button.box, button.label));

    button.box.x = 80;
    button.box.variant = 'danger';
    button.box.disabled = true;
    button.box.visible = false;
    assert.equal(button.box.background(), '#e6b7bc');
    assert.equal(button.box.pointerEvents(), 'none');
    assert.equal(button.box.tabIndex(), -1);
    assert.equal(button.label.visible(), false);
    assert.equal(button.label.x(), centerX(button.box, button.label));

    const handler = () => 'clicked';
    button.box.onClick = handler;
    assert.equal(button.box.onClick, handler);
  } finally {
    button.destroy();
  }
  assert.equal(runtime.components.has(button.box), false);
  assert.equal(runtime.components.has(button.label), false);
});

test('Badge sizes and centers its own label', () => {
  const badge = new Badge({
    text: '实时计算',
    x: 50,
    y: 20,
  });

  try {
    const narrowWidth = badge.box.w();
    assert.equal(badge.label.x(), centerX(badge.box, badge.label));
    badge.label.text = '实时计算与自动布局';
    assert.ok(badge.box.w() > narrowWidth);
    badge.box.position = 'fixed';
    assert.equal(badge.label.position(), 'fixed');
    assert.equal(badge.box.x(), 50);
    assert.equal(badge.box.color(), '#0b7353');
    badge.box.visible = false;
    assert.equal(badge.label.visible(), false);
  } finally {
    badge.destroy();
  }
});

test('TextLink and LinkButton expose independent link and label components', () => {
  const textLink = new TextLink({
    text: '查看',
    x: 10,
    y: 20,
    href: 'https://example.com/',
    target: '_blank',
    paddingX: 12,
    paddingY: 6,
    color: '#111111',
    hoverColor: '#0088aa',
    fontSize: 16,
    lineHeight: 1.5,
    position: 'fixed',
    zIndex: 3,
  });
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
    tone: {
      background: '#123456',
      hover: '#234567',
      color: '#ffffff',
      border: 'transparent',
    },
  });

  try {
    assert.ok(textLink.box instanceof Link);
    assert.equal(textLink.box.href(), 'https://example.com/');
    assert.equal(textLink.box.ariaLabel(), '查看');
    assert.equal(textLink.label.text(), '查看');
    assert.equal(textLink.box.w(), textLink.label.w() + 24);
    assert.equal(textLink.box.h(), textLink.label.h() + 12);
    assert.equal(textLink.label.x(), centerX(textLink.box, textLink.label));
    assert.equal(textLink.label.position(), 'fixed');
    assert.equal(textLink.label.color(), '#111111');
    textLink.box.visible = false;
    assert.equal(textLink.label.visible(), false);

    textLink.box.hovered = true;
    assert.equal(textLink.label.color(), '#0088aa');
    textLink.label.text = '查看更详细的内容';
    assert.equal(textLink.box.w(), textLink.label.w() + 24);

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
    textLink.destroy();
    linkButton.destroy();
  }
  assert.equal(runtime.components.has(textLink.box), false);
  assert.equal(runtime.components.has(textLink.label), false);
  assert.equal(runtime.components.has(linkButton.box), false);
  assert.equal(runtime.components.has(linkButton.label), false);
});

test('standard fields remain single components', () => {
  const label = new Label({ text: '文字', fontSize: 20 });
  const panel = new Panel();
  const field = new TextField();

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
  const panel = new Panel();
  const field = new TextField();
  const roundedField = new TextField({ radius: 6 });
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
    assert.ok(field.label instanceof Label);
    assert.ok(field.box instanceof TextField);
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
  const field = new TextField({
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
  const account = new TextField({
    name: 'user_id',
    autocomplete: 'username',
  });
  const password = new TextField({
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
  const field = new TextField();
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
  const field = new TextField();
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

    const gone = new TextField();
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

test('copy freezes formulas the destination constructor does not rebuild', () => {
  const source = new Box();
  source.x = 5;
  source.y = () => source.x() * 3;
  const copy = source.copy();

  try {
    assert.equal(copy.y(), 15);
    copy.x = 8;
    assert.equal(copy.y(), 15);
    source.x = 9;
    assert.equal(source.y(), 27);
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
