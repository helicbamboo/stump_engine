import {
  Style,
  installComponentMethods,
  viewport,
} from '../engine/index.js';

export const styleVisible = Object.freeze(
  new Style({ visible: true }),
);
export const styleHidden = Object.freeze(
  new Style({ visible: false }),
);

const STACK_ALIGNS = new Set(['start', 'center', 'end']);
const stackItemsByGroup = new WeakMap();
const PADDING_KEYS = [
  'top',
  'right',
  'bottom',
  'left',
  'horizontal',
  'vertical',
  'x',
  'y',
];

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isGeometry(value) {
  if (
    value === null
    || (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return false;
  }
  return ['x', 'y', 'w', 'h'].every(
    (key) => typeof value[key] === 'function',
  );
}

function validateOption(value, label, nonnegative = false) {
  if (typeof value === 'function') {
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(
      `${label} must be a finite number or update function.`,
    );
  }
  if (nonnegative && value < 0) {
    throw new RangeError(`${label} must be nonnegative.`);
  }
}

function readOption(value, label, nonnegative = false) {
  const result = typeof value === 'function' ? value() : value;
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new TypeError(`${label} must resolve to a finite number.`);
  }
  if (nonnegative && result < 0) {
    throw new RangeError(`${label} must be nonnegative.`);
  }
  return result;
}

function readGeometry(item, key, nonnegative = false) {
  const value = item[key]();
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(
      `stack geometry "${key}" must resolve to a finite number.`,
    );
  }
  if (nonnegative && value < 0) {
    throw new RangeError(`stack geometry "${key}" must be nonnegative.`);
  }
  return value;
}

function isVisible(item) {
  if (!('visible' in item)) {
    return true;
  }
  const visible = item.visible;
  const value =
    typeof visible === 'function' ? visible.call(item, item) : visible;
  return value !== false;
}

export function getStackItems(value) {
  return stackItemsByGroup.get(value) ?? null;
}

function validatePadding(value) {
  if (typeof value === 'number' || typeof value === 'function') {
    validateOption(value, 'padding', true);
    return;
  }
  if (!isPlainObject(value)) {
    throw new TypeError(
      'stack padding must be a number, update function, or plain object.',
    );
  }
  for (const key of PADDING_KEYS) {
    if (value[key] !== undefined) {
      validateOption(value[key], `padding.${key}`, true);
    }
  }
}

function readPaddingValue(value) {
  if (typeof value === 'number') {
    const side = readOption(value, 'padding', true);
    return { top: side, right: side, bottom: side, left: side };
  }
  if (!isPlainObject(value)) {
    throw new TypeError(
      'stack padding must resolve to a number or plain object.',
    );
  }

  const horizontalSource =
    value.horizontal !== undefined ? value.horizontal : value.x;
  const verticalSource =
    value.vertical !== undefined ? value.vertical : value.y;
  const horizontal = horizontalSource === undefined
    ? 0
    : readOption(horizontalSource, 'padding.horizontal', true);
  const vertical = verticalSource === undefined
    ? 0
    : readOption(verticalSource, 'padding.vertical', true);

  return {
    top: value.top === undefined
      ? vertical
      : readOption(value.top, 'padding.top', true),
    right: value.right === undefined
      ? horizontal
      : readOption(value.right, 'padding.right', true),
    bottom: value.bottom === undefined
      ? vertical
      : readOption(value.bottom, 'padding.bottom', true),
    left: value.left === undefined
      ? horizontal
      : readOption(value.left, 'padding.left', true),
  };
}

function readPadding(options) {
  const source = options.padding ?? 0;
  const value = typeof source === 'function' ? source() : source;
  return readPaddingValue(value);
}

function validateAlign(value) {
  if (value === undefined || typeof value === 'function') {
    return;
  }
  if (!STACK_ALIGNS.has(value)) {
    throw new TypeError(
      'stack align must be "start", "center", or "end".',
    );
  }
}

