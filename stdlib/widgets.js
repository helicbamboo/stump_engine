import {
  Box,
  Input,
  Link,
  Style,
  Text,
  applyDefaults,
  copyObject,
  hasDefault,
  setStyle,
} from '../engine/index.js';
import { Group, refreshGroups } from './group.js';
import { below, centerInX, centerInY } from './layout.js';

export function copyComposite(source, factory) {
  const copy = copyObject(source, factory);
  refreshGroups(copy);
  return copy;
}

export const theme = Object.freeze({
  fontText: '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  fontMono: '"Cascadia Mono", "SFMono-Regular", Consolas, monospace',
  colorText: '#122033',
  colorTextMuted: '#637083',
  colorTextFaint: '#94a3b8',
  colorBorder: '#d7e0ea',
  colorSurface: '#ffffff',
  colorCanvas: '#f1f4f8',
  colorPrimary: '#2557d6',
  colorWarning: '#f59e0b',
  colorSuccess: '#0f9f6e',
});

const LABEL_KEYS = new Set([
  'text',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'align',
  'selectable',
  'whiteSpace',
  'overflowWrap',
  'maxWidth',
]);

function omitOptions(options, omitted) {
  const result = {};
  for (const [key, value] of Object.entries(options)) {
    if (!omitted.has(key)) {
      result[key] = value;
    }
  }
  return result;
}

function pickOptions(options, included) {
  const result = {};
  for (const key of LABEL_KEYS) {
    if (included.has(key) && options[key] !== undefined) {
      result[key] = options[key];
    }
  }
  return result;
}

function readText(textOrOptions, options) {
  if (typeof textOrOptions === 'string') {
    return { ...options, text: textOrOptions };
  }
  return { ...(textOrOptions || {}) };
}

function readFieldOptions(labelOrOptions, options) {
  if (typeof labelOrOptions === 'string') {
    return { ...options, label: labelOrOptions };
  }
  return { ...(labelOrOptions || {}) };
}

function destroyPair(first, second) {
  first.destroy();
  second.destroy();
}

export class Label extends Text {
  constructor(textOrOptions = '', options = {}) {
    super();
    const opts = readText(textOrOptions, options);
    const defaults = {
      color: theme.colorText,
      fontFamily: theme.fontText,
      fontSize: 14,
      fontWeight: 400,
      lineHeight: 1.4,
      letterSpacing: 0,
      align: 'left',
      pointerEvents: 'none',
      selectable: false,
      zIndex: 4,
    };
    applyDefaults(this, defaults, opts);
  }
}

export class Panel extends Box {
  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        w: 280,
        h: 160,
        background: theme.colorSurface,
        borderColor: theme.colorBorder,
        borderWidth: 1,
        radius: 0,
        shadow: '0 10px 30px rgba(15, 23, 42, 0.07)',
        zIndex: 1,
      },
      options || {},
    );
  }
}

export class InputText extends Input {
  constructor(options = {}) {
    super();
    applyDefaults(
      this,
      {
        w: 220,
        h: 42,
        background: '#f8fafc',
        color: theme.colorText,
        placeholderColor: '#8b98aa',
        borderColor: '#c8d3e1',
        borderWidth: 1,
        radius: 0,
        paddingX: 12,
        paddingY: 0,
        fontFamily: theme.fontText,
        fontSize: 14,
        fontWeight: 500,
        focusColor: 'rgba(37, 99, 235, 0.32)',
        zIndex: 4,
        cursor: 'text',
      },
      options || {},
    );
  }
}

