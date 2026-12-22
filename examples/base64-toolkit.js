import {
  Box,
  Native,
  Style,
  mount,
  setDefaults,
  viewport,
} from '../engine/index.js';

import {
  Button,
  Group,
  Label,
  StyleButton,
  centerInY,
  centerOffset,
  clamp,
  fitWidth,
  leftOf,
  rightOf,
  setButtonStyle,
  setVisibleWhen,
} from '../stdlib/index.js';

const FONT_SANS =
  '"Segoe UI", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif';
const FONT_MONO =
  '"Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", monospace';
const COLORS = Object.freeze({
  canvas: '#eeeeee',
  surface: '#ffffff',
  surfaceMuted: '#f7f7f7',
  ink: '#111111',
  inkStrong: '#000000',
  inkSoft: '#444444',
  inkFaint: '#666666',
  line: '#d0d0d0',
  lineStrong: '#aaaaaa',
  active: '#ececec',
  activeFlat: '#e4e4e4',
  pressedFlat: '#d8d8d8',
});
const KEY_UI_STYLE = 'base64-toolkit-ui-style';

setDefaults({
  fontFamily: FONT_SANS,
  fontSize: 14,
  lineHeight: 1.5,
  color: COLORS.ink,
  borderWidth: 0,
  radius: 0,
  shadow: 'none',
  zIndex: 3,
});

function readSavedUiStyle() {
  try {
    return localStorage.getItem(KEY_UI_STYLE) === 'flat'
      ? 'flat'
      : 'standard';
  } catch {
    return 'standard';
  }
}

const stateApp = new Box({
  visible: false,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  tab: 'text',
  uiStyle: readSavedUiStyle(),
  textMode: 'decode',
  urlSafe: false,
  wrapOutput: true,
  splitWidth: 0,
  outputFontFamily: 'default',
  outputFontSize: 13,
  outputLineHeight: 1.75,
  inputMeta: '0 字符 · 0 字节',
  outputMeta: '0 字符',
  status: '',
  statusIsError: false,
  inspectReady: false,
  inspectError: '',
  inspectType: 'Text',
  inspectSize: '0 B',
  inspectLength: '0',
  inspectEncoding: 'UTF-8',
  inspectMime: 'TEXT',
  toastVisible: false,
  toastText: '',
  toastIsError: false,
});

function isFlatUi() {
  return stateApp.uiStyle() === 'flat';
}

function getPanelColor() {
  return isFlatUi() ? '#f7f7f7' : COLORS.surface;
}

function getControlSurface() {
  return COLORS.surface;
}

function getBorderColor() {
  return isFlatUi() ? 'transparent' : COLORS.line;
}

function getStrongBorderColor() {
  return isFlatUi() ? 'transparent' : COLORS.lineStrong;
}

function getActiveColor() {
  return isFlatUi() ? COLORS.activeFlat : COLORS.active;
}

function getRangeAccent() {
  return isFlatUi() ? '#777777' : COLORS.ink;
}

function setRootTheme() {
  const root = document.getElementById('stump-engine-root');
  if (!root) {
    return;
  }
  root.style.setProperty('--bk-surface', COLORS.surface);
  root.style.setProperty('--bk-panel', getPanelColor());
  root.style.setProperty('--bk-muted-bg', COLORS.surfaceMuted);
  root.style.setProperty('--bk-ink', COLORS.ink);
  root.style.setProperty('--bk-ink-faint', COLORS.inkFaint);
  root.style.setProperty(
    '--bk-control-border',
    isFlatUi() ? 'transparent' : COLORS.line,
  );
  root.style.setProperty(
    '--bk-preview-bg',
    isFlatUi() ? COLORS.surface : '#fafafa',
  );
  root.style.setProperty(
    '--bk-hex-bg',
    isFlatUi() ? COLORS.surface : '#f6f6f6',
  );
  root.style.setProperty('--bk-range-accent', getRangeAccent());
}

const encoder = new TextEncoder();
const decoderFatal = new TextDecoder('utf-8', { fatal: true });
const decoderLoose = new TextDecoder('utf-8');

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  const chunks = [];
  for (let index = 0; index < bytes.length; index += chunkSize) {
    chunks.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(index, index + chunkSize),
      ),
    );
  }
  return btoa(chunks.join(''));
}

function cleanBase64(value) {
  let payload = value.trim();
  for (let pass = 0; pass < 3; pass += 1) {
    const previous = payload;
    payload = payload.replace(/^base64\s*[:=]\s*/i, '').trim();
    payload = payload.replace(/^data:[^,]*,\s*/i, '').trim();
    if (payload === previous) {
      break;
    }
  }
  if (
    payload.length >= 2
    && ['"', "'", '`'].includes(payload[0])
    && payload.at(-1) === payload[0]
  ) {
    payload = payload.slice(1, -1).trim();
  }
  if (/%[0-9a-f]{2}/i.test(payload)) {
    try {
      payload = decodeURIComponent(payload);
    } catch {
      // Leave malformed escapes for the validation below.
    }
  }
  payload = payload.replace(/\\[rnt]/gi, '').replace(/\\\//g, '/');
  payload = payload.replace(
    /[\s\u00a0\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]+/g,
    '',
  );
  payload = payload.replace(/=(?=[A-Za-z0-9+/])/g, '');
  payload = payload.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*=*$/.test(payload)) {
    throw new Error('内容包含无效的 Base64 字符');
  }
  const unpadded = payload.replace(/=+$/, '');
  if (!unpadded) {
    throw new Error('Base64 内容为空');
  }
  if (unpadded.length % 4 === 1) {
    throw new Error('Base64 长度不完整');
  }
  return unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
}

function base64ToBytes(value) {
  const payload = cleanBase64(value);
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function isDataUrl(value) {
  return /^data:([^;,]*)(;[^,]*)?,/i.test(value.trim());
}

function getDataUrlMime(value) {
  const match = value.trim().match(/^data:([^;,]*)(?:;[^,]*)?,/i);
  return match ? match[1].toLowerCase() : '';
}

function toUrlSafe(base64) {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function wrapBase64(value, width = 76) {
  if (!value) {
    return '';
  }
  return value.match(new RegExp(`.{1,${width}}`, 'g')).join('\r\n');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN').format(value);
}

function getMimeExtension(mime) {
  const map = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'application/pdf': 'pdf',
    'application/json': 'json',
    'text/plain': 'txt',
    'text/html': 'html',
    'application/zip': 'zip',
    'application/gzip': 'gz',
  };
  return map[mime] || '';
}

function getLabelForMime(mime) {
  if (mime.startsWith('image/')) {
    return `${mime.split('/')[1].toUpperCase()} 图片`;
  }
  if (mime === 'application/json') {
    return 'JSON 数据';
  }
  if (mime === 'application/pdf') {
    return 'PDF 文档';
  }
  if (mime === 'application/zip') {
    return 'ZIP 压缩包';
  }
  if (mime.startsWith('text/')) {
    return '文本内容';
  }
  return mime;
}

function detectContent(bytes, explicitMime = '') {
  const mime = explicitMime.toLowerCase();
  if (mime && mime !== 'application/octet-stream') {
    const isText =
      mime.startsWith('text/')
      || mime === 'application/json'
      || mime === 'application/xml'
      || mime === 'application/javascript';
    return {
      mime,
      label: getLabelForMime(mime),
      kind: mime.startsWith('image/')
        ? 'image'
        : isText
          ? 'text'
          : 'binary',
    };
  }

  if (
    bytes.length >= 8
    && bytes[0] === 0x89
    && bytes[1] === 0x50
    && bytes[2] === 0x4e
    && bytes[3] === 0x47
  ) {
    return { mime: 'image/png', label: 'PNG 图片', kind: 'image' };
  }
  if (
    bytes.length >= 3
    && bytes[0] === 0xff
    && bytes[1] === 0xd8
    && bytes[2] === 0xff
  ) {
    return { mime: 'image/jpeg', label: 'JPEG 图片', kind: 'image' };
  }
  if (
    bytes.length >= 6
    && String.fromCharCode(...bytes.subarray(0, 3)) === 'GIF'
  ) {
    return { mime: 'image/gif', label: 'GIF 图片', kind: 'image' };
  }
  if (
    bytes.length >= 12
    && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
  ) {
    return { mime: 'image/webp', label: 'WebP 图片', kind: 'image' };
  }
  if (
    bytes.length >= 4
    && String.fromCharCode(...bytes.subarray(0, 4)) === '%PDF'
  ) {
    return { mime: 'application/pdf', label: 'PDF 文档', kind: 'binary' };
  }
  if (
    bytes.length >= 4
    && bytes[0] === 0x50
    && bytes[1] === 0x4b
    && bytes[2] === 0x03
    && bytes[3] === 0x04
  ) {
    return { mime: 'application/zip', label: 'ZIP 压缩包', kind: 'binary' };
  }
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return {
      mime: 'application/gzip',
      label: 'GZIP 压缩包',
      kind: 'binary',
    };
  }

  let text = '';
  try {
    text = decoderFatal.decode(bytes);
  } catch {
    return {
      mime: 'application/octet-stream',
      label: '二进制数据',
      kind: 'binary',
    };
  }

  const trimmed = text.trimStart();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(text);
      return { mime: 'application/json', label: 'JSON 数据', kind: 'text' };
    } catch {
      // Continue with generic text detection.
    }
  }
  if (/^<svg[\s>]/i.test(trimmed)) {
    return { mime: 'image/svg+xml', label: 'SVG 图像', kind: 'image' };
  }
  if (/^<!doctype html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    return { mime: 'text/html', label: 'HTML 文档', kind: 'text' };
  }
  if (/^<\?xml[\s>]/i.test(trimmed)) {
    return { mime: 'application/xml', label: 'XML 文档', kind: 'text' };
  }
  return { mime: 'text/plain', label: '纯文本', kind: 'text' };
}