function validateStack(items, options) {
  if (!isPlainObject(options)) {
    throw new TypeError('stack options must be a plain object.');
  }
  if (!Array.isArray(items)) {
    throw new TypeError('stack items must be an array.');
  }

  const seen = new Set();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!isGeometry(item)) {
      throw new TypeError(
        `stack item ${index} must provide x(), y(), w(), and h().`,
      );
    }
    if (seen.has(item)) {
      throw new Error(`stack item ${index} is duplicated.`);
    }
    seen.add(item);
  }

  if (
    options.frame !== undefined
    && options.frame !== null
    && !isGeometry(options.frame)
  ) {
    throw new TypeError(
      'stack frame must provide x(), y(), w(), and h().',
    );
  }
  if (options.frame && seen.has(options.frame)) {
    throw new Error('stack frame cannot also be one of its items.');
  }

  for (const key of ['x', 'y']) {
    if (options[key] !== undefined) {
      validateOption(options[key], `stack ${key}`);
    }
  }
  if (options.gap !== undefined) {
    validateOption(options.gap, 'stack gap', true);
  }
  validateAlign(options.align);

  if (
    options.gaps !== undefined
    && !Array.isArray(options.gaps)
    && typeof options.gaps !== 'function'
  ) {
    throw new TypeError(
      'stack gaps must be an array or an update function.',
    );
  }
  if (Array.isArray(options.gaps)) {
    for (const [index, gap] of options.gaps.entries()) {
      if (gap !== undefined) {
        validateOption(gap, `stack gaps[${index}]`, true);
      }
    }
  }
  if (options.padding !== undefined) {
    validatePadding(options.padding);
  }
}

function readAlign(options) {
  const source = options.align;
  const value = typeof source === 'function' ? source() : source;
  const alignment = value === undefined ? 'start' : value;
  if (!STACK_ALIGNS.has(alignment)) {
    throw new TypeError(
      'stack align must resolve to "start", "center", or "end".',
    );
  }
  return alignment;
}

function setStack(items, axis, options = {}) {
  validateStack(items, options);

  const isX = axis === 'x';
  const mainKey = isX ? 'x' : 'y';
  const crossKey = isX ? 'y' : 'x';
  const mainSizeKey = isX ? 'w' : 'h';
  const crossSizeKey = isX ? 'h' : 'w';
  const frame = options.frame ?? null;
  let group;

  function readGaps() {
    if (options.gaps === undefined) {
      return null;
    }
    const gaps = typeof options.gaps === 'function'
      ? options.gaps()
      : options.gaps;
    if (!Array.isArray(gaps)) {
      throw new TypeError(
        'stack gaps update function must return an array.',
      );
    }
    return gaps;
  }

  function readGap(gaps, index) {
    const source = gaps && index < gaps.length && gaps[index] !== undefined
      ? gaps[index]
      : options.gap;
    return readOption(source ?? 0, `stack gap ${index}`, true);
  }

  function getMainExtent() {
    const gaps = readGaps();
    let total = 0;
    let visibleCount = 0;
    for (const item of items) {
      if (!isVisible(item)) {
        continue;
      }
      if (visibleCount > 0) {
        total += readGap(gaps, visibleCount - 1);
      }
      total += readGeometry(item, mainSizeKey, true);
      visibleCount += 1;
    }
    return total;
  }

  function getCrossExtent() {
    let total = 0;
    for (const item of items) {
      if (!isVisible(item)) {
        continue;
      }
      total = Math.max(total, readGeometry(item, crossSizeKey, true));
    }
    return total;
  }

  function createMainPosition(index) {
    return function mainPosition() {
      const gaps = readGaps();
      let offset = 0;
      let visibleCount = 0;
      for (let current = 0; current < index; current += 1) {
        const item = items[current];
        if (!isVisible(item)) {
          continue;
        }
        offset += readGeometry(item, mainSizeKey, true);
        offset += readGap(gaps, visibleCount);
        visibleCount += 1;
      }
      return group[mainKey]() + offset;
    };
  }

  function createCrossPosition(index) {
    const item = items[index];
    return () => {
      const origin = group[crossKey]();
      const alignment = readAlign(options);
      if (alignment === 'start') {
        return origin;
      }
      const extent = getCrossExtent();
      const size = readGeometry(item, crossSizeKey, true);
      if (alignment === 'center') {
        return origin + (extent - size) / 2;
      }
      return origin + extent - size;
    };
  }

  const getWidth = () => (isX ? getMainExtent() : getCrossExtent());
  const getHeight = () => (isX ? getCrossExtent() : getMainExtent());

  if (frame) {
    group = new Style({
      x: () => {
        const padding = readPadding(options);
        return readGeometry(frame, 'x') + padding.left;
      },
      y: () => {
        const padding = readPadding(options);
        return readGeometry(frame, 'y') + padding.top;
      },
      w: getWidth,
      h: getHeight,
    });
  } else {
    group = new Style({
      x: () => readOption(options.x ?? 0, 'stack x'),
      y: () => readOption(options.y ?? 0, 'stack y'),
      w: getWidth,
      h: getHeight,
    });
  }

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    item[mainKey] = createMainPosition(index);
    item[crossKey] = createCrossPosition(index);
  }

  if (frame) {
    frame.w = () => {
      const padding = readPadding(options);
      return group.w() + padding.left + padding.right;
    };
    frame.h = () => {
      const padding = readPadding(options);
      return group.h() + padding.top + padding.bottom;
    };
  }

  stackItemsByGroup.set(group, items);
  return group;
}