export class Field {
  constructor(labelOrOptions = {}, options = {}) {
    const opts = readFieldOptions(labelOrOptions, options);
    const {
      label: labelText = '',
      labelGap = 8,
      y,
      ...inputOptions
    } = opts;
    const box = new InputText(inputOptions);
    const label = new Label(labelText);
    box.label = label;
    label.box = box;
    this.box = box;
    this.input = box;
    this.label = label;

    if (y !== undefined) {
      label.y = y;
    }
    label.x = (self) => self.box.x();
    label.visible = (self) => self.box.visible();
    box.y = (self) => below(self.label, labelGap);
    if (opts.ariaLabel === undefined && !hasDefault('ariaLabel')) {
      box.ariaLabel = (self) => String(self.label.text() ?? '');
    }
    this.group = new Group(this);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new Field()));
  }

  destroy() {
    destroyPair(this.box, this.label);
  }
}

// Composite widgets are ordinary JavaScript objects. Their components remain
// directly accessible, so every visual property follows the public model.
export class Badge {
  constructor(textOrOptions = '', options = {}) {
    const opts = readText(textOrOptions, options);
    const box = new Box();
    const label = new Label();
    box.label = label;
    label.box = box;
    this.box = box;
    this.label = label;

    const boxDefaults = {
      background: '#e7f6ef',
      color: '#0b7353',
      borderColor: 'transparent',
      borderWidth: 0,
      radius: 999,
      h: 28,
      minWidth: 0,
      paddingX: 11,
      zIndex: 4,
      pointerEvents: 'none',
    };

    applyDefaults(box, boxDefaults, omitOptions(opts, LABEL_KEYS));
    applyDefaults(
      label,
      {
        fontSize: 12,
        fontWeight: 700,
        lineHeight: 1.2,
      },
      pickOptions(opts, LABEL_KEYS),
    );
    label.pointerEvents = 'none';
    if (opts.w === undefined && !hasDefault('w')) {
      box.w = (self) =>
        Math.max(
          self.minWidth(),
          self.label.w() + self.paddingX() * 2,
        );
    }
    label.color = (self) => self.box.color();
    label.x = (self) => centerInX(self.box, self);
    label.y = (self) => centerInY(self.box, self);
    label.zIndex = (self) => self.box.zIndex() + 1;
    label.visible = (self) => self.box.visible();
    this.group = new Group(this);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new Badge()));
  }

  destroy() {
    destroyPair(this.box, this.label);
  }
}

const BUTTON_VARIANTS = Object.freeze({
  primary: {
    background: '#2557d6',
    hover: '#1e4bbd',
    pressed: '#193f9f',
    disabled: '#aebde2',
    color: '#ffffff',
    border: '#2557d6',
  },
  secondary: {
    background: '#ffffff',
    hover: '#f1f5fb',
    pressed: '#e3ebf7',
    disabled: '#f4f6f9',
    color: '#1c2c45',
    border: '#c9d5e4',
  },
  quiet: {
    background: '#edf3fb',
    hover: '#e2ecfa',
    pressed: '#d5e3f8',
    disabled: '#f3f6fa',
    color: '#214b9a',
    border: '#dbe6f5',
  },
  danger: {
    background: '#d94350',
    hover: '#c63542',
    pressed: '#a92b37',
    disabled: '#e6b7bc',
    color: '#ffffff',
    border: '#d94350',
  },
});

function buttonPalette(box) {
  const preset = BUTTON_VARIANTS[box.variant()] || BUTTON_VARIANTS.primary;
  const paletteOverride = box.palette();
  if (!paletteOverride || typeof paletteOverride !== 'object') {
    return preset;
  }
  const background = paletteOverride.background ?? preset.background;
  return {
    background,
    hover: paletteOverride.hover ?? background,
    pressed: paletteOverride.pressed ?? paletteOverride.hover ?? background,
    disabled: paletteOverride.disabled ?? background,
    color: paletteOverride.color ?? preset.color,
    border: paletteOverride.border ?? 'transparent',
  };
}