function createHexDump(bytes, limit = 256) {
  const view = bytes.subarray(0, Math.min(bytes.length, limit));
  const lines = [];
  for (let offset = 0; offset < view.length; offset += 16) {
    const line = view.subarray(offset, offset + 16);
    const hex = Array.from(line, (byte) =>
      byte.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ');
    const ascii = Array.from(line, (byte) =>
      byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.')
      .join('');
    lines.push(
      `${offset.toString(16).padStart(8, '0')}  ${hex}  ${ascii}`,
    );
  }
  return lines.join('\n') || '空内容';
}

function readValue(value) {
  return typeof value === 'function' ? value() : value;
}

class TextAreaControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'textarea',
      ariaLabel: options.ariaLabel ?? options.placeholder ?? '文本输入',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: options.w ?? 220,
      h: options.h ?? 120,
      zIndex: options.zIndex ?? 6,
      onMount: (element) => {
        this.element = element;
        element.spellcheck = false;
        element.autocomplete = 'off';
        element.readOnly = Boolean(options.readOnly);
        element.value = options.value ?? '';
        element.placeholder = options.placeholder ?? '';
        element.style.boxSizing = 'border-box';
        element.style.resize = 'none';
        element.style.border = '0';
        element.style.outline = '0';
        element.style.padding = options.padding ?? '16px';
        element.style.background =
          options.background ?? 'var(--bk-surface)';
        element.style.color = options.color ?? 'var(--bk-ink)';
        element.style.fontFamily = options.fontFamily ?? FONT_MONO;
        element.style.fontSize = `${options.fontSize ?? 13}px`;
        element.style.lineHeight = String(options.lineHeight ?? 1.75);
        element.style.tabSize = '2';
        element.style.overflowY = 'auto';
        element.style.borderRadius = '0';

        const handleFocus = () => {
          element.style.outline = '2px solid var(--bk-ink)';
          element.style.outlineOffset = '-2px';
        };
        const handleBlur = () => {
          element.style.outline = '0';
        };
        const handleInput = () => options.onInput?.(element.value);
        const handleKeyDown = (event) => options.onKeyDown?.(event, element);
        const handleDragEnter = (event) => {
          event.preventDefault();
          element.style.outline = '2px solid var(--bk-ink)';
          element.style.outlineOffset = '-2px';
        };
        const handleDragLeave = () => {
          if (document.activeElement !== element) {
            element.style.outline = '0';
          }
        };
        const handleDrop = (event) => {
          event.preventDefault();
          handleDragLeave();
          const [file] = event.dataTransfer?.files ?? [];
          options.onDropFile?.(file);
        };

        element.addEventListener('focus', handleFocus);
        element.addEventListener('blur', handleBlur);
        element.addEventListener('input', handleInput);
        element.addEventListener('keydown', handleKeyDown);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragover', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        return () => {
          element.removeEventListener('focus', handleFocus);
          element.removeEventListener('blur', handleBlur);
          element.removeEventListener('input', handleInput);
          element.removeEventListener('keydown', handleKeyDown);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragover', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
        };
      },
    });
  }

  setValue(value) {
    if (this.element) {
      this.element.value = value;
    }
  }

  focus() {
    this.element?.focus();
  }

  setTextStyle({ fontFamily, fontSize, lineHeight }) {
    if (!this.element) {
      return;
    }
    this.element.style.fontFamily = fontFamily;
    this.element.style.fontSize = `${fontSize}px`;
    this.element.style.lineHeight = String(lineHeight);
  }

  setPlaceholder(value) {
    if (this.element) {
      this.element.placeholder = value;
    }
  }
}

class SelectControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'select',
      ariaLabel: options.ariaLabel ?? '选择',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: options.w ?? 70,
      h: options.h ?? 30,
      zIndex: options.zIndex ?? 8,
      onMount: (element) => {
        this.element = element;
        for (const option of options.options ?? []) {
          const node = document.createElement('option');
          node.value = option.value;
          node.textContent = option.label;
          element.appendChild(node);
        }
        element.value = options.value ?? '';
        element.style.boxSizing = 'border-box';
        element.style.padding = '3px 5px';
        element.style.border =
          '1px solid var(--bk-control-border)';
        element.style.borderRadius = '0';
        element.style.background = 'var(--bk-surface)';
        element.style.color = 'var(--bk-ink)';
        element.style.fontFamily = FONT_SANS;
        element.style.fontSize = '11px';
        const handleChange = () => options.onChange?.(element.value);
        element.addEventListener('change', handleChange);
        return () => element.removeEventListener('change', handleChange);
      },
    });
  }
}

class RangeControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'input',
      ariaLabel: options.ariaLabel ?? '滑块',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: options.w ?? 76,
      h: options.h ?? 18,
      zIndex: options.zIndex ?? 8,
      onMount: (element) => {
        this.element = element;
        element.type = 'range';
        element.min = String(options.min ?? 0);
        element.max = String(options.max ?? 100);
        element.step = String(options.step ?? 1);
        element.value = String(options.value ?? 0);
        element.style.margin = '0';
        element.style.padding = '0';
        element.style.border = '0';
        element.style.background = 'transparent';
        element.style.accentColor = 'var(--bk-range-accent)';
        const handleInput = () => options.onInput?.(element.value);
        const handleChange = () => options.onChange?.(element.value);
        element.addEventListener('input', handleInput);
        element.addEventListener('change', handleChange);
        return () => {
          element.removeEventListener('input', handleInput);
          element.removeEventListener('change', handleChange);
        };
      },
    });
  }

  setValue(value) {
    if (this.element) {
      this.element.value = String(value);
    }
  }
}

class NumberControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'input',
      ariaLabel: options.ariaLabel ?? '数值',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: options.w ?? 54,
      h: options.h ?? 30,
      zIndex: options.zIndex ?? 8,
      onMount: (element) => {
        this.element = element;
        element.type = 'number';
        element.min = String(options.min ?? '');
        element.max = String(options.max ?? '');
        element.step = String(options.step ?? 1);
        element.value = String(options.value ?? '');
        element.inputMode = 'decimal';
        element.style.boxSizing = 'border-box';
        element.style.padding = '4px 6px';
        element.style.border =
          '1px solid var(--bk-control-border)';
        element.style.borderRadius = '0';
        element.style.background = 'var(--bk-surface)';
        element.style.color = 'var(--bk-ink)';
        element.style.fontFamily = FONT_SANS;
        element.style.fontSize = '11px';
        const handleInput = () => options.onInput?.(element.value);
        const handleChange = () => options.onChange?.(element.value);
        element.addEventListener('input', handleInput);
        element.addEventListener('change', handleChange);
        return () => {
          element.removeEventListener('input', handleInput);
          element.removeEventListener('change', handleChange);
        };
      },
    });
  }

  setValue(value) {
    if (this.element) {
      this.element.value = String(value);
    }
  }
}

class CheckboxControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'input',
      ariaLabel: options.ariaLabel ?? '选项',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: 15,
      h: 15,
      zIndex: options.zIndex ?? 8,
      onMount: (element) => {
        this.element = element;
        element.type = 'checkbox';
        element.checked = Boolean(options.checked);
        element.style.margin = '0';
        element.style.accentColor = 'var(--bk-range-accent)';
        const handleChange = () =>
          options.onChange?.(element.checked);
        element.addEventListener('change', handleChange);
        return () => element.removeEventListener('change', handleChange);
      },
    });
  }

  toggle() {
    if (!this.element) {
      return;
    }
    this.element.click();
  }
}

class FileControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: 'input',
      ariaLabel: '选择文件',
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      visible: false,
      onMount: (element) => {
        this.element = element;
        element.type = 'file';
        element.accept = options.accept ?? '';
        const handleChange = () => {
          options.onChange?.(element.files?.[0]);
          element.value = '';
        };
        element.addEventListener('change', handleChange);
        return () => element.removeEventListener('change', handleChange);
      },
    });
  }

  open() {
    this.element?.click();
  }
}