export function setStackX(items, options = {}) {
  return setStack(items, 'x', options);
}

export function setStackY(items, options = {}) {
  return setStack(items, 'y', options);
}

export const isViewportNarrow = () => viewport.w() <= 640;

export function xMid(component) {
  return leftEdge(component) + component.w() / 2;
}

export function yMid(component) {
  return topEdge(component) + component.h() / 2;
}

function readRotationOrigin(component, key, fallback) {
  const reader = component[key];
  if (typeof reader !== 'function') {
    return fallback;
  }
  const value = reader();
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getBounds(component) {
  const x = component.x();
  const y = component.y();
  const w = component.w();
  const h = component.h();
  const rotation = typeof component.rotation === 'function'
    ? Number(component.rotation())
    : 0;
  if (!Number.isFinite(rotation) || rotation % 360 === 0) {
    return { x, y, w, h };
  }

  const centerX = x + w / 2;
  const centerY = y + h / 2;
  const originX = readRotationOrigin(
    component,
    'rotationOriginX',
    centerX,
  );
  const originY = readRotationOrigin(
    component,
    'rotationOriginY',
    centerY,
  );
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ].map(([cornerX, cornerY]) => {
    const offsetX = cornerX - originX;
    const offsetY = cornerY - originY;
    return [
      originX + cos * offsetX - sin * offsetY,
      originY + sin * offsetX + cos * offsetY,
    ];
  });
  const rotatedX = corners.map(([cornerX]) => cornerX);
  const rotatedY = corners.map(([, cornerY]) => cornerY);
  const minX = Math.min(...rotatedX);
  const minY = Math.min(...rotatedY);
  return {
    x: minX,
    y: minY,
    w: Math.max(...rotatedX) - minX,
    h: Math.max(...rotatedY) - minY,
  };
}

export function topEdge(component, offset = 0) {
  return component.y() + offset;
}

export function bottomEdge(component, offset = 0) {
  return component.y() + component.h() + offset;
}

export function leftEdge(component, offset = 0) {
  return component.x() + offset;
}

export function rightEdge(component, offset = 0) {
  return component.x() + component.w() + offset;
}