function applyButtonState(box, opts, { pressed = true } = {}) {
  if (opts.background === undefined && !hasDefault('background')) {
    box.background = (self) => {
      const palette = buttonPalette(self);
      if (self.disabled()) {
        return palette.disabled;
      }
      if (pressed && self.pressed()) {
        return palette.pressed;
      }
      return self.hovered() ? palette.hover : palette.background;
    };
  }
  if (opts.borderColor === undefined && !hasDefault('borderColor')) {
    box.borderColor = (self) => buttonPalette(self).border;
  }
  if (opts.color === undefined && !hasDefault('color')) {
    box.color = (self) => buttonPalette(self).color;
  }
  if (opts.opacity === undefined && !hasDefault('opacity')) {
    box.opacity = (self) => (self.disabled() ? 0.55 : 1);
  }
  if (opts.cursor === undefined && !hasDefault('cursor')) {
    box.cursor = (self) => (self.disabled() ? 'not-allowed' : 'pointer');
  }
  if (opts.pointerEvents === undefined && !hasDefault('pointerEvents')) {
    box.pointerEvents = (self) => (self.disabled() ? 'none' : 'auto');
  }
  if (opts.tabIndex === undefined && !hasDefault('tabIndex')) {
    box.tabIndex = (self) => (self.disabled() ? -1 : 0);
  }
}

class ButtonBox extends Box {
  static renderKind = 'button';
}

export class Button {
  constructor(textOrOptions = {}, options = {}) {
    const opts = readText(textOrOptions, options);
    const box = new ButtonBox();
    const label = new Label();
    box.label = label;
    label.box = box;
    this.box = box;
    this.label = label;

    const boxDefaults = {
      variant: 'primary',
      palette: null,
      disabled: false,
      hovered: false,
      pressed: false,
      h: 42,
      minWidth: 88,
      paddingX: 16,
      radius: 0,
      borderWidth: 1,
      zIndex: 4,
      pointerEvents: 'auto',
      role: 'button',
    };
    applyDefaults(box, boxDefaults, omitOptions(opts, LABEL_KEYS));
    applyDefaults(
      label,
      {
        fontSize: 14,
        fontWeight: 600,
        fontFamily: theme.fontText,
        lineHeight: 1.2,
      },
      pickOptions(opts, LABEL_KEYS),
    );
    label.pointerEvents = 'none';

    applyButtonState(box, opts);
    if (opts.shadow === undefined && !hasDefault('shadow')) {
      box.shadow = '0 1px 2px rgba(15, 23, 42, 0.08)';
    }
    if (opts.ariaLabel === undefined && !hasDefault('ariaLabel')) {
      box.ariaLabel = (self) => String(self.label.text() ?? '');
    }
    if (opts.w === undefined && !hasDefault('w')) {
      box.w = (self) =>
        Math.max(
          self.minWidth(),
          self.label.w() + self.paddingX() * 2,
        );
    }
    label.color = (self) => self.box.color();
    label.x = (self) => centerInX(self.box, self);
    label.y = (self) => centerInY(self.box, self);
    label.zIndex = (self) => self.box.zIndex() + 1;
    label.visible = (self) => self.box.visible();

    box.listen('pointerenter', () => {
      if (!box.disabled()) {
        box.hovered = true;
      }
    });
    box.listen('pointerleave', () => {
      box.hovered = false;
      box.pressed = false;
    });
    box.listen('pointerdown', () => {
      if (!box.disabled()) {
        box.pressed = true;
      }
    });
    box.listen('pointerup', () => {
      box.pressed = false;
    });
    box.listen('pointercancel', () => {
      box.pressed = false;
    });
    this.group = new Group(this);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new Button()));
  }

  destroy() {
    destroyPair(this.box, this.label);
  }
}

export class StyleButton {
  constructor({ box = {}, label = {} } = {}) {
    this.box = box instanceof Style ? box : new Style(box);
    this.label = label instanceof Style ? label : new Style(label);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new StyleButton()));
  }
}

export function setButtonStyle(button, style) {
  setStyle(button.box, style.box);
  setStyle(button.label, style.label);
  return button;
}