class ContentControl {
  constructor(options = {}) {
    this.element = null;
    this.box = new Native({
      tagName: options.tagName ?? 'div',
      x: options.x ?? 0,
      y: options.y ?? 0,
      w: options.w ?? 200,
      h: options.h ?? 200,
      zIndex: options.zIndex ?? 6,
      onMount: (element) => {
        this.element = element;
        element.style.boxSizing = 'border-box';
        element.style.overflow = 'auto';
        element.style.padding = options.padding ?? '16px';
        element.style.background =
          options.background ?? 'var(--bk-preview-bg)';
        element.style.color = options.color ?? 'var(--bk-ink)';
        element.style.fontFamily = options.fontFamily ?? FONT_MONO;
        element.style.fontSize = `${options.fontSize ?? 10}px`;
        element.style.lineHeight = String(options.lineHeight ?? 1.75);
        element.style.whiteSpace = options.whiteSpace ?? 'pre';
      },
    });
  }

  replaceChildren(...children) {
    this.element?.replaceChildren(...children);
  }

  setText(value) {
    if (this.element) {
      this.element.textContent = value;
    }
  }
}

function isCompactViewport() {
  return viewport.w() <= 900;
}

function isPhoneViewport() {
  return viewport.w() <= 680;
}

function getPageInset() {
  return isCompactViewport() ? 14 : 20;
}

function getPageWidth() {
  return fitWidth(viewport.w(), 1320, getPageInset());
}

function getPageX() {
  return centerOffset(viewport.w(), getPageWidth());
}

function getShellTop() {
  return isPhoneViewport() ? 24 : 32;
}

function getScrollY() {
  return viewport.scrollY();
}

function getStickyHeaderY() {
  return Math.max(0, getShellTop() - getScrollY());
}

function getToolbarHeight() {
  if (isPhoneViewport()) {
    return stateApp.textMode() === 'encode' ? 69 : 48;
  }
  return 46;
}

function getInputPaneTitleHeight() {
  return 56;
}

function getOutputPaneTitleHeight() {
  return isPhoneViewport() ? 173 : 56;
}

function getTextHeaderHeight() {
  return (
    58
    + getToolbarHeight()
    + 10
    + (isCompactViewport()
      ? getInputPaneTitleHeight() + getOutputPaneTitleHeight()
      : getOutputPaneTitleHeight())
  );
}

function getInspectHeaderHeight() {
  return isPhoneViewport() ? 96 : 54;
}

function getHeaderHeight() {
  return stateApp.tab() === 'text'
    ? getTextHeaderHeight()
    : 58 + getInspectHeaderHeight();
}

function getTextContentTop() {
  return getShellTop() + getTextHeaderHeight() - getScrollY();
}

function getInspectContentTop() {
  return (
    getShellTop()
    + 58
    + getInspectHeaderHeight()
    - getScrollY()
  );
}

function getStyleButtonPalette(variant) {
  if (variant === 'primary') {
    return () => {
      const background = isFlatUi() ? COLORS.surface : COLORS.ink;
      return {
        background,
        hover: isFlatUi() ? COLORS.surfaceMuted : COLORS.inkStrong,
        pressed: isFlatUi() ? COLORS.activeFlat : '#222222',
        disabled: isFlatUi() ? '#eeeeee' : '#555555',
        color: isFlatUi() ? COLORS.ink : COLORS.surface,
        border: 'transparent',
      };
    };
  }
  if (variant === 'ghost') {
    return () => ({
      background: 'transparent',
      hover: COLORS.surfaceMuted,
      pressed: COLORS.activeFlat,
      color: COLORS.inkSoft,
      border: 'transparent',
    });
  }
  return () => ({
    background: COLORS.surface,
    hover: COLORS.surfaceMuted,
    pressed: COLORS.activeFlat,
    color: COLORS.ink,
    border: getStrongBorderColor(),
  });
}

function setToolbarButtonStyle(button, variant = 'secondary') {
  setButtonStyle(button, new StyleButton({
    box: {
      h: 38,
      minWidth: 0,
      paddingX: 14,
      borderWidth: 1,
      borderColor: getStrongBorderColor,
      palette: getStyleButtonPalette(variant),
      color: () => getStyleButtonPalette(variant)().color,
      shadow: 'none',
      focusColor: COLORS.ink,
    },
    label: {
      fontFamily: FONT_SANS,
      fontSize: 12,
      fontWeight: 650,
      lineHeight: 1.2,
    },
  }));
  return button;
}

function createToolbarButton(text, options = {}) {
  const button = new Button(text, {
    ariaLabel: options.ariaLabel ?? text,
  });
  setToolbarButtonStyle(button, options.variant ?? 'secondary');
  if (options.onClick) {
    button.box.onClick = options.onClick;
  }
  return button;
}

const styleToolbarButtonSmall = new StyleButton({
  box: {
    h: 34,
    minWidth: 0,
    paddingX: 9,
    borderWidth: 1,
    borderColor: getStrongBorderColor,
    palette: getStyleButtonPalette('secondary'),
    color: () => getStyleButtonPalette('secondary')().color,
    shadow: 'none',
    focusColor: COLORS.ink,
  },
  label: {
    fontFamily: FONT_SANS,
    fontSize: 11,
    fontWeight: 650,
    lineHeight: 1.2,
  },
});

function createToolbarButtonSmall(text, ariaLabel, onClick) {
  const button = new Button(text, { ariaLabel });
  setButtonStyle(button, styleToolbarButtonSmall);
  button.box.onClick = onClick;
  return button;
}

function createTabButton(text, isActive, onClick, width) {
  const button = new Button(text, {
    minWidth: 0,
    h: 34,
    paddingX: 8,
    borderWidth: 0,
    shadow: 'none',
    focusColor: COLORS.ink,
    w: width,
    palette: () => ({
      background: isActive()
        ? getActiveColor()
        : 'transparent',
      hover: COLORS.surfaceMuted,
      pressed: COLORS.activeFlat,
      color: isActive() ? COLORS.ink : COLORS.inkSoft,
      border: 'transparent',
    }),
    color: () => (isActive() ? COLORS.ink : COLORS.inkSoft),
    fontSize: isPhoneViewport() ? 12 : 13,
    fontWeight: 600,
    lineHeight: 1.2,
  });
  button.box.onClick = onClick;
  return button;
}

const boxCanvas = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: () => viewport.h(),
  background: COLORS.canvas,
  pointerEvents: 'none',
  zIndex: 0,
});

const boxHeader = new Box({
  x: getPageX,
  y: getStickyHeaderY,
  w: getPageWidth,
  h: getHeaderHeight,
  background: getPanelColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 40,
});

function getModeTabWidth() {
  return isPhoneViewport() ? 80 : 112;
}

const boxModeTabs = new Box({
  x: () => boxHeader.x() + (isPhoneViewport() ? 15 : 16),
  y: () => boxHeader.y() + 12,
  w: () => getModeTabWidth() * 2 + 2,
  h: 36,
  background: getControlSurface,
  borderColor: getBorderColor,
  borderWidth: 1,
  zIndex: 50,
});

const buttonTabText = createTabButton(
  '文本转换',
  () => stateApp.tab() === 'text',
  () => setTab('text'),
  getModeTabWidth,
);
buttonTabText.box.setStyle(new Style({
  x: () => boxModeTabs.x() + 1,
  y: () => boxModeTabs.y() + 1,
  zIndex: 52,
}));

const buttonTabInspect = createTabButton(
  '内容解析',
  () => stateApp.tab() === 'inspect',
  () => setTab('inspect'),
  getModeTabWidth,
);
buttonTabInspect.box.setStyle(new Style({
  x: () => buttonTabText.box.x() + getModeTabWidth() + 1,
  y: () => boxModeTabs.y() + 1,
  zIndex: 52,
}));

function getStyleSwitchWidth() {
  return isPhoneViewport() ? 86 : 110;
}

function getStyleSwitchButtonWidth() {
  return (getStyleSwitchWidth() - 2) / 2;
}

const boxStyleSwitch = new Box({
  x: () =>
    boxHeader.x() + boxHeader.w() - 16 - getStyleSwitchWidth(),
  y: () => boxHeader.y() + 12,
  w: getStyleSwitchWidth,
  h: 36,
  background: getControlSurface,
  borderColor: getBorderColor,
  borderWidth: 1,
  zIndex: 50,
});

const buttonStyleStandard = createTabButton(
  '标准',
  () => stateApp.uiStyle() === 'standard',
  () => setUiStyle('standard'),
  getStyleSwitchButtonWidth,
);
buttonStyleStandard.label.fontSize = 12;
buttonStyleStandard.box.setStyle(new Style({
  x: () => boxStyleSwitch.x() + 1,
  y: () => boxStyleSwitch.y() + 1,
  zIndex: 52,
}));

const buttonStyleFlat = createTabButton(
  '平面',
  () => stateApp.uiStyle() === 'flat',
  () => setUiStyle('flat'),
  getStyleSwitchButtonWidth,
);
buttonStyleFlat.label.fontSize = 12;
buttonStyleFlat.box.setStyle(new Style({
  x: () =>
    buttonStyleStandard.box.x() + getStyleSwitchButtonWidth() + 1,
  y: () => boxStyleSwitch.y() + 1,
  zIndex: 52,
}));

