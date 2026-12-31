import {
  Component,
  applyDefaults,
  formula,
  getInternal,
} from './component.js';
import { runtime } from './runtime.js';

export class Box extends Component {
  static renderKind = 'box';

  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        background: '#ffffff',
        borderColor: 'transparent',
        borderWidth: 0,
        radius: 0,
        shadow: 'none',
      },
      options,
    );
  }
}

const DEFAULT_TEXT_FONT =
  '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';

function createTextDefaults({ richText = false, emptySize = null } = {}) {
  const measurementOptions = { richText };
  const measuredWidth = formula((self) => {
    const text = String(self.text() ?? '');
    if (emptySize !== null && text === '') {
      return emptySize;
    }
    const naturalWidth = runtime.measureText(
      text,
      {
        fontSize: self.fontSize(),
        fontFamily: self.fontFamily(),
        fontWeight: self.fontWeight(),
        fontStyle: self.fontStyle(),
        lineHeight: self.lineHeight(),
        letterSpacing: self.letterSpacing(),
        whiteSpace: self.whiteSpace(),
        overflowWrap: self.overflowWrap(),
      },
      measurementOptions,
    ).width;
    if (
      self.maxWidth() === null ||
      self.maxWidth() === undefined ||
      self.maxWidth() === ''
    ) {
      return naturalWidth;
    }
    const limit = Number(self.maxWidth());
    return Number.isFinite(limit)
      ? Math.min(naturalWidth, Math.max(0, limit))
      : naturalWidth;
  });
  const measuredHeight = formula((self) => {
    const text = String(self.text() ?? '');
    if (emptySize !== null && text === '') {
      return emptySize;
    }
    return runtime.measureText(
      text,
      {
        fontSize: self.fontSize(),
        fontFamily: self.fontFamily(),
        fontWeight: self.fontWeight(),
        fontStyle: self.fontStyle(),
        lineHeight: self.lineHeight(),
        letterSpacing: self.letterSpacing(),
        whiteSpace: self.whiteSpace(),
        overflowWrap: self.overflowWrap(),
        wrapWidth: self.w(),
      },
      measurementOptions,
    ).height;
  });

  return {
    text: '',
    color: '#111827',
    fontFamily: DEFAULT_TEXT_FONT,
    fontSize: 16,
    fontWeight: 400,
    fontStyle: 'normal',
    lineHeight: 1.35,
    letterSpacing: 0,
    align: 'left',
    selectable: false,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    maxWidth: null,
    w: measuredWidth,
    h: measuredHeight,
  };
}

const TEXT_DEFAULTS = createTextDefaults();
const RICH_TEXT_DEFAULTS = createTextDefaults({ richText: true });
const LINK_TEXT_DEFAULTS = createTextDefaults({ emptySize: 0 });

export class Link extends Box {
  static renderKind = 'link';

  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        href: '',
        target: '',
        rel: '',
        download: '',
        hovered: false,
        background: 'transparent',
        cursor: 'pointer',
        tabIndex: 0,
      },
      options,
    );
    applyDefaults(this, LINK_TEXT_DEFAULTS, options);

    this.listen('pointerenter', () => {
      this.hovered = true;
    });
    this.listen('pointerleave', () => {
      this.hovered = false;
    });
  }
}

export class Text extends Component {
  static renderKind = 'text';

  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      new.target?.richText === true ? RICH_TEXT_DEFAULTS : TEXT_DEFAULTS,
      options,
    );
  }
}

export class InlineText extends Text {
  static renderKind = 'richText';
  static richText = true;
}

export class Svg extends Component {
  static renderKind = 'svg';

  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        svg: '',
      },
      options,
    );
  }
}

export class Input extends Component {
  static renderKind = 'input';

  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        w: 220,
        h: 40,
        value: '',
        placeholder: '',
        inputType: 'text',
        inputMode: 'text',
        name: '',
        autocomplete: 'off',
        disabled: false,
        readOnly: false,
        background: '#ffffff',
        color: '#111827',
        placeholderColor: '#8a94a6',
        borderColor: '#cbd5e1',
        borderWidth: 1,
        radius: 0,
        paddingX: 12,
        paddingY: 0,
        fontFamily:
          '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 14,
        fontWeight: 500,
        cursor: 'text',
      },
      options,
    );
  }
}

function normalizeNativeTagName(value) {
  if (typeof value !== 'string') {
    throw new TypeError('Native tagName must be a non-empty string.');
  }
  const tagName = value.trim();
  if (!tagName || /\s/.test(tagName)) {
    throw new TypeError('Native tagName must be a non-empty string without whitespace.');
  }
  return tagName.toLowerCase();
}

export class Native extends Component {
  static renderKind = 'native';

  constructor(options = {}) {
    const tagName = normalizeNativeTagName(options?.tagName ?? 'div');
    super();
    applyDefaults(
      this,
      {
        tagName,
        onMount: null,
        attributes: {},
        styles: {},
        text: null,
        options: [],
        value: '',
        checked: false,
        files: null,
      },
      options,
    );
  }

  setValue(value) {
    const next = String(value ?? '');
    this.value = next;
    runNativeCommand(this, 'setValue', [next]);
    return this;
  }

  getValue() {
    return String(this.value() ?? '');
  }

  clearValue() {
    this.value = '';
    this.files = [];
    runNativeCommand(this, 'clearValue');
    return this;
  }