export class LinkText {
  constructor(textOrOptions = '', options = {}) {
    const opts = readText(textOrOptions, options);
    const box = new Link();
    const label = new Label();
    box.label = label;
    label.box = box;
    this.box = box;
    this.label = label;

    const boxDefaults = {
      color: theme.colorText,
      hoverColor: theme.colorPrimary,
      paddingX: 0,
      paddingY: 0,
      minWidth: 0,
      minHeight: 0,
      zIndex: 4,
      focusColor: 'rgba(37, 99, 235, 0.38)',
    };
    applyDefaults(box, boxDefaults, omitOptions(opts, LABEL_KEYS));
    applyDefaults(
      label,
      {
        fontFamily: theme.fontText,
        fontSize: 14,
        fontWeight: 400,
        fontStyle: 'normal',
        lineHeight: 1.4,
        letterSpacing: 0,
        align: 'left',
      },
      pickOptions(opts, LABEL_KEYS),
    );
    label.pointerEvents = 'none';
    label.color = (self) =>
      (self.box.hovered() ? self.box.hoverColor() : self.box.color());
    label.zIndex = (self) => self.box.zIndex() + 1;
    label.visible = (self) => self.box.visible();
    if (opts.ariaLabel === undefined && !hasDefault('ariaLabel')) {
      box.ariaLabel = (self) => String(self.label.text() ?? '');
    }
    if (opts.w === undefined && !hasDefault('w')) {
      box.w = (self) =>
        Math.max(
          self.minWidth(),
          self.label.w() + self.paddingX() * 2,
        );
    }
    if (opts.h === undefined && !hasDefault('h')) {
      box.h = (self) =>
        Math.max(
          self.minHeight(),
          self.label.h() + self.paddingY() * 2,
        );
    }
    label.x = (self) => centerInX(self.box, self);
    label.y = (self) => centerInY(self.box, self);
    this.group = new Group(this);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new LinkText()));
  }

  destroy() {
    destroyPair(this.box, this.label);
  }
}

export class LinkButton {
  constructor(textOrOptions = {}, options = {}) {
    const opts = readText(textOrOptions, options);
    const box = new Link();
    const label = new Label();
    box.label = label;
    label.box = box;
    this.box = box;
    this.label = label;

    const boxDefaults = {
      variant: 'primary',
      palette: null,
      disabled: false,
      minWidth: 88,
      minHeight: 42,
      paddingX: 16,
      paddingY: 0,
      radius: 0,
      borderWidth: 1,
      zIndex: 4,
      pointerEvents: 'auto',
      focusColor: 'rgba(37, 99, 235, 0.38)',
    };
    applyDefaults(box, boxDefaults, omitOptions(opts, LABEL_KEYS));
    applyDefaults(
      label,
      {
        fontFamily: theme.fontText,
        fontSize: 14,
        fontWeight: 600,
        lineHeight: 1.2,
      },
      pickOptions(opts, LABEL_KEYS),
    );
    label.pointerEvents = 'none';

    applyButtonState(box, opts, { pressed: false });
    if (opts.shadow === undefined && !hasDefault('shadow')) {
      box.shadow = '0 1px 2px rgba(15, 23, 42, 0.08)';
    }
    if (opts.ariaLabel === undefined && !hasDefault('ariaLabel')) {
      box.ariaLabel = (self) => String(self.label.text() ?? '');
    }
    if (opts.w === undefined && !hasDefault('w')) {
      box.w = (self) =>
        Math.max(
          self.minWidth(),
          self.label.w() + self.paddingX() * 2,
        );
    }
    if (opts.h === undefined && !hasDefault('h')) {
      box.h = (self) =>
        Math.max(
          self.minHeight(),
          self.label.h() + self.paddingY() * 2,
        );
    }
    label.color = (self) => self.box.color();
    label.zIndex = (self) => self.box.zIndex() + 1;
    label.visible = (self) => self.box.visible();
    label.x = (self) => centerInX(self.box, self);
    label.y = (self) => centerInY(self.box, self);
    this.group = new Group(this);
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new LinkButton()));
  }

  destroy() {
    destroyPair(this.box, this.label);
  }
}