const listHeaderText = [];
const listEncodeOptions = [];

const boxDirectionTabs = new Box({
  x: () => boxHeader.x() + (isPhoneViewport() ? 15 : 16),
  y: () => boxHeader.y() + 58 + 5,
  w: () => (isPhoneViewport() ? 101 : 128) * 2 + 2,
  h: 36,
  background: getControlSurface,
  borderColor: getBorderColor,
  borderWidth: 1,
  zIndex: 50,
});
listHeaderText.push(boxDirectionTabs);

const buttonModeDecode = createTabButton(
  'Base64 → 文本',
  () => stateApp.textMode() === 'decode',
  () => setTextMode('decode'),
  () => (isPhoneViewport() ? 101 : 128),
);
buttonModeDecode.box.setStyle(new Style({
  x: () => boxDirectionTabs.x() + 1,
  y: () => boxDirectionTabs.y() + 1,
  zIndex: 52,
}));
listHeaderText.push(buttonModeDecode.box);

const buttonModeEncode = createTabButton(
  '文本 → Base64',
  () => stateApp.textMode() === 'encode',
  () => setTextMode('encode'),
  () => (isPhoneViewport() ? 101 : 128),
);
buttonModeEncode.box.setStyle(new Style({
  x: () =>
    buttonModeDecode.box.x()
    + (isPhoneViewport() ? 101 : 128)
    + 1,
  y: () => boxDirectionTabs.y() + 1,
  zIndex: 52,
}));
listHeaderText.push(buttonModeEncode.box);

const checkboxUrlSafe = new CheckboxControl({
  x: () =>
    isPhoneViewport()
      ? boxDirectionTabs.x()
      : rightOf(boxDirectionTabs, 12),
  y: () =>
    boxHeader.y()
    + 58
    + (isPhoneViewport() ? 46 : 15),
  ariaLabel: 'URL 安全',
  zIndex: 54,
  onChange: (checked) => {
    stateApp.urlSafe = checked;
    updateTextConversion();
  },
});
listEncodeOptions.push(checkboxUrlSafe.box);

const labelUrlSafe = new Label('URL 安全', {
  x: () => rightOf(checkboxUrlSafe.box, 7),
  y: () =>
    boxHeader.y()
    + 58
    + (isPhoneViewport() ? 43 : 13),
  fontSize: 12,
  color: COLORS.inkSoft,
  pointerEvents: 'auto',
  cursor: 'pointer',
  zIndex: 55,
});
labelUrlSafe.onClick = () => checkboxUrlSafe.toggle();
listEncodeOptions.push(labelUrlSafe);

const checkboxWrapOutput = new CheckboxControl({
  x: () => rightOf(labelUrlSafe, 12),
  y: () => checkboxUrlSafe.box.y(),
  checked: true,
  ariaLabel: '自动换行',
  zIndex: 54,
  onChange: (checked) => {
    stateApp.wrapOutput = checked;
    updateTextConversion();
  },
});
listEncodeOptions.push(checkboxWrapOutput.box);

const labelWrapOutput = new Label('自动换行', {
  x: () => rightOf(checkboxWrapOutput.box, 7),
  y: () => labelUrlSafe.y(),
  fontSize: 12,
  color: COLORS.inkSoft,
  pointerEvents: 'auto',
  cursor: 'pointer',
  zIndex: 55,
});
labelWrapOutput.onClick = () => checkboxWrapOutput.toggle();
listEncodeOptions.push(labelWrapOutput);

const groupEncodeOptions = new Group({ items: listEncodeOptions });
setVisibleWhen(
  groupEncodeOptions,
  () => stateApp.tab() === 'text' && stateApp.textMode() === 'encode',
);

function getTextToolbarBottom() {
  return boxHeader.y() + 58 + getToolbarHeight();
}

function getInputTitleY() {
  return getTextToolbarBottom() + 10;
}

function getOutputTitleY() {
  return isCompactViewport()
    ? getInputTitleY() + getInputPaneTitleHeight()
    : getInputTitleY();
}

function getPaneWidth() {
  return isCompactViewport()
    ? boxHeader.w()
    : (boxHeader.w() - 10) / 2;
}

function getInputPaneX() {
  return boxHeader.x();
}

function getOutputPaneX() {
  return isCompactViewport()
    ? boxHeader.x()
    : getInputPaneX() + getPaneWidth() + 10;
}

const boxInputTitle = new Box({
  x: getInputPaneX,
  y: getInputTitleY,
  w: getPaneWidth,
  h: getInputPaneTitleHeight,
  background: getPanelColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 44,
});
listHeaderText.push(boxInputTitle);

const labelInputTitle = new Label('输入', {
  x: () => boxInputTitle.x() + 16,
  y: () =>
    boxInputTitle.y()
    + (isPhoneViewport() ? 11 : 18),
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
  zIndex: 46,
});
listHeaderText.push(labelInputTitle);

const labelInputMeta = new Label({
  text: () => stateApp.inputMeta(),
  x: () => rightOf(labelInputTitle, 12),
  y: () =>
    boxInputTitle.y()
    + (isPhoneViewport() ? 13 : 20),
  fontSize: 11,
  color: COLORS.inkFaint,
  whiteSpace: 'nowrap',
  zIndex: 46,
});
listHeaderText.push(labelInputMeta);

function getSmallButtonY(titleBox) {
  return () =>
    titleBox.y()
    + (isPhoneViewport()
      ? 8
      : centerOffset(titleBox.h(), 34));
}

const buttonUpload = createToolbarButtonSmall(
  '上传',
  '上传文件',
  () => fileInput.open(),
);
buttonUpload.box.setStyle(new Style({
  x: () =>
    leftOf(buttonSampleText.box, buttonUpload.box, 6),
  y: getSmallButtonY(boxInputTitle),
  zIndex: 48,
}));
listHeaderText.push(buttonUpload.box);

const buttonSampleText = createToolbarButtonSmall(
  '示例',
  '载入示例',
  () => loadTextSample(),
);
buttonSampleText.box.setStyle(new Style({
  x: () => leftOf(buttonClearText.box, buttonSampleText.box, 6),
  y: getSmallButtonY(boxInputTitle),
  zIndex: 48,
}));
listHeaderText.push(buttonSampleText.box);

const buttonClearText = createToolbarButtonSmall(
  '清空',
  '清空文本',
  () => clearTextEditor(),
);
buttonClearText.box.setStyle(new Style({
  x: () =>
    boxInputTitle.x() + boxInputTitle.w() - 16 - buttonClearText.box.w(),
  y: getSmallButtonY(boxInputTitle),
  zIndex: 48,
}));
listHeaderText.push(buttonClearText.box);

const boxOutputTitle = new Box({
  x: getOutputPaneX,
  y: getOutputTitleY,
  w: getPaneWidth,
  h: getOutputPaneTitleHeight,
  background: getPanelColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 44,
});
listHeaderText.push(boxOutputTitle);

const labelOutputTitle = new Label('输出', {
  x: () => boxOutputTitle.x() + 16,
  y: () =>
    boxOutputTitle.y()
    + (isPhoneViewport() ? 11 : 18),
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
  zIndex: 46,
});
listHeaderText.push(labelOutputTitle);

const labelOutputMeta = new Label({
  text: () => stateApp.outputMeta(),
  x: () => rightOf(labelOutputTitle, 12),
  y: () =>
    boxOutputTitle.y()
    + (isPhoneViewport() ? 13 : 20),
  fontSize: 11,
  color: COLORS.inkFaint,
  whiteSpace: 'nowrap',
  zIndex: 46,
});
listHeaderText.push(labelOutputMeta);

const getControlRowY = () =>
  boxOutputTitle.y()
  + (isPhoneViewport() ? 43 : 12);
const getSelectWidth = () => 96;
const getRangeWidth = () => (isPhoneViewport() ? 72 : 80);
const getNumberWidth = () => 54;
const getControlGap = () => 5;
const getControlGroupGap = () => 12;

const labelOutputFont = new Label('字体', {
  x: () =>
    isPhoneViewport()
      ? boxOutputTitle.x() + 16
      : leftOf(selectOutputFont.box, labelOutputFont, getControlGap()),
  y: () => getControlRowY() + 8,
  fontSize: 11,
  color: COLORS.inkSoft,
  zIndex: 47,
});
listHeaderText.push(labelOutputFont);

const selectOutputFont = new SelectControl({
  x: () =>
    isPhoneViewport()
      ? rightOf(labelOutputFont, getControlGap())
      : leftOf(
          labelOutputFontSize,
          selectOutputFont.box,
          getControlGroupGap(),
        ),
  y: getControlRowY,
  w: getSelectWidth,
  h: 30,
  ariaLabel: '输出字体',
  zIndex: 48,
  options: [
    { value: 'default', label: '默认字体' },
    { value: 'songti', label: '宋体' },
  ],
  value: 'default',
  onChange: (value) => {
    stateApp.outputFontFamily = value;
    applyTextOutputStyle();
  },
});
listHeaderText.push(selectOutputFont.box);