export function span(start, end) {
  if (typeof start !== 'function' || typeof end !== 'function') {
    throw new TypeError('span(start, end) expects two update functions.');
  }
  return () => Math.max(0, end() - start());
}

export function centerOffset(containerSize, itemSize) {
  return (containerSize - itemSize) / 2;
}

// Center `target` inside `reference`, matching the mental model center(a, b).
export function centerInX(reference, target) {
  return leftEdge(reference) + centerOffset(reference.w(), target.w());
}

export function centerInY(reference, target) {
  return topEdge(reference) + centerOffset(reference.h(), target.h());
}

export function rightOf(reference, gap = 0) {
  return rightEdge(reference, gap);
}

export function below(reference, gap = 0) {
  return bottomEdge(reference, gap);
}

export function leftOf(reference, target, gap = 0) {
  return leftEdge(reference) - target.w() - gap;
}

export function above(reference, target, gap = 0) {
  return topEdge(reference) - target.h() - gap;
}

export function insideRight(reference, target, padding = 0) {
  return rightEdge(reference) - target.w() - padding;
}

export function insideBottom(reference, target, padding = 0) {
  return bottomEdge(reference) - target.h() - padding;
}

export function insideTop(reference, padding = 0) {
  return topEdge(reference, padding);
}

export function insideLeft(reference, padding = 0) {
  return leftEdge(reference, padding);
}

export function fitWidth(availableWidth, maxWidth, inset = 0) {
  const visibleWidth = Math.max(0, Number(availableWidth) - Math.max(0, Number(inset)) * 2);
  return Math.min(Math.max(0, Number(maxWidth)), visibleWidth);
}

export function getLineHeight(fontSize, lineHeight = 1.6) {
  return Math.max(0, Number(fontSize) || 0) * Math.max(0, Number(lineHeight) || 0);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const layoutAbove = above;
const layoutBelow = below;
const layoutCenterInX = centerInX;
const layoutCenterInY = centerInY;
const layoutInsideBottom = insideBottom;
const layoutInsideLeft = insideLeft;
const layoutInsideRight = insideRight;
const layoutInsideTop = insideTop;
const layoutLeftOf = leftOf;
const layoutRightOf = rightOf;

function readMethodOption(value, receiver) {
  return typeof value === 'function'
    ? value.call(receiver, receiver)
    : value;
}

installComponentMethods({
  below(reference, gap = 0) {
    this.y = (self) => layoutBelow(
      reference,
      readMethodOption(gap, self),
    );
    return this;
  },

  above(reference, gap = 0) {
    this.y = (self) => layoutAbove(
      reference,
      self,
      readMethodOption(gap, self),
    );
    return this;
  },

  leftOf(reference, gap = 0) {
    this.x = (self) => layoutLeftOf(
      reference,
      self,
      readMethodOption(gap, self),
    );
    return this;
  },

  rightOf(reference, gap = 0) {
    this.x = (self) => layoutRightOf(
      reference,
      readMethodOption(gap, self),
    );
    return this;
  },

  insideRight(reference, padding = 0) {
    this.x = (self) => layoutInsideRight(
      reference,
      self,
      readMethodOption(padding, self),
    );
    return this;
  },

  insideBottom(reference, padding = 0) {
    this.y = (self) => layoutInsideBottom(
      reference,
      self,
      readMethodOption(padding, self),
    );
    return this;
  },

  insideTop(reference, padding = 0) {
    this.y = (self) => layoutInsideTop(
      reference,
      readMethodOption(padding, self),
    );
    return this;
  },

  insideLeft(reference, padding = 0) {
    this.x = (self) => layoutInsideLeft(
      reference,
      readMethodOption(padding, self),
    );
    return this;
  },

  centerInX(reference) {
    this.x = (self) => layoutCenterInX(reference, self);
    return this;
  },

  centerInY(reference) {
    this.y = (self) => layoutCenterInY(reference, self);
    return this;
  },
});
