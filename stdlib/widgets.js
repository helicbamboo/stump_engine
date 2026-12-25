import {
  Box,
  InlineText,
  Input,
  Link,
  Native,
  NativeList,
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

function readList(itemsOrOptions, options) {
  if (Array.isArray(itemsOrOptions)) {
    return { ...(options || {}), items: itemsOrOptions };
  }
  return { ...(itemsOrOptions || {}) };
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

export class RichText extends InlineText {
  constructor(textOrOptions = '', options = {}) {
    super();
    const opts = readText(textOrOptions, options);
    applyDefaults(
      this,
      {
        color: theme.colorText,
        fontFamily: theme.fontText,
        fontSize: 14,
        fontWeight: 400,
        lineHeight: 1.4,
        letterSpacing: 0,
        align: 'left',
        pointerEvents: 'auto',
        selectable: false,
        zIndex: 4,
      },
      opts,
    );
  }
}

export class List extends NativeList {
  constructor(itemsOrOptions = [], options = {}) {
    const opts = readList(itemsOrOptions, options);
    super();
    applyDefaults(
      this,
      {
        color: theme.colorText,
        fontFamily: theme.fontText,
        fontSize: 14,
        fontWeight: 400,
        lineHeight: 1.4,
        letterSpacing: 0,
        indent: 24,
        selectable: true,
        pointerEvents: 'auto',
        zIndex: 4,
      },
      opts,
    );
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

function readObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function readOptionRecord(owner, key) {
  const value = owner[key];
  const resolved = typeof value === 'function' ? value.call(owner, owner) : value;
  return readObject(resolved);
}

function readControlOptions(options) {
  const result = { ...(options || {}) };
  delete result.attributes;
  delete result.styles;
  return result;
}

function cssLength(value, fallback = '0px') {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return typeof value === 'number' ? `${value}px` : String(value);
}

function cssLineHeight(value, fallback = 1.4) {
  const next = Number(value);
  return Number.isFinite(next) ? String(next) : String(fallback);
}

export class TextArea extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'textarea' });
    applyDefaults(
      this,
      {
        w: 220,
        h: 120,
        zIndex: 6,
        value: '',
        placeholder: '',
        readOnly: false,
        disabled: false,
        spellCheck: false,
        autocomplete: 'off',
        wrap: 'soft',
        focused: false,
        dragging: false,
        padding: 16,
        background: theme.colorSurface,
        color: theme.colorText,
        fontFamily: theme.fontMono,
        fontSize: 13,
        fontWeight: 400,
        lineHeight: 1.75,
        border: '0 solid transparent',
        borderRadius: 0,
        resize: 'none',
        overflowY: 'auto',
        tabSize: 2,
        outline: 'none',
        outlineOffset: 0,
        accentColor: theme.colorPrimary,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    if (options.ariaLabel === undefined) {
      this.ariaLabel = () => String(this.placeholder() || '文本输入');
    }
    this.attributes = () => ({
      spellcheck: this.spellCheck() ? 'true' : 'false',
      autocomplete: this.autocomplete(),
      placeholder: this.placeholder(),
      wrap: this.wrap(),
      disabled: this.disabled() ? true : null,
      readonly: this.readOnly() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      boxSizing: 'border-box',
      resize: this.resize(),
      overflowY: this.overflowY(),
      padding: cssLength(this.padding()),
      background: this.background(),
      color: this.color(),
      fontFamily: this.fontFamily(),
      fontSize: cssLength(this.fontSize()),
      fontWeight: this.fontWeight(),
      lineHeight: cssLineHeight(this.lineHeight()),
      border: this.border(),
      borderRadius: cssLength(this.borderRadius()),
      tabSize: String(this.tabSize()),
      accentColor: this.accentColor(),
      outline:
        this.focused() || this.dragging()
          ? `2px solid ${theme.colorText}`
          : this.outline(),
      outlineOffset: cssLength(this.outlineOffset()),
      ...readOptionRecord(this, 'extraStyles'),
    });

    this.listen('focus', () => {
      this.focused = true;
    });
    this.listen('blur', () => {
      this.focused = false;
    });
    this.listen('dragenter', (event) => {
      event.preventDefault();
      this.dragging = true;
    });
    this.listen('dragover', (event) => {
      event.preventDefault();
      this.dragging = true;
    });
    this.listen('dragleave', () => {
      this.dragging = false;
    });
    this.listen('drop', (event) => {
      event.preventDefault();
      this.dragging = false;
      const file = event.dataTransfer?.files?.[0] ?? null;
      this.onDropFile?.call(this, file, event);
    });
  }

  setPlaceholder(value) {
    this.placeholder = String(value ?? '');
    return this;
  }
}

export class SelectBox extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'select' });
    applyDefaults(
      this,
      {
        w: 96,
        h: 30,
        zIndex: 8,
        options: [],
        value: '',
        disabled: false,
        padding: '3px 5px',
        border: `1px solid ${theme.colorBorder}`,
        borderRadius: 0,
        background: theme.colorSurface,
        color: theme.colorText,
        fontFamily: theme.fontText,
        fontSize: 11,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    if (options.ariaLabel === undefined) {
      this.ariaLabel = '选择';
    }
    this.attributes = () => ({
      disabled: this.disabled() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      boxSizing: 'border-box',
      padding: cssLength(this.padding()),
      border: this.border(),
      borderRadius: cssLength(this.borderRadius()),
      background: this.background(),
      color: this.color(),
      fontFamily: this.fontFamily(),
      fontSize: cssLength(this.fontSize()),
      ...readOptionRecord(this, 'extraStyles'),
    });
  }
}