const labelOutputFontSize = new Label('字号', {
  x: () =>
    isPhoneViewport()
      ? rightOf(selectOutputFont.box, getControlGroupGap())
      : leftOf(
          rangeOutputFontSize.box,
          labelOutputFontSize,
          getControlGap(),
        ),
  y: () => getControlRowY() + 8,
  fontSize: 11,
  color: COLORS.inkSoft,
  zIndex: 47,
});
listHeaderText.push(labelOutputFontSize);

const rangeOutputFontSize = new RangeControl({
  x: () =>
    isPhoneViewport()
      ? rightOf(labelOutputFontSize, getControlGap())
      : leftOf(
          labelOutputFontSizeValue,
          rangeOutputFontSize.box,
          getControlGap(),
        ),
  y: () =>
    getControlRowY() + (30 - 18) / 2,
  w: getRangeWidth,
  h: 18,
  ariaLabel: '输出字号',
  zIndex: 48,
  min: 10,
  max: 32,
  step: 1,
  value: 13,
  onInput: (value) => setOutputFontSize(value),
});
listHeaderText.push(rangeOutputFontSize.box);

const labelOutputFontSizeValue = new Label({
  text: () => `${stateApp.outputFontSize()}px`,
  x: () =>
    isPhoneViewport()
      ? rightOf(rangeOutputFontSize.box, getControlGap())
      : leftOf(
          labelOutputLineHeight,
          labelOutputFontSizeValue,
          getControlGroupGap(),
        ),
  y: () => getControlRowY() + 8,
  fontSize: 11,
  color: COLORS.ink,
  whiteSpace: 'nowrap',
  zIndex: 47,
});
labelOutputFontSizeValue.w = 30;
listHeaderText.push(labelOutputFontSizeValue);

const labelOutputLineHeight = new Label('行距', {
  x: () =>
    isPhoneViewport()
      ? boxOutputTitle.x() + 16
      : leftOf(
          numberOutputLineHeight.box,
          labelOutputLineHeight,
          getControlGap(),
        ),
  y: () =>
    getControlRowY() + (isPhoneViewport() ? 42 : 0) + 8,
  fontSize: 11,
  color: COLORS.inkSoft,
  zIndex: 47,
});
listHeaderText.push(labelOutputLineHeight);

const numberOutputLineHeight = new NumberControl({
  x: () =>
    isPhoneViewport()
      ? rightOf(labelOutputLineHeight, getControlGap())
      : leftOf(
          buttonCopyOutput.box,
          numberOutputLineHeight.box,
          getControlGroupGap(),
        ),
  y: () =>
    getControlRowY() + (isPhoneViewport() ? 42 : 0),
  w: getNumberWidth,
  h: 30,
  ariaLabel: '输出行距',
  zIndex: 48,
  min: 1,
  max: 3,
  step: 0.05,
  value: 1.75,
  onInput: (value) => setOutputLineHeight(value),
  onChange: (value) => commitOutputLineHeight(value),
});
listHeaderText.push(numberOutputLineHeight.box);

const buttonCopyOutput = createToolbarButtonSmall(
  '复制',
  '复制结果',
  () => {
    copyText(textOutput.element?.value ?? '', '结果已复制');
  },
);
buttonCopyOutput.box.setStyle(new Style({
  x: () =>
    boxOutputTitle.x()
    + boxOutputTitle.w()
    - 16
    - buttonCopyOutput.box.w(),
  y: () =>
    isPhoneViewport()
      ? getControlRowY() + 84
      : getSmallButtonY(boxOutputTitle)(),
  zIndex: 48,
}));
listHeaderText.push(buttonCopyOutput.box);

const groupHeaderText = new Group({ items: listHeaderText });
setVisibleWhen(groupHeaderText, () => stateApp.tab() === 'text');

const buttonAnalyze = createToolbarButton('开始解析', {
  variant: 'primary',
  onClick: () => analyzeInspectInput(),
});
const buttonLoadInspectSample = createToolbarButton('载入示例', {
  variant: 'ghost',
  onClick: () => loadInspectSample(),
});
const buttonDownloadInspect = createToolbarButton('下载原始文件', {
  variant: 'secondary',
  onClick: () => downloadInspectBytes(),
});
const buttonCopyInspect = createToolbarButton('复制 Base64', {
  variant: 'primary',
  onClick: () => {
    if (!currentInspect) {
      showToast('请先解析 Base64 内容', true);
      return;
    }
    copyText(currentInspect.base64, '规范化 Base64 已复制');
  },
});

function getInspectActionY(row = 0) {
  return boxHeader.y() + 58 + (row === 0 ? 9 : 47);
}

buttonAnalyze.box.setStyle(new Style({
  x: () =>
    boxHeader.x() + boxHeader.w() - 14 - buttonAnalyze.box.w(),
  y: () => getInspectActionY(0),
  zIndex: 52,
}));
buttonLoadInspectSample.box.setStyle(new Style({
  x: () => leftOf(buttonAnalyze.box, buttonLoadInspectSample.box, 8),
  y: () => getInspectActionY(0),
  zIndex: 52,
}));
buttonCopyInspect.box.setStyle(new Style({
  x: () =>
    isPhoneViewport()
      ? boxHeader.x() + boxHeader.w() - 14 - buttonCopyInspect.box.w()
      : leftOf(
          buttonLoadInspectSample.box,
          buttonCopyInspect.box,
          16,
        ),
  y: () =>
    isPhoneViewport() ? getInspectActionY(1) : getInspectActionY(0),
  zIndex: 52,
}));
buttonDownloadInspect.box.setStyle(new Style({
  x: () => leftOf(buttonCopyInspect.box, buttonDownloadInspect.box, 8),
  y: () => buttonCopyInspect.box.y(),
  zIndex: 52,
}));

const groupInspectResultActions = new Group({
  download: buttonDownloadInspect.box,
  copy: buttonCopyInspect.box,
});
setVisibleWhen(
  groupInspectResultActions,
  () => stateApp.tab() === 'inspect' && stateApp.inspectReady(),
);

const groupHeaderInspect = new Group({
  analyze: buttonAnalyze.box,
  sample: buttonLoadInspectSample.box,
  resultActions: groupInspectResultActions,
});
setVisibleWhen(groupHeaderInspect, () => stateApp.tab() === 'inspect');

const fileInput = new FileControl({
  accept: 'text/*,.txt,.json,.xml,.csv,.svg,.html,.js,.css,.md',
  onChange: (file) => loadTextFile(file),
});

function getEditorHeight() {
  if (isCompactViewport()) {
    return isPhoneViewport() ? 220 : 230;
  }
  return Math.max(
    360,
    Math.min(620, viewport.h() - 230),
  );
}

function getSplitLeftWidth() {
  const available = getPageWidth() - 12;
  const minWidth = Math.min(240, available / 2);
  const maxWidth = Math.max(minWidth, available - minWidth);
  const preferred =
    stateApp.splitWidth() > 0
      ? stateApp.splitWidth()
      : available / 2;
  return clamp(preferred, minWidth, maxWidth);
}

const listTextPanel = [];

const boxInputPane = new Box({
  x: () => boxTextPanel.x() + 1,
  y: () => boxTextPanel.y() + 1,
  w: () =>
    isCompactViewport() ? getPageWidth() - 2 : getSplitLeftWidth(),
  h: getEditorHeight,
  background: getControlSurface,
  pointerEvents: 'none',
  zIndex: 2,
});
listTextPanel.push(boxInputPane);

const boxOutputPane = new Box({
  x: () =>
    isCompactViewport()
      ? boxTextPanel.x() + 1
      : rightOf(boxRail, 0),
  y: () =>
    isCompactViewport()
      ? boxTextPanel.y() + 1 + getEditorHeight() + 52
      : boxTextPanel.y() + 1,
  w: () =>
    isCompactViewport()
      ? getPageWidth() - 2
      : boxTextPanel.w() - 2 - getSplitLeftWidth() - 10,
  h: getEditorHeight,
  background: getControlSurface,
  pointerEvents: 'none',
  zIndex: 2,
});
listTextPanel.push(boxOutputPane);

function getEditorBottom() {
  return boxTextPanel.y()
    + 1
    + (isCompactViewport()
      ? getEditorHeight() * 2 + 52
      : getEditorHeight());
}

