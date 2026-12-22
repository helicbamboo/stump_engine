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
        focusColor: 'transparent',
      },
      options,
    );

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
    const measuredWidth = formula((self) => {
      const naturalWidth = runtime.measureText(self.text(), {
        fontSize: self.fontSize(),
        fontFamily: self.fontFamily(),
        fontWeight: self.fontWeight(),
        fontStyle: self.fontStyle(),
        lineHeight: self.lineHeight(),
        letterSpacing: self.letterSpacing(),
        whiteSpace: self.whiteSpace(),
        overflowWrap: self.overflowWrap(),
      }).width;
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
    const measuredHeight = formula(
      (self) =>
        runtime.measureText(self.text(), {
          fontSize: self.fontSize(),
          fontFamily: self.fontFamily(),
          fontWeight: self.fontWeight(),
          fontStyle: self.fontStyle(),
          lineHeight: self.lineHeight(),
          letterSpacing: self.letterSpacing(),
          whiteSpace: self.whiteSpace(),
          overflowWrap: self.overflowWrap(),
          wrapWidth: self.w(),
        }).height,
    );
    applyDefaults(
      this,
      {
        text: '',
        color: '#111827',
        fontFamily:
          '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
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
      },
      options,
    );
  }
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
  runtime.invalidate('scroll');
  return true;
}