export class RangeInput extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'input' });
    applyDefaults(
      this,
      {
        w: 80,
        h: 18,
        zIndex: 8,
        min: 0,
        max: 100,
        step: 1,
        value: 0,
        disabled: false,
        accentColor: theme.colorPrimary,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    if (options.ariaLabel === undefined) {
      this.ariaLabel = '滑块';
    }
    this.attributes = () => ({
      type: 'range',
      min: String(this.min()),
      max: String(this.max()),
      step: String(this.step()),
      disabled: this.disabled() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
      accentColor: this.accentColor(),
      ...readOptionRecord(this, 'extraStyles'),
    });
  }
}

export class NumberInput extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'input' });
    applyDefaults(
      this,
      {
        w: 54,
        h: 30,
        zIndex: 8,
        min: '',
        max: '',
        step: 1,
        value: '',
        disabled: false,
        readOnly: false,
        padding: '4px 6px',
        border: `1px solid ${theme.colorBorder}`,
        borderRadius: 0,
        background: theme.colorSurface,
        color: theme.colorText,
        fontFamily: theme.fontText,
        fontSize: 11,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    if (options.ariaLabel === undefined) {
      this.ariaLabel = '数值';
    }
    this.attributes = () => ({
      type: 'number',
      inputmode: 'decimal',
      min: this.min() === '' ? null : String(this.min()),
      max: this.max() === '' ? null : String(this.max()),
      step: String(this.step()),
      disabled: this.disabled() ? true : null,
      readonly: this.readOnly() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      boxSizing: 'border-box',
      padding: cssLength(this.padding()),
      border: this.border(),
      borderRadius: cssLength(this.borderRadius()),
      background: this.background(),
      color: this.color(),
      fontFamily: this.fontFamily(),
      fontSize: cssLength(this.fontSize()),
      ...readOptionRecord(this, 'extraStyles'),
    });
  }
}

export class CheckboxInput extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'input' });
    applyDefaults(
      this,
      {
        w: 15,
        h: 15,
        zIndex: 8,
        checked: false,
        disabled: false,
        accentColor: theme.colorPrimary,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    if (options.ariaLabel === undefined) {
      this.ariaLabel = '选项';
    }
    this.attributes = () => ({
      type: 'checkbox',
      disabled: this.disabled() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      margin: '0',
      accentColor: this.accentColor(),
      ...readOptionRecord(this, 'extraStyles'),
    });
  }

  getChecked() {
    return Boolean(this.checked());
  }

  setChecked(value) {
    this.checked = Boolean(value);
    return this;
  }

  toggle() {
    this.click();
    return this;
  }
}

export class FilePicker extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'input' });
    applyDefaults(
      this,
      {
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        visible: false,
        zIndex: 6,
        accept: '',
        multiple: false,
        disabled: false,
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    this.ariaLabel = options.ariaLabel ?? '选择文件';
    this.attributes = () => ({
      type: 'file',
      accept: this.accept() || null,
      multiple: this.multiple() ? true : null,
      disabled: this.disabled() ? true : null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      display: 'none',
      ...readOptionRecord(this, 'extraStyles'),
    });
  }

  open() {
    this.click();
    return this;
  }

  clearFiles() {
    this.clearValue();
    return this;
  }
}

export class ImageBox extends Native {
  constructor(options = {}) {
    const extraAttributes = options.attributes ?? {};
    const extraStyles = options.styles ?? {};
    super({ ...options, tagName: 'img' });
    applyDefaults(
      this,
      {
        w: 200,
        h: 200,
        zIndex: 6,
        src: '',
        alt: '',
        fit: 'contain',
        background: 'transparent',
      },
      readControlOptions(options),
    );
    this.extraAttributes = extraAttributes;
    this.extraStyles = extraStyles;
    this.attributes = () => ({
      src: this.src() || null,
      alt: this.alt() || null,
      ...readOptionRecord(this, 'extraAttributes'),
    });
    this.styles = () => ({
      objectFit: this.fit(),
      background: this.background(),
      ...readOptionRecord(this, 'extraStyles'),
    });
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