const boxRail = new Box({
  x: () =>
    isCompactViewport()
      ? boxTextPanel.x() + 1
      : boxInputPane.x() + getSplitLeftWidth(),
  y: () =>
    isCompactViewport()
      ? boxInputPane.y() + getEditorHeight()
      : boxTextPanel.y() + 1,
  w: () =>
    isCompactViewport() ? getPageWidth() - 2 : 10,
  h: () =>
    isCompactViewport() ? 52 : getEditorHeight(),
  background: COLORS.surfaceMuted,
  borderColor: getBorderColor,
  borderWidth: 1,
  cursor: () =>
    isCompactViewport() ? 'row-resize' : 'col-resize',
  tabIndex: 0,
  role: 'separator',
  ariaLabel: '调整左右面板宽度',
  zIndex: 4,
});
boxRail.onDoubleClick = () => {
  if (!isCompactViewport()) {
    stateApp.splitWidth = 0;
  }
};
boxRail.onKeyDown = (event) => {
  if (
    isCompactViewport()
    || !['ArrowLeft', 'ArrowRight'].includes(event.key)
  ) {
    return;
  }
  const next =
    getSplitLeftWidth() + (event.key === 'ArrowLeft' ? -16 : 16);
  stateApp.splitWidth = next;
  event.preventDefault();
};
boxRail.onPointerDown = (event) => {
  if (isCompactViewport() || event.button !== 0) {
    return;
  }
  const startX = event.clientX;
  const startWidth = getSplitLeftWidth();
  const handleMove = (moveEvent) => {
    stateApp.splitWidth = startWidth + moveEvent.clientX - startX;
  };
  const handleUp = () => {
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleUp);
  };
  window.addEventListener('pointermove', handleMove);
  window.addEventListener('pointerup', handleUp);
  window.addEventListener('pointercancel', handleUp);
  event.preventDefault();
};
listTextPanel.push(boxRail);

const textInput = new TextAreaControl({
  x: () => boxInputPane.x(),
  y: () => boxInputPane.y(),
  w: () => boxInputPane.w(),
  h: () => boxInputPane.h(),
  ariaLabel: '文本转换输入',
  placeholder: '粘贴 Base64 或 Data URL…',
  background: 'var(--bk-surface)',
  fontFamily: FONT_MONO,
  onInput: () => updateTextConversion(),
  onKeyDown: (event, element) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = element.selectionStart;
      const end = element.selectionEnd;
      element.setRangeText('  ', start, end, 'end');
      updateTextConversion();
    }
  },
  onDropFile: (file) => loadTextFile(file),
});
listTextPanel.push(textInput.box);

const textOutput = new TextAreaControl({
  x: () => boxOutputPane.x(),
  y: () => boxOutputPane.y(),
  w: () => boxOutputPane.w(),
  h: () => boxOutputPane.h(),
  ariaLabel: '文本转换输出',
  readOnly: true,
  background: 'var(--bk-surface)',
  fontFamily: FONT_SANS,
  color: COLORS.inkStrong,
});
listTextPanel.push(textOutput.box);

const boxStatusText = new Box({
  x: () => boxTextPanel.x() + 1,
  y: getEditorBottom,
  w: () => boxTextPanel.w() - 2,
  h: 38,
  background: () =>
    stateApp.statusIsError() ? '#f0f0f0' : COLORS.surfaceMuted,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 3,
});
listTextPanel.push(boxStatusText);

const boxStatusDotText = new Box({
  x: () => boxStatusText.x() + 14,
  y: () => boxStatusText.y() + 15,
  w: 7,
  h: 7,
  background: COLORS.ink,
  pointerEvents: 'none',
  zIndex: 4,
});
listTextPanel.push(boxStatusDotText);

const labelStatusText = new Label({
  text: () => stateApp.status(),
  x: () => boxStatusText.x() + 31,
  y: () => boxStatusText.y() + 10,
  fontSize: 12,
  color: () => (stateApp.statusIsError() ? COLORS.ink : COLORS.inkFaint),
  whiteSpace: 'nowrap',
  zIndex: 5,
});
listTextPanel.push(labelStatusText);

const boxTextPanel = new Box({
  x: getPageX,
  y: getTextContentTop,
  w: getPageWidth,
  h: () =>
    2
    + (isCompactViewport()
      ? getEditorHeight() * 2 + 52
      : getEditorHeight())
    + (stateApp.status() ? 38 : 0),
  background: getPanelColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 1,
});
listTextPanel.unshift(boxTextPanel);

const groupStatusText = new Group({
  bar: boxStatusText,
  dot: boxStatusDotText,
  label: labelStatusText,
});
setVisibleWhen(groupStatusText, () => Boolean(stateApp.status()));

const groupTextPanel = new Group({
  panel: boxTextPanel,
  items: listTextPanel.filter((item) => item !== boxTextPanel),
  statusGroup: groupStatusText,
});
setVisibleWhen(groupTextPanel, () => stateApp.tab() === 'text');

let currentInspect = null;

function getInspectInputHeight() {
  return isPhoneViewport() ? 210 : 220;
}

function getMetricGridHeight() {
  return isPhoneViewport() ? 117 : 66;
}

function getMetricCellHeight() {
  return isPhoneViewport() ? 56 : 64;
}

function getPreviewStageHeight() {
  return isPhoneViewport() ? 300 : 360;
}

function getDetailPaneHeight() {
  return 50 + getPreviewStageHeight();
}

function getDetailStackHeight() {
  return isCompactViewport()
    ? getDetailPaneHeight() * 2 + 12
    : getDetailPaneHeight();
}

function getInspectResultHeight() {
  return (
    getMetricGridHeight()
    + 12
    + getDetailStackHeight()
  );
}

function getInspectPanelHeight() {
  const inputHeight = getInspectInputHeight();
  if (stateApp.inspectReady()) {
    return inputHeight + getInspectResultHeight() + 34;
  }
  if (stateApp.inspectError()) {
    return inputHeight + 40;
  }
  return inputHeight + 2;
}

const listInspectPanel = [];
const listInspectResult = [];

const boxInspectPanel = new Box({
  x: getPageX,
  y: getInspectContentTop,
  w: getPageWidth,
  h: getInspectPanelHeight,
  background: getPanelColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 1,
});
listInspectPanel.push(boxInspectPanel);

const inspectInput = new TextAreaControl({
  x: () => boxInspectPanel.x() + 1,
  y: () => boxInspectPanel.y() + 1,
  w: () => boxInspectPanel.w() - 2,
  h: getInspectInputHeight,
  ariaLabel: '待解析的 Base64 内容',
  placeholder: '粘贴 Base64 或 Data URL…',
  background: 'var(--bk-muted-bg)',
  fontFamily: FONT_MONO,
  onKeyDown: (event) => {
    if (
      (event.ctrlKey || event.metaKey)
      && event.key === 'Enter'
    ) {
      analyzeInspectInput();
    }
  },
});
listInspectPanel.push(inspectInput.box);

function getInspectInputBottom() {
  return boxInspectPanel.y() + 1 + getInspectInputHeight();
}

const boxInspectResult = new Box({
  x: () => boxInspectPanel.x() + 16,
  y: () => getInspectInputBottom() + 16,
  w: () => boxInspectPanel.w() - 32,
  h: getInspectResultHeight,
  pointerEvents: 'none',
  zIndex: 2,
});
listInspectResult.push(boxInspectResult);

const boxMetrics = new Box({
  x: () => boxInspectResult.x(),
  y: () => boxInspectResult.y(),
  w: () => boxInspectResult.w(),
  h: getMetricGridHeight,
  background: getBorderColor,
  borderColor: getBorderColor,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 2,
});
listInspectResult.push(boxMetrics);

function getMetricCellX(index) {
  return () => {
    if (!isPhoneViewport()) {
      const width = (boxMetrics.w() - 5) / 4;
      return boxMetrics.x() + 1 + index * (width + 1);
    }
    const width = (boxMetrics.w() - 3) / 2;
    return boxMetrics.x() + 1 + (index % 2) * (width + 1);
  };
}

function getMetricCellY(index) {
  return () => {
    if (!isPhoneViewport()) {
      return boxMetrics.y() + 1;
    }
    const height = (boxMetrics.h() - 3) / 2;
    return boxMetrics.y() + 1 + Math.floor(index / 2) * (height + 1);
  };
}

function getMetricCellWidth() {
  return () => {
    if (isPhoneViewport()) {
      return (boxMetrics.w() - 3) / 2;
    }
    return (boxMetrics.w() - 5) / 4;
  };
}

function createMetricBox(index, caption, textValue) {
  const box = new Box({
    x: getMetricCellX(index),
    y: getMetricCellY(index),
    w: getMetricCellWidth(),
    h: () => {
      if (isPhoneViewport()) {
        return (boxMetrics.h() - 3) / 2;
      }
      return boxMetrics.h() - 2;
    },
    background: COLORS.surfaceMuted,
    pointerEvents: 'none',
    zIndex: 3,
  });
  const labelCaption = new Label(caption, {
    x: () => box.x() + 16,
    y: () => box.y() + 12,
    fontSize: 10,
    color: COLORS.inkFaint,
    zIndex: 4,
  });
  const labelValue = new Label({
    text: textValue,
    x: () => box.x() + 16,
    y: () => box.y() + 29,
    fontSize: 13,
    fontWeight: 700,
    whiteSpace: 'nowrap',
    zIndex: 4,
  });
  listInspectResult.push(box, labelCaption, labelValue);
  return box;
}

createMetricBox(0, '检测类型', () => stateApp.inspectType());
createMetricBox(1, '解码大小', () => stateApp.inspectSize());
createMetricBox(2, 'Base64 长度', () => stateApp.inspectLength());
createMetricBox(3, '文本编码', () => stateApp.inspectEncoding());