  setAttributes(attributes) {
    if (
      attributes === null ||
      typeof attributes !== 'object' ||
      Array.isArray(attributes)
    ) {
      throw new TypeError('Native attributes must be a plain object.');
    }
    this.attributes = { ...attributes };
    runNativeCommand(this, 'setAttributes', [{ ...attributes }]);
    return this;
  }

  setText(text) {
    const next = String(text ?? '');
    this.text = next;
    runNativeCommand(this, 'setText', [next]);
    return this;
  }

  getFiles() {
    const files = this.files();
    return Array.isArray(files) ? [...files] : [];
  }

  getFile(index = 0) {
    return this.getFiles()[index] ?? null;
  }

  focus(options) {
    runNativeCommand(this, 'focus', [options]);
    return this;
  }

  blur() {
    runNativeCommand(this, 'blur');
    return this;
  }

  click() {
    runNativeCommand(this, 'click');
    return this;
  }

  select() {
    runNativeCommand(this, 'select');
    return this;
  }

  insertText(text) {
    runNativeCommand(this, 'insertText', [String(text ?? '')]);
    return this;
  }

  copySelection() {
    return runNativeCommand(this, 'copySelection') === true;
  }
}

export function resolveNativeListBaseStyles(self) {
  return {
    margin: '0',
    padding: '0',
    paddingInlineStart: `${Math.max(0, Number(self.indent()) || 0)}px`,
    boxSizing: 'border-box',
    color: self.color(),
    fontFamily: self.fontFamily(),
    fontSize: `${Math.max(0, Number(self.fontSize()) || 0)}px`,
    fontWeight: self.fontWeight(),
    fontStyle: self.fontStyle(),
    lineHeight: Number(self.lineHeight()),
    letterSpacing: `${Number(self.letterSpacing()) || 0}px`,
    textAlign: self.align(),
    whiteSpace: self.whiteSpace(),
    overflowWrap: self.overflowWrap(),
    userSelect: self.selectable() === true ? 'text' : 'none',
  };
}

export function resolveNativeListStyles(self) {
  const extra = self.styles();
  const styles =
    extra && typeof extra === 'object' && !Array.isArray(extra)
      ? extra
      : {};
  return {
    ...resolveNativeListBaseStyles(self),
    ...styles,
  };
}

export class NativeList extends Native {
  static renderKind = 'nativeList';

  constructor(options = {}) {
    const { tagName: _ignoredTagName, ...listOptions } = options || {};
    super({ ...listOptions, tagName: 'ul' });

    const measuredWidth = formula((self) => {
      const natural = runtime.measureList(
        self.items(),
        resolveNativeListStyles(self),
        { ordered: self.ordered() },
      ).width;
      const maxWidth = self.maxWidth();
      if (maxWidth === null || maxWidth === undefined || maxWidth === '') {
        return natural;
      }
      const limit = Number(maxWidth);
      return Number.isFinite(limit)
        ? Math.min(natural, Math.max(0, limit))
        : natural;
    });
    const measuredHeight = formula((self) =>
      runtime.measureList(
        self.items(),
        resolveNativeListStyles(self),
        {
          ordered: self.ordered(),
          wrapWidth: self.w(),
        },
      ).height,
    );

    applyDefaults(
      this,
      {
        items: [],
        ordered: false,
        start: null,
        reversed: false,
        indent: 24,
        color: '#111827',
        fontFamily:
          '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 16,
        fontWeight: 400,
        fontStyle: 'normal',
        lineHeight: 1.35,
        letterSpacing: 0,
        align: 'left',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        selectable: false,
        maxWidth: null,
        w: measuredWidth,
        h: measuredHeight,
      },
      listOptions,
    );
  }

  setText() {
    throw new TypeError(
      'NativeList text is controlled by its items property.',
    );
  }
}

const nativeExecutors = new WeakMap();
const pendingNativeCommands = new WeakMap();

function runNativeCommand(component, command, args = []) {
  const internal = getInternal(component);
  if (internal.destroyed) {
    throw new Error(`Cannot run native command on destroyed component ${internal.label}.`);
  }
  const executor = nativeExecutors.get(internal);
  if (executor) {
    return executor(command, args);
  }
  let pending = pendingNativeCommands.get(internal);
  if (!pending) {
    pending = [];
    pendingNativeCommands.set(internal, pending);
  }
  pending.push([command, args]);
  runtime.invalidate();
  return undefined;
}

export function bindNativeExecutor(component, executor) {
  const internal = getInternal(component);
  const bound = (command, args = []) => executor(command, args);
  nativeExecutors.set(internal, bound);
  const pending = pendingNativeCommands.get(internal);
  pendingNativeCommands.delete(internal);
  if (pending) {
    for (const [command, args] of pending) {
      bound(command, args);
    }
  }
  return () => {
    if (nativeExecutors.get(internal) === bound) {
      nativeExecutors.delete(internal);
    }
  };
}

class Viewport extends Component {
  constructor() {
    super();
    this.w = 1024;
    this.h = 768;
    this.scrollY = 0;
  }
}

export const viewport = new Viewport();

export function setViewportScrollY(value) {
  const next = Number.isFinite(Number(value)) ? Number(value) : 0;
  const internal = getInternal(viewport);
  const state = internal.state.get('scrollY');
  if (!state || state.kind !== 'value' || state.value === next) {
    return false;
  }
  state.value = next;
  runtime.replaceState(state);
  runtime.invalidate('scroll');
  return true;
}