function getDetailLayout() {
  const width = boxInspectResult.w();
  const columnGap = 12;
  const firstWidth = (width - columnGap) * 0.6;
  const secondWidth = width - columnGap - firstWidth;
  return {
    x: boxInspectResult.x(),
    y: boxMetrics.y() + boxMetrics.h() + 12,
    firstWidth,
    secondWidth,
    columnGap,
  };
}

const boxPreviewPane = new Box({
  x: () => getDetailLayout().x,
  y: () => getDetailLayout().y,
  w: () =>
    isCompactViewport()
      ? boxInspectResult.w()
      : getDetailLayout().firstWidth,
  h: getDetailPaneHeight,
  background: COLORS.surface,
  borderColor: getBorderColor(),
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 2,
});
listInspectResult.push(boxPreviewPane);

const boxPreviewHead = new Box({
  x: () => boxPreviewPane.x() + 1,
  y: () => boxPreviewPane.y() + 1,
  w: () => boxPreviewPane.w() - 2,
  h: 48,
  background: COLORS.surfaceMuted,
  borderColor: getBorderColor(),
  borderWidth: 0,
  pointerEvents: 'none',
  zIndex: 3,
});
listInspectResult.push(boxPreviewHead);

const labelPreviewTitle = new Label('内容预览', {
  x: () => boxPreviewHead.x() + 13,
  y: () => boxPreviewHead.y() + 14,
  fontSize: 14,
  fontWeight: 700,
  zIndex: 4,
});
listInspectResult.push(labelPreviewTitle);

const boxMimeChip = new Box({
  w: () => labelMimeChip.w() + 14,
  h: 24,
  x: () =>
    boxPreviewHead.x() + boxPreviewHead.w() - 13 - boxMimeChip.w(),
  y: () => boxPreviewHead.y() + 12,
  background: COLORS.active,
  borderColor: getBorderColor(),
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 4,
});
const labelMimeChip = new Label({
  text: () => stateApp.inspectMime(),
  x: () => boxMimeChip.x() + 7,
  y: () => centerInY(boxMimeChip, labelMimeChip),
  fontSize: 9,
  fontWeight: 700,
  letterSpacing: 0.7,
  color: COLORS.inkStrong,
  whiteSpace: 'nowrap',
  zIndex: 5,
});
listInspectResult.push(boxMimeChip, labelMimeChip);

const inspectPreview = new ContentControl({
  x: () => boxPreviewPane.x() + 1,
  y: () => boxPreviewPane.y() + 49,
  w: () => boxPreviewPane.w() - 2,
  h: () => boxPreviewPane.h() - 50,
  tagName: 'div',
  padding: '16px',
  background: 'var(--bk-preview-bg)',
  color: COLORS.ink,
  fontFamily: FONT_SANS,
  fontSize: 12,
  lineHeight: 1.7,
  whiteSpace: 'normal',
});
listInspectResult.push(inspectPreview.box);

const boxHexPane = new Box({
  x: () =>
    isCompactViewport()
      ? getDetailLayout().x
      : getDetailLayout().x
        + getDetailLayout().firstWidth
        + getDetailLayout().columnGap,
  y: () =>
    isCompactViewport()
      ? getDetailLayout().y + getDetailPaneHeight() + 12
      : getDetailLayout().y,
  w: () =>
    isCompactViewport()
      ? boxInspectResult.w()
      : getDetailLayout().secondWidth,
  h: getDetailPaneHeight,
  background: COLORS.surface,
  borderColor: getBorderColor(),
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 2,
});
listInspectResult.push(boxHexPane);

const boxHexHead = new Box({
  x: () => boxHexPane.x() + 1,
  y: () => boxHexPane.y() + 1,
  w: () => boxHexPane.w() - 2,
  h: 48,
  background: COLORS.surfaceMuted,
  pointerEvents: 'none',
  zIndex: 3,
});
listInspectResult.push(boxHexHead);

const labelHexTitle = new Label('字节概览', {
  x: () => boxHexHead.x() + 13,
  y: () => boxHexHead.y() + 14,
  fontSize: 14,
  fontWeight: 700,
  zIndex: 4,
});
const labelHexHint = new Label('前 256 字节', {
  x: () => boxHexHead.x() + boxHexHead.w() - 13 - labelHexHint.w(),
  y: () => boxHexHead.y() + 17,
  fontSize: 11,
  color: COLORS.inkFaint,
  zIndex: 4,
});
listInspectResult.push(labelHexTitle, labelHexHint);

const inspectHex = new ContentControl({
  x: () => boxHexPane.x() + 1,
  y: () => boxHexPane.y() + 49,
  w: () => boxHexPane.w() - 2,
  h: () => boxHexPane.h() - 50,
  tagName: 'pre',
  padding: '16px',
  background: 'var(--bk-hex-bg)',
  color: '#333333',
  fontFamily: FONT_MONO,
  fontSize: 10,
  lineHeight: 1.75,
  whiteSpace: 'pre',
});
listInspectResult.push(inspectHex.box);

const groupInspectResult = new Group({ items: listInspectResult });
setVisibleWhen(groupInspectResult, () => stateApp.inspectReady());

const boxInspectError = new Box({
  x: () => boxInspectPanel.x() + 1,
  y: getInspectInputBottom,
  w: () => boxInspectPanel.w() - 2,
  h: 38,
  background: '#f0f0f0',
  borderColor: getBorderColor(),
  borderWidth: 0,
  pointerEvents: 'none',
  zIndex: 2,
});
const boxInspectErrorDot = new Box({
  x: () => boxInspectError.x() + 14,
  y: () => boxInspectError.y() + 15,
  w: 7,
  h: 7,
  background: COLORS.ink,
  pointerEvents: 'none',
  zIndex: 3,
});
const labelInspectError = new Label({
  text: () => stateApp.inspectError(),
  x: () => boxInspectError.x() + 31,
  y: () => boxInspectError.y() + 10,
  fontSize: 12,
  color: COLORS.ink,
  zIndex: 4,
});
const groupInspectError = new Group({
  bar: boxInspectError,
  dot: boxInspectErrorDot,
  label: labelInspectError,
});
setVisibleWhen(groupInspectError, () => Boolean(stateApp.inspectError()));

const groupInspectPanel = new Group({
  panel: boxInspectPanel,
  input: inspectInput.box,
  errorGroup: groupInspectError,
  resultGroup: groupInspectResult,
});
setVisibleWhen(groupInspectPanel, () => stateApp.tab() === 'inspect');

const labelToast = new Label({
  text: () => stateApp.toastText(),
  x: () => centerInX(boxToast, labelToast),
  y: () => centerInY(boxToast, labelToast),
  fontSize: 12,
  color: COLORS.surface,
  whiteSpace: 'nowrap',
  zIndex: 102,
});
const boxToast = new Box({
  x: () => viewport.w() - 24 - boxToast.w(),
  y: () => viewport.h() - 24 - boxToast.h(),
  w: () => labelToast.w() + 28,
  h: 42,
  background: () =>
    stateApp.toastIsError() ? COLORS.inkStrong : COLORS.ink,
  borderColor: () =>
    stateApp.toastIsError() ? COLORS.inkStrong : COLORS.ink,
  borderWidth: 1,
  pointerEvents: 'none',
  zIndex: 100,
});
const groupToast = new Group({ box: boxToast, label: labelToast });
setVisibleWhen(groupToast, () => stateApp.toastVisible());

function centerInX(reference, target) {
  return (
    reference.x()
    + centerOffset(reference.w(), target.w())
  );
}

let toastTimer = null;

function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  stateApp.toastText = message;
  stateApp.toastVisible = true;
  stateApp.toastIsError = Boolean(isError);
  toastTimer = setTimeout(() => {
    stateApp.toastVisible = false;
  }, 2200);
}

async function copyText(value, successMessage = '已复制') {
  if (!value) {
    showToast('没有可复制的内容', true);
    return;
  }
  try {
    await navigator.clipboard.writeText(value);
    showToast(successMessage);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    showToast(
      copied ? successMessage : '复制失败，请手动选择内容',
      !copied,
    );
  }
}

function setTab(name) {
  stateApp.tab = name;
}

function setUiStyle(style) {
  stateApp.uiStyle = style === 'flat' ? 'flat' : 'standard';
  try {
    localStorage.setItem(KEY_UI_STYLE, stateApp.uiStyle());
  } catch {
    // Keep switching usable when storage is blocked.
  }
  setRootTheme();
}

function setTextMode(mode) {
  stateApp.textMode = mode;
  textInput.setPlaceholder(
    mode === 'encode'
      ? '在这里输入要编码的文本…'
      : '粘贴 Base64 或 Data URL…',
  );
  updateTextConversion();
}

function setTextStatus(message, isError = false) {
  stateApp.status = message;
  stateApp.statusIsError = Boolean(isError);
}

function updateTextConversion() {
  const input = textInput.element?.value ?? '';
  const mode = stateApp.textMode();
  let output = '';
  let status = '';

  try {
    if (!input) {
      output = '';
      stateApp.inputMeta = '0 字符 · 0 字节';
    } else if (mode === 'encode') {
      const bytes = encoder.encode(input);
      let encoded = bytesToBase64(bytes);
      if (stateApp.urlSafe()) {
        encoded = toUrlSafe(encoded);
      }
      output = stateApp.wrapOutput()
        ? wrapBase64(encoded)
        : encoded;
      stateApp.inputMeta =
        `${formatNumber(input.length)} 字符 · `
        + `${formatNumber(bytes.length)} 字节`;
    } else {
      const bytes = base64ToBytes(input);
      output = decoderLoose.decode(bytes);
      stateApp.inputMeta =
        `${formatNumber(input.replace(/\s+/g, '').length)} 字符 · `
        + `${formatNumber(bytes.length)} 字节`;
    }
  } catch (error) {
    if (mode === 'encode') {
      const bytes = encoder.encode(input);
      stateApp.inputMeta =
        `${formatNumber(input.length)} 字符 · `
        + `${formatNumber(bytes.length)} 字节`;
    } else {
      stateApp.inputMeta =
        `${formatNumber(input.replace(/\s+/g, '').length)} 字符`;
    }
    status = `转换失败：${error.message}`;
  }

  textOutput.setValue(output);
  stateApp.outputMeta =
    mode === 'encode'
      ? `${formatNumber(output.replace(/\s+/g, '').length)} 字符`
      : `${formatNumber(output.length)} 字符`;
  setTextStatus(status, Boolean(status));
}

function loadTextSample() {
  textInput.setValue(
    stateApp.textMode() === 'encode'
      ? 'Base64 让中文、Emoji 🚀 与二进制数据安全地穿行于文本世界。'
      : '5pys5ZywIEJhc2U2NCDlt6XkvZzlj7Ag4oCUIOe8lueggeOAgeino+eggeS4juaWh+S7tuajgOafpeOAgui/meauteaWh+acrOWcqOa1j+iniOWZqOWGhei/kOihjOOAgg==',
  );
  updateTextConversion();
}

function clearTextEditor() {
  textInput.setValue('');
  textOutput.setValue('');
  updateTextConversion();
  textInput.focus();
}

async function loadTextFile(file) {
  if (!file) {
    return;
  }
  try {
    textInput.setValue(await file.text());
    updateTextConversion();
    textInput.focus();
    showToast(`已载入 ${file.name}`);
  } catch (error) {
    showToast(`无法读取文件：${error.message}`, true);
  }
}

function setOutputFontSize(rawValue) {
  const value = clamp(Number(rawValue), 10, 32);
  if (!Number.isFinite(value)) {
    return;
  }
  stateApp.outputFontSize = value;
  applyTextOutputStyle();
}

function setOutputLineHeight(rawValue) {
  const value = clamp(Number(rawValue), 1, 3);
  if (!Number.isFinite(value)) {
    return;
  }
  stateApp.outputLineHeight = value;
  applyTextOutputStyle();
}

function commitOutputLineHeight(rawValue) {
  const value = clamp(Number(rawValue), 1, 3);
  const next = Number.isFinite(value) ? value : 1.75;
  stateApp.outputLineHeight = next;
  numberOutputLineHeight.setValue(next);
  applyTextOutputStyle();
}

function applyTextOutputStyle() {
  const family =
    stateApp.outputFontFamily() === 'songti'
      ? '"SimSun", "宋体", serif'
      : FONT_SANS;
  textOutput.setTextStyle({
    fontFamily: family,
    fontSize: stateApp.outputFontSize(),
    lineHeight: stateApp.outputLineHeight(),
  });
}

function appendTextPreview(text) {
  const pre = document.createElement('pre');
  pre.style.margin = '0';
  pre.style.whiteSpace = 'pre-wrap';
  pre.style.wordBreak = 'break-word';
  pre.style.fontFamily = FONT_SANS;
  pre.style.fontSize = '12px';
  pre.style.lineHeight = '1.7';
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      pre.textContent = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      pre.textContent = text;
    }
  } else {
    pre.textContent = text;
  }
  return pre;
}

function createPreviewMessage(title, message) {
  const wrapper = document.createElement('div');
  wrapper.style.minHeight = '240px';
  wrapper.style.height = '100%';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';
  wrapper.style.gap = '8px';
  wrapper.style.textAlign = 'center';
  wrapper.style.color = COLORS.inkFaint;
  const symbol = document.createElement('div');
  symbol.textContent = '01';
  symbol.style.fontFamily = FONT_MONO;
  symbol.style.fontSize = '24px';
  symbol.style.color = COLORS.inkSoft;
  const strong = document.createElement('strong');
  strong.textContent = title;
  strong.style.fontSize = '13px';
  strong.style.color = COLORS.inkSoft;
  const span = document.createElement('span');
  span.textContent = message;
  span.style.maxWidth = '260px';
  span.style.fontSize = '11px';
  wrapper.append(symbol, strong, span);
  return wrapper;
}

function renderInspectPreview(result) {
  if (!inspectPreview.element) {
    return;
  }
  inspectPreview.replaceChildren();
  if (result.kind === 'image') {
    const image = document.createElement('img');
    image.alt = 'Base64 解码预览';
    image.src =
      `data:${result.mime};base64,${bytesToBase64(result.bytes)}`;
    image.style.maxWidth = '100%';
    image.style.maxHeight = '100%';
    image.style.display = 'block';
    image.style.margin = 'auto';
    image.style.objectFit = 'contain';
    image.addEventListener(
      'error',
      () => {
        inspectPreview.replaceChildren(
          createPreviewMessage(
            '无法渲染图像',
            '文件字节有效，可下载后使用本地应用打开。',
          ),
        );
      },
      { once: true },
    );
    inspectPreview.replaceChildren(image);
    return;
  }
  if (result.kind === 'text') {
    try {
      const text = decoderFatal.decode(result.bytes);
      inspectPreview.replaceChildren(
        appendTextPreview(text.slice(0, 30000)),
      );
      return;
    } catch {
      // Fall through for invalid UTF-8 data declared as text.
    }
  }
  inspectPreview.replaceChildren(
    createPreviewMessage(
      '二进制内容',
      '当前格式不支持文本预览，可下载原始文件查看。',
    ),
  );
}

function analyzeInspectInput() {
  const source = inspectInput.element?.value ?? '';
  stateApp.inspectError = '';
  stateApp.inspectReady = false;
  if (!source.trim()) {
    currentInspect = null;
    stateApp.inspectError = '请先粘贴 Base64 内容';
    return;
  }

  try {
    const explicitMime = isDataUrl(source) ? getDataUrlMime(source) : '';
    const bytes = base64ToBytes(source);
    const detection = detectContent(bytes, explicitMime);
    let encoding = 'UTF-8';
    try {
      decoderFatal.decode(bytes);
    } catch {
      encoding = '二进制';
    }
    const cleanedLength = source
      .replace(/^data:[^,]*,/i, '')
      .replace(/\s+/g, '')
      .length;
    currentInspect = {
      ...detection,
      base64: bytesToBase64(bytes),
      bytes,
      source,
      encoding,
      cleanedLength,
    };

    stateApp.inspectType = currentInspect.label;
    stateApp.inspectSize = formatBytes(bytes.length);
    stateApp.inspectLength = formatNumber(cleanedLength);
    stateApp.inspectEncoding = encoding;
    stateApp.inspectMime = currentInspect.mime;
    renderInspectPreview(currentInspect);
    inspectHex.setText(createHexDump(bytes));
    stateApp.inspectReady = true;
  } catch (error) {
    currentInspect = null;
    stateApp.inspectReady = false;
    stateApp.inspectError = error.message;
    inspectPreview.replaceChildren();
    inspectHex.setText('');
  }
}

function loadInspectSample() {
  inspectInput.setValue(
    'data:application/json;base64,eyJ0b29sIjoiQmFzZTY0IFdvcmtiZW5jaCIsImxvY2FsIjp0cnVlLCJmZWF0dXJlcyI6WyJlbmNvZGUiLCJkZWNvZGUiLCJpbnNwZWN0Il0sInN0YXR1cyI6InJlYWR5In0=',
  );
  analyzeInspectInput();
}

function downloadInspectBytes() {
  if (!currentInspect) {
    showToast('请先解析 Base64 内容', true);
    return;
  }
  const extension = getMimeExtension(currentInspect.mime);
  const blob = new Blob([currentInspect.bytes], {
    type: currentInspect.mime,
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download =
    `decoded-content${extension ? `.${extension}` : '.bin'}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

document.addEventListener('keydown', (event) => {
  if (
    (event.ctrlKey || event.metaKey)
    && event.key.toLowerCase() === 'k'
  ) {
    event.preventDefault();
    textInput.focus();
  }
});

mount({ scroll: true });
setRootTheme();
textInput.setPlaceholder('粘贴 Base64 或 Data URL…');
applyTextOutputStyle();
updateTextConversion();
