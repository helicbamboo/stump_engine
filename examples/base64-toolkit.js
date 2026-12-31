import {
  Box,
  Style,
  Text,
  downloadBlob,
  listenGlobal,
  mount,
  setDefaults,
  setStyleWhen,
  viewport,
  writeClipboardText,
} from '../engine/index.js';

import {
  Button,
  CheckboxInput,
  FilePicker,
  Group,
  ImageBox,
  NumberInput,
  RangeInput,
  SelectBox,
  StyleButton,
  TextArea,
  below,
  bottomEdge,
  centerInX,
  centerInY,
  centerOffset,
  clamp,
  fitWidth,
  insideRight,
  leftOf,
  rightEdge,
  rightOf,
  setButtonStyle,
  setStackX,
  setStackY,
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
  inspectHex: '',
  inspectPreviewMode: 'empty',
  inspectPreviewText: '',
  inspectPreviewImage: '',
  inspectPreviewTitle: '',
  inspectPreviewMessage: '',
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

function getBorderColor() {
  return isFlatUi() ? 'transparent' : COLORS.line;
}

function getStrongBorderColor() {
  return isFlatUi() ? 'transparent' : COLORS.lineStrong;
}

function getActiveColor() {
  return isFlatUi() ? COLORS.activeFlat : COLORS.surfaceMuted;
}

function getRangeAccent() {
  return isFlatUi() ? '#777777' : COLORS.ink;
}

function getPreviewColor() {
  return isFlatUi() ? COLORS.surface : '#fafafa';
}

function getHexColor() {
  return isFlatUi() ? COLORS.surface : '#f6f6f6';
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

function getDocumentHeaderTop() {
  return getShellTop() - getScrollY();
}

function getStickyHeaderY() {
  return Math.max(0, getDocumentHeaderTop());
}

function getContentTop() {
  return getDocumentHeaderTop() + boxHeader.h() - 1;
}

function createSurface(options = {}) {
  return new Box({
    background: getPanelColor,
    borderColor: getBorderColor,
    borderWidth: 1,
    pointerEvents: 'none',
    ...options,
  });
}

function getButtonPalette(variant = 'secondary') {
  return () => {
    if (variant === 'primary') {
      return {
        background: isFlatUi() ? COLORS.surface : COLORS.ink,
        hover: isFlatUi() ? COLORS.surfaceMuted : COLORS.inkStrong,
        pressed: isFlatUi() ? COLORS.activeFlat : '#222222',
        disabled: isFlatUi() ? '#eeeeee' : '#555555',
        color: isFlatUi() ? COLORS.ink : COLORS.surface,
        border: 'transparent',
      };
    }
    if (variant === 'ghost') {
      return {
        background: 'transparent',
        hover: COLORS.surfaceMuted,
        pressed: COLORS.activeFlat,
        color: COLORS.inkSoft,
        border: 'transparent',
      };
    }
    return {
      background: COLORS.surface,
      hover: COLORS.surfaceMuted,
      pressed: COLORS.activeFlat,
      color: COLORS.ink,
      border: getStrongBorderColor(),
    };
  };
}

function createButtonStyle(variant = 'secondary', small = false) {
  const palette = getButtonPalette(variant);
  return new StyleButton({
    box: {
      h: small ? 34 : 38,
      minWidth: 0,
      paddingX: small ? 9 : 14,
      borderWidth: 1,
      borderColor: getStrongBorderColor,
      palette,
      color: () => palette().color,
      shadow: 'none',
      focusColor: COLORS.ink,
    },
    label: {
      fontFamily: FONT_SANS,
      fontSize: small ? 11 : 12,
      fontWeight: 650,
      lineHeight: 1.2,
    },
  });
}

const styleButtons = {
  secondary: createButtonStyle(),
  primary: createButtonStyle('primary'),
  ghost: createButtonStyle('ghost'),
  small: createButtonStyle('secondary', true),
};

function createToolbarButton(text, options = {}) {
  const button = new Button(text, {
    ariaLabel: options.ariaLabel ?? text,
    zIndex: options.zIndex ?? (options.small ? 48 : 52),
  });
  setButtonStyle(
    button,
    options.small
      ? styleButtons.small
      : styleButtons[options.variant ?? 'secondary'],
  );
  if (options.onClick) {
    button.box.onClick = options.onClick;
  }
  return button;
}

function createToolbarButtonSmall(text, ariaLabel, onClick) {
  return createToolbarButton(text, { ariaLabel, onClick, small: true });
}

function createTabButton(text, isActive, onClick, options = {}) {
  const button = new Button(text, {
    minWidth: 0,
    h: 36,
    paddingX: 8,
    borderWidth: 1,
    shadow: 'none',
    focusColor: COLORS.ink,
    w: options.width,
    zIndex: 52,
    palette: () => ({
      background: isActive() ? getActiveColor() : 'transparent',
      hover: COLORS.surfaceMuted,
      pressed: COLORS.activeFlat,
      color: isActive() ? COLORS.ink : COLORS.inkSoft,
      border: getBorderColor(),
    }),
    color: () => (isActive() ? COLORS.ink : COLORS.inkSoft),
    fontSize: options.fontSize ?? (() => (isPhoneViewport() ? 12 : 13)),
    fontWeight: 600,
    lineHeight: 1.2,
  });
  button.box.onClick = onClick;
  return button;
}

const boxBackground = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: () => viewport.h(),
  background: COLORS.canvas,
  pointerEvents: 'none',
  zIndex: 0,
});

const boxHeader = createSurface({
  x: getPageX,
  y: getStickyHeaderY,
  w: getPageWidth,
  // Cover the following panel's top border so the shared edge stays one pixel.
  h: () => getHeaderHeight() + 1,
  zIndex: 40,
});

function getModeTabWidth() {
  return isPhoneViewport() ? 80 : 112;
}

const buttonTabText = createTabButton(
  '文本转换',
  () => stateApp.tab() === 'text',
  () => setTab('text'),
  { width: getModeTabWidth },
);
const buttonTabInspect = createTabButton(
  '内容解析',
  () => stateApp.tab() === 'inspect',
  () => setTab('inspect'),
  { width: getModeTabWidth },
);
buttonTabText.box
.insideLeft(boxHeader, () => (isPhoneViewport() ? 15 : 16))
.insideTop(boxHeader, 12);
buttonTabInspect.box.rightOf(buttonTabText.box, -1)
.insideTop(buttonTabText.box, 0);

function getStyleSwitchButtonWidth() {
  return isPhoneViewport() ? 42 : 54;
}

const buttonStyleStandard = createTabButton(
  '标准',
  () => stateApp.uiStyle() === 'standard',
  () => setUiStyle('standard'),
  { width: getStyleSwitchButtonWidth, fontSize: 12 },
);
const buttonStyleFlat = createTabButton(
  '平面',
  () => stateApp.uiStyle() === 'flat',
  () => setUiStyle('flat'),
  { width: getStyleSwitchButtonWidth, fontSize: 12 },
);
buttonStyleFlat.box.insideRight(boxHeader, 16)
.insideTop(boxHeader, 12);
buttonStyleStandard.box.leftOf(buttonStyleFlat.box, -1)
.insideTop(buttonStyleFlat.box, 0);

const buttonModeDecode = createTabButton(
  'Base64 → 文本',
  () => stateApp.textMode() === 'decode',
  () => setTextMode('decode'),
  { width: () => (isPhoneViewport() ? 101 : 128) },
);
const buttonModeEncode = createTabButton(
  '文本 → Base64',
  () => stateApp.textMode() === 'encode',
  () => setTextMode('encode'),
  { width: () => (isPhoneViewport() ? 101 : 128) },
);
buttonModeDecode.box
.insideLeft(boxHeader, () => (isPhoneViewport() ? 15 : 16))
.below(buttonTabText.box, 15);
buttonModeEncode.box.rightOf(buttonModeDecode.box, -1)
.insideTop(buttonModeDecode.box, 0);

const checkboxUrlSafe = new CheckboxInput({
  ariaLabel: 'URL 安全',
  zIndex: 54,
  onChange: () => {
    stateApp.urlSafe = checkboxUrlSafe.getChecked();
    updateTextConversion();
  },
});
const labelUrlSafe = new Text({
  text: 'URL 安全',
  fontSize: 12,
  color: COLORS.inkSoft,
  pointerEvents: 'auto',
  cursor: 'pointer',
  zIndex: 55,
});
labelUrlSafe.onClick = () => checkboxUrlSafe.toggle();

const checkboxWrapOutput = new CheckboxInput({
  checked: true,
  ariaLabel: '自动换行',
  zIndex: 54,
  onChange: () => {
    stateApp.wrapOutput = checkboxWrapOutput.getChecked();
    updateTextConversion();
  },
});
const labelWrapOutput = new Text({
  text: '自动换行',
  fontSize: 12,
  color: COLORS.inkSoft,
  pointerEvents: 'auto',
  cursor: 'pointer',
  zIndex: 55,
});
labelWrapOutput.onClick = () => checkboxWrapOutput.toggle();

const stackEncodeOptions = setStackX(
  [
    checkboxUrlSafe,
    labelUrlSafe,
    checkboxWrapOutput,
    labelWrapOutput,
  ],
  {
    x: () => rightOf(buttonModeEncode.box, 12),
    y: () => centerInY(buttonModeDecode.box, stackEncodeOptions),
    gaps: [7, 12, 7],
    align: 'center',
  },
);
setStyleWhen(
  stackEncodeOptions,
  isPhoneViewport,
  new Style({
    x: () => buttonModeDecode.box.x(),
    y: () => bottomEdge(buttonModeDecode.box, 2),
  }),
);

const groupEncodeOptions = new Group({ stack: stackEncodeOptions });
setVisibleWhen(
  groupEncodeOptions,
  () => stateApp.tab() === 'text' && stateApp.textMode() === 'encode',
);

function getTextTitleTop() {
  if (isPhoneViewport() && stateApp.textMode() === 'encode') {
    return bottomEdge(stackEncodeOptions, 19);
  }
  return bottomEdge(
    buttonModeDecode.box,
    isPhoneViewport() ? 17 : 15,
  );
}

const labelInputTitle = new Text({
  text: '输入',
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
  pointerEvents: 'none',
  zIndex: 46,
});

const labelInputMeta = new Text({
  text: () => stateApp.inputMeta(),
  fontSize: 11,
  color: COLORS.inkFaint,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  zIndex: 46,
});

const buttonUpload = createToolbarButtonSmall(
  '上传',
  '上传文件',
  () => fileInput.open(),
);
const buttonSampleText = createToolbarButtonSmall(
  '示例',
  '载入示例',
  () => loadTextSample(),
);
const buttonClearText = createToolbarButtonSmall(
  '清空',
  '清空文本',
  () => clearTextEditor(),
);
const stackInputButtons = setStackX(
  [buttonUpload.box, buttonSampleText.box, buttonClearText.box],
  {
    x: () => insideRight(textInput, stackInputButtons, 16),
    y: () =>
      getTextTitleTop() + (isPhoneViewport() ? 8 : 10),
    gap: 6,
    align: 'center',
  },
);
labelInputTitle.x = () => textInput.x() + 16;
labelInputTitle.y = () =>
  isPhoneViewport()
    ? getTextTitleTop() + 11
    : centerInY(stackInputButtons, labelInputTitle);
labelInputMeta.x = () => rightOf(labelInputTitle, 12);
labelInputMeta.y = () => centerInY(labelInputTitle, labelInputMeta);

function getInputTitleBottom() {
  return bottomEdge(
    stackInputButtons,
    isPhoneViewport() ? 14 : 12,
  );
}

function getOutputTitleTop() {
  return isCompactViewport()
    ? getInputTitleBottom()
    : getTextTitleTop();
}

const labelOutputTitle = new Text({
  text: '输出',
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
  pointerEvents: 'none',
  zIndex: 46,
});

const labelOutputMeta = new Text({
  text: () => stateApp.outputMeta(),
  fontSize: 11,
  color: COLORS.inkFaint,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  zIndex: 46,
});

const labelOutputFont = new Text({
  text: '字体',
  fontSize: 11,
  color: COLORS.inkSoft,
  pointerEvents: 'none',
  zIndex: 47,
});
const selectOutputFont = new SelectBox({
  w: 96,
  h: 30,
  ariaLabel: '输出字体',
  fontSize: 11,
  zIndex: 48,
  options: [
    { value: 'default', label: '默认字体' },
    { value: 'songti', label: '宋体' },
  ],
  value: 'default',
  border: () => `1px solid ${getBorderColor()}`,
  onChange: () => {
    stateApp.outputFontFamily = selectOutputFont.getValue();
  },
});

const labelOutputFontSize = new Text({
  text: '字号',
  fontSize: 11,
  color: COLORS.inkSoft,
  pointerEvents: 'none',
  zIndex: 47,
});
const rangeOutputFontSize = new RangeInput({
  w: () => (isPhoneViewport() ? 72 : 80),
  h: 18,
  ariaLabel: '输出字号',
  zIndex: 48,
  min: 10,
  max: 32,
  step: 1,
  value: 13,
  accentColor: getRangeAccent,
  onInput: () => setOutputFontSize(rangeOutputFontSize.getValue()),
});

const labelOutputFontSizeValue = new Text({
  text: () => `${stateApp.outputFontSize()}px`,
  w: 30,
  fontSize: 11,
  color: COLORS.ink,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  zIndex: 47,
});

const labelOutputLineHeight = new Text({
  text: '行距',
  fontSize: 11,
  color: COLORS.inkSoft,
  pointerEvents: 'none',
  zIndex: 47,
});
const numberOutputLineHeight = new NumberInput({
  w: 54,
  h: 30,
  ariaLabel: '输出行距',
  fontSize: 11,
  zIndex: 48,
  min: 1,
  max: 3,
  step: 0.05,
  value: 1.75,
  border: () => `1px solid ${getBorderColor()}`,
  onInput: () => setOutputLineHeight(numberOutputLineHeight.getValue()),
  onChange: () => {
    commitOutputLineHeight(numberOutputLineHeight.getValue());
  },
});

const buttonCopyOutput = createToolbarButtonSmall(
  '复制',
  '复制结果',
  () => {
    copyText(textOutput.getValue(), '结果已复制');
  },
);

const stackOutputFont = setStackX(
  [labelOutputFont, selectOutputFont],
  {
    gap: 5,
    align: 'center',
  },
);
const stackOutputFontSize = setStackX(
  [
    labelOutputFontSize,
    rangeOutputFontSize,
    labelOutputFontSizeValue,
  ],
  {
    gap: 5,
    align: 'center',
  },
);
const stackOutputLineHeight = setStackX(
  [labelOutputLineHeight, numberOutputLineHeight],
  {
    gap: 5,
    align: 'center',
  },
);

const stackOutputControls = setStackX(
  [
    stackOutputFont,
    stackOutputFontSize,
    stackOutputLineHeight,
    buttonCopyOutput.box,
  ],
  {
    x: () => insideRight(textOutput, stackOutputControls, 16),
    y: () => getOutputTitleTop() + 10,
    gap: 12,
    align: 'center',
  },
);
labelOutputTitle.x = () => textOutput.x() + 16;
labelOutputTitle.centerInY(stackOutputControls);
labelOutputMeta.x = () => rightOf(labelOutputTitle, 12);
labelOutputMeta.y = () => centerInY(labelOutputTitle, labelOutputMeta);

setStyleWhen(
  labelOutputTitle,
  isPhoneViewport,
  new Style({
    y: () => getOutputTitleTop() + 11,
  }),
);
setStyleWhen(
  stackOutputFont,
  isPhoneViewport,
  new Style({
    x: () => textOutput.x() + 16,
    y: () => below(labelOutputTitle, 14),
  }),
);
setStyleWhen(
  stackOutputFontSize,
  isPhoneViewport,
  new Style({
    x: () => rightOf(stackOutputFont, 12),
    y: () => stackOutputFont.y(),
  }),
);
setStyleWhen(
  stackOutputLineHeight,
  isPhoneViewport,
  new Style({
    x: () => textOutput.x() + 16,
    y: () => below(stackOutputFontSize, 12),
  }),
);
setStyleWhen(
  buttonCopyOutput.box,
  isPhoneViewport,
  new Style({
    x: () => insideRight(textOutput, buttonCopyOutput.box, 16),
    y: () => centerInY(stackOutputLineHeight, buttonCopyOutput.box),
  }),
);

const groupHeaderText = new Group({
  directionTabs: [
    buttonModeDecode.box,
    buttonModeEncode.box,
  ],
  encodeOptions: groupEncodeOptions,
  inputTitle: [labelInputTitle, labelInputMeta, stackInputButtons],
  outputTitle: [labelOutputTitle, labelOutputMeta, stackOutputControls],
});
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

buttonAnalyze.box.insideRight(boxHeader, 14)
.below(buttonTabText.box, 19);
buttonLoadInspectSample.box.leftOf(buttonAnalyze.box, 8)
.insideTop(buttonAnalyze.box, 0);

buttonCopyInspect.box.leftOf(buttonLoadInspectSample.box, 16)
.insideTop(buttonAnalyze.box, 0);
buttonDownloadInspect.box.leftOf(buttonCopyInspect.box, 8)
.insideTop(buttonCopyInspect.box, 0);
setStyleWhen(
  buttonCopyInspect.box,
  isPhoneViewport,
  new Style({
    x: () => insideRight(boxHeader, buttonCopyInspect.box, 14),
    y: () => bottomEdge(buttonAnalyze.box, 0),
  }),
);

const groupInspectResultActions = new Group({
  download: buttonDownloadInspect.box,
  copy: buttonCopyInspect.box,
});
setVisibleWhen(
  groupInspectResultActions,
  () => stateApp.tab() === 'inspect' && stateApp.inspectReady(),
);

const groupHeaderInspect = new Group({
  primary: [
    buttonLoadInspectSample.box,
    buttonAnalyze.box,
  ],
  resultActions: groupInspectResultActions,
});
setVisibleWhen(groupHeaderInspect, () => stateApp.tab() === 'inspect');

function getHeaderHeight() {
  if (stateApp.tab() === 'text') {
    return (
      bottomEdge(buttonCopyOutput.box, isPhoneViewport() ? 14 : 12)
      - boxHeader.y()
    );
  }
  const bottomButton =
    isPhoneViewport() && stateApp.inspectReady()
      ? buttonCopyInspect.box
      : buttonAnalyze.box;
  return (
    bottomEdge(bottomButton, isPhoneViewport() ? 11 : 7)
    - boxHeader.y()
  );
}

const fileInput = new FilePicker({
  accept: 'text/*,.txt,.json,.xml,.csv,.svg,.html,.js,.css,.md',
  onChange: () => {
    const file = fileInput.getFile();
    fileInput.clearFiles();
    loadTextFile(file);
  },
});

function getWideEditorHeight() {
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

class StatusBar {
  constructor(options) {
    const zIndex = options.zIndex ?? 3;
    this.box = createSurface({
      x: options.x,
      y: options.y,
      w: options.w,
      h: options.h ?? 38,
      background: options.background,
      borderWidth: options.borderWidth ?? 1,
      zIndex,
    });
    this.dot = new Box({
      w: 7,
      h: 7,
      background: COLORS.ink,
      pointerEvents: 'none',
      zIndex: zIndex + 1,
    });
    this.dot.insideLeft(this.box, 14)
    .centerInY(this.box);
    this.label = new Text({
      text: options.text,
      fontSize: 12,
      color: options.color,
      whiteSpace: options.whiteSpace,
      pointerEvents: 'none',
      zIndex: zIndex + 2,
    });
    this.label.rightOf(this.dot, 10)
    .centerInY(this.box);
    this.group = new Group(this);
  }
}

const textInput = new TextArea({
  x: () => boxTextPanel.x() + 1,
  y: () => boxTextPanel.y() + 1,
  w: getSplitLeftWidth,
  h: getWideEditorHeight,
  ariaLabel: '文本转换输入',
  placeholder: '粘贴 Base64 或 Data URL…',
  background: COLORS.surface,
  fontFamily: FONT_MONO,
  fontSize: 13,
  lineHeight: 1.75,
  onInput: () => updateTextConversion(),
  onKeyDown: (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      textInput.insertText('  ');
      updateTextConversion();
    }
  },
  onDropFile: (file) => loadTextFile(file),
});

const boxRail = new Box({
  x: () => rightOf(textInput, 0),
  y: () => textInput.y(),
  w: 10,
  h: getWideEditorHeight,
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

const textOutput = new TextArea({
  x: () =>
    rightOf(boxRail, 0),
  y: () => textInput.y(),
  w: () => rightEdge(boxTextPanel, -1) - textOutput.x(),
  h: getWideEditorHeight,
  ariaLabel: '文本转换输出',
  readOnly: true,
  background: COLORS.surface,
  fontFamily: () =>
    stateApp.outputFontFamily() === 'songti'
      ? '"SimSun", "宋体", serif'
      : FONT_SANS,
  fontSize: () => stateApp.outputFontSize(),
  lineHeight: () => stateApp.outputLineHeight(),
  color: COLORS.inkStrong,
});

setStyleWhen([textInput, textOutput], isCompactViewport, new Style({
  x: () => boxTextPanel.x() + 1,
  w: () => boxTextPanel.w() - 2,
  h: 230,
}));
setStyleWhen(boxRail, isCompactViewport, new Style({
  x: () => textInput.x(),
  y: () => below(textInput, 0),
  w: () => textInput.w(),
  h: 52,
}));
setStyleWhen(textOutput, isCompactViewport, new Style({
  y: () => below(boxRail, 0),
}));
setStyleWhen([textInput, textOutput], isPhoneViewport, new Style({
  h: 220,
}));

function getEditorBottom() {
  return bottomEdge(textOutput);
}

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
    stopMove();
    stopUp();
    stopCancel();
  };
  const stopMove = listenGlobal('pointermove', handleMove);
  const stopUp = listenGlobal('pointerup', handleUp);
  const stopCancel = listenGlobal('pointercancel', handleUp);
  event.preventDefault();
};

const statusText = new StatusBar({
  x: () => boxTextPanel.x() + 1,
  y: getEditorBottom,
  w: () => boxTextPanel.w() - 2,
  background: () =>
    stateApp.statusIsError() ? '#f0f0f0' : COLORS.surfaceMuted,
  text: () => stateApp.status(),
  color: () =>
    stateApp.statusIsError() ? COLORS.ink : COLORS.inkFaint,
  whiteSpace: 'nowrap',
  zIndex: 3,
});

const boxTextPanel = createSurface({
  x: getPageX,
  y: getContentTop,
  w: getPageWidth,
  h: () =>
    bottomEdge(
      stateApp.status() ? statusText.box : textOutput,
      1,
    ) - boxTextPanel.y(),
  zIndex: 1,
});

setVisibleWhen(
  statusText.group,
  () => Boolean(stateApp.status()),
);

const groupTextPanel = new Group({
  panel: boxTextPanel,
  input: textInput,
  output: textOutput,
  rail: boxRail,
  status: statusText.group,
});
setVisibleWhen(groupTextPanel, () => stateApp.tab() === 'text');

let currentInspect = null;

function getInspectContentWidth() {
  return boxInspectPanel.w() - 32;
}

class MetricCell {
  constructor(caption, textValue) {
    this.box = createSurface({
      w: () => (getInspectContentWidth() + 3) / 4,
      h: () => bottomEdge(this.labelValue, 12) - this.box.y(),
      background: COLORS.surfaceMuted,
      borderWidth: 1,
      zIndex: 3,
    });
    this.labelCaption = new Text({
      text: caption,
      fontSize: 10,
      color: COLORS.inkFaint,
      pointerEvents: 'none',
      zIndex: 4,
    });
    this.labelValue = new Text({
      text: textValue,
      fontSize: 13,
      fontWeight: 700,
      whiteSpace: 'nowrap',
      pointerEvents: 'none',
      zIndex: 4,
    });
    this.labelCaption.insideLeft(this.box, 16)
    .insideTop(this.box, 12);
    this.labelValue.x = () => this.labelCaption.x();
    this.labelValue.below(this.labelCaption, 2);
    this.group = new Group(this);
  }
}

class DetailPane {
  constructor(options) {
    this.box = createSurface({
      x: options.x,
      y: options.y,
      w: options.w,
      h: options.h,
      background: COLORS.surface,
      zIndex: 2,
    });
    this.head = createSurface({
      x: () => this.box.x() + 1,
      y: () => this.box.y() + 1,
      w: () => this.box.w() - 2,
      h: 48,
      background: COLORS.surfaceMuted,
      borderWidth: 0,
      zIndex: 3,
    });
    this.labelTitle = new Text({
      text: options.title,
      fontSize: 14,
      fontWeight: 700,
      pointerEvents: 'none',
      zIndex: 4,
    });
    this.labelTitle.insideLeft(this.head, 13)
    .centerInY(this.head);
    this.labelBadge = new Text({
      text: options.badge.text,
      fontSize: options.badge.chip ? 9 : 11,
      fontWeight: options.badge.chip ? 700 : 400,
      letterSpacing: options.badge.chip ? 0.7 : 0,
      color: options.badge.chip ? COLORS.inkStrong : COLORS.inkFaint,
      whiteSpace: options.badge.chip ? 'nowrap' : 'normal',
      pointerEvents: 'none',
      zIndex: options.badge.chip ? 5 : 4,
    });
    if (options.badge.chip) {
      this.boxBadge = createSurface({
        w: () => this.labelBadge.w() + 14,
        h: 24,
        background: COLORS.active,
        zIndex: 4,
      });
      this.boxBadge.insideRight(this.head, 13)
      .centerInY(this.head);
      this.labelBadge
        .insideRight(this.boxBadge, 7)
        .centerInY(this.boxBadge);
    } else {
      this.labelBadge.insideRight(this.head, 13)
      .centerInY(this.head);
    }
    this.content = new Box({
      x: () => this.box.x() + 1,
      y: () => bottomEdge(this.head),
      w: () => this.box.w() - 2,
      h: () => bottomEdge(this.box, -1) - this.content.y(),
      background: options.background,
      pointerEvents: 'none',
      zIndex: 3,
    });
    this.group = new Group(this);
  }
}

const boxInspectPanel = createSurface({
  x: getPageX,
  y: getContentTop,
  w: getPageWidth,
  h: () => getInspectPanelBottom() - boxInspectPanel.y(),
  zIndex: 1,
});

const inspectInput = new TextArea({
  x: () => boxInspectPanel.x() + 1,
  y: () => boxInspectPanel.y() + 1,
  w: () => boxInspectPanel.w() - 2,
  h: 220,
  ariaLabel: '待解析的 Base64 内容',
  placeholder: '粘贴 Base64 或 Data URL…',
  background: COLORS.surfaceMuted,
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
setStyleWhen(inspectInput, isPhoneViewport, new Style({ h: 210 }));

const metricCells = [
  new MetricCell('检测类型', () => stateApp.inspectType()),
  new MetricCell('解码大小', () => stateApp.inspectSize()),
  new MetricCell('Base64 长度', () => stateApp.inspectLength()),
  new MetricCell('文本编码', () => stateApp.inspectEncoding()),
];

metricCells[0].box.insideLeft(boxInspectPanel, 16)
.below(inspectInput, 16);
metricCells[1].box.rightOf(metricCells[0].box, -1)
.insideTop(metricCells[0].box);
metricCells[2].box.rightOf(metricCells[1].box, -1)
.insideTop(metricCells[0].box);
metricCells[3].box.rightOf(metricCells[2].box, -1)
.insideTop(metricCells[0].box);

setStyleWhen(
  metricCells.map((cell) => cell.box),
  isPhoneViewport,
  new Style({
    w: () => (getInspectContentWidth() + 1) / 2,
  }),
);
setStyleWhen(metricCells[2].box, isPhoneViewport, new Style({
  x: () => metricCells[0].box.x(),
  y: () => below(metricCells[0].box, -1),
}));
setStyleWhen(metricCells[3].box, isPhoneViewport, new Style({
  x: () => metricCells[1].box.x(),
  y: () => metricCells[2].box.y(),
}));

const detailPreview = new DetailPane({
  x: () => boxInspectPanel.x() + 16,
  y: () => below(metricCells[0].box, 12),
  w: () => (getInspectContentWidth() - 12) * 0.6,
  h: 410,
  title: '内容预览',
  badge: {
    text: () => stateApp.inspectMime(),
    chip: true,
  },
  background: getPreviewColor,
});

const detailHex = new DetailPane({
  x: () => rightOf(detailPreview.box, 12),
  y: () => detailPreview.box.y(),
  w: () => (getInspectContentWidth() - 12) * 0.4,
  h: 410,
  title: '字节概览',
  badge: {
    text: '前 256 字节',
    chip: false,
  },
  background: getHexColor,
});

setStyleWhen(detailPreview.box, isCompactViewport, new Style({
  y: () => below(metricCells[2].box, 12),
  w: () => getInspectContentWidth(),
}));
setStyleWhen(detailHex.box, isCompactViewport, new Style({
  x: () => detailPreview.box.x(),
  y: () => below(detailPreview.box, 12),
  w: () => getInspectContentWidth(),
}));
setStyleWhen(
  [detailPreview.box, detailHex.box],
  isPhoneViewport,
  new Style({ h: 350 }),
);

const inspectPreviewText = new TextArea({
  x: () => detailPreview.content.x(),
  y: () => detailPreview.content.y(),
  w: () => detailPreview.content.w(),
  h: () => detailPreview.content.h(),
  ariaLabel: '内容文本预览',
  readOnly: true,
  value: () => stateApp.inspectPreviewText(),
  padding: 16,
  background: getPreviewColor,
  color: COLORS.ink,
  fontFamily: FONT_SANS,
  fontSize: 12,
  lineHeight: 1.7,
  zIndex: 4,
});
const groupInspectPreviewText = new Group(inspectPreviewText);
setVisibleWhen(
  groupInspectPreviewText,
  () => stateApp.inspectPreviewMode() === 'text',
);

const inspectPreviewImage = new ImageBox({
  x: () => detailPreview.content.x() + 16,
  y: () => detailPreview.content.y() + 16,
  w: () => detailPreview.content.w() - 32,
  h: () => detailPreview.content.h() - 32,
  ariaLabel: 'Base64 解码预览',
  alt: 'Base64 解码预览',
  src: () => stateApp.inspectPreviewImage(),
  fit: 'contain',
  zIndex: 4,
  onError: () => {
    stateApp.inspectPreviewMode = 'message';
    stateApp.inspectPreviewTitle = '无法渲染图像';
    stateApp.inspectPreviewMessage =
      '文件字节有效，可下载后使用本地应用打开。';
  },
});
const groupInspectPreviewImage = new Group(inspectPreviewImage);
setVisibleWhen(
  groupInspectPreviewImage,
  () => stateApp.inspectPreviewMode() === 'image',
);

const labelInspectPreviewSymbol = new Text({
  text: '01',
  fontFamily: FONT_MONO,
  fontSize: 24,
  color: COLORS.inkSoft,
  pointerEvents: 'none',
  zIndex: 4,
});
const labelInspectPreviewTitle = new Text({
  text: () => stateApp.inspectPreviewTitle(),
  fontSize: 13,
  fontWeight: 700,
  color: COLORS.inkSoft,
  pointerEvents: 'none',
  zIndex: 4,
});
const labelInspectPreviewMessage = new Text({
  text: () => stateApp.inspectPreviewMessage(),
  maxWidth: 260,
  fontSize: 11,
  color: COLORS.inkFaint,
  align: 'center',
  pointerEvents: 'none',
  zIndex: 4,
});
const stackInspectPreviewMessage = setStackY(
  [
    labelInspectPreviewSymbol,
    labelInspectPreviewTitle,
    labelInspectPreviewMessage,
  ],
  {
    x: () =>
      centerInX(detailPreview.content, stackInspectPreviewMessage),
    y: () =>
      centerInY(detailPreview.content, stackInspectPreviewMessage),
    gap: 8,
    align: 'center',
  },
);
const groupInspectPreviewMessage = new Group({
  stack: stackInspectPreviewMessage,
});
setVisibleWhen(
  groupInspectPreviewMessage,
  () => stateApp.inspectPreviewMode() === 'message',
);

detailPreview.previewText = inspectPreviewText;
detailPreview.previewImage = inspectPreviewImage;
detailPreview.previewMessage = groupInspectPreviewMessage;
detailPreview.group.refresh();

const inspectHex = new TextArea({
  x: () => detailHex.content.x(),
  y: () => detailHex.content.y(),
  w: () => detailHex.content.w(),
  h: () => detailHex.content.h(),
  ariaLabel: '字节概览',
  readOnly: true,
  wrap: 'off',
  value: () => stateApp.inspectHex(),
  padding: 16,
  background: getHexColor,
  color: '#333333',
  fontFamily: FONT_MONO,
  fontSize: 10,
  lineHeight: 1.75,
  zIndex: 4,
});
detailHex.editor = inspectHex;
detailHex.group.refresh();

const groupInspectResult = new Group({
  metrics: metricCells,
  preview: detailPreview,
  hex: detailHex,
});
setVisibleWhen(groupInspectResult, () => stateApp.inspectReady());

const statusInspectError = new StatusBar({
  x: () => boxInspectPanel.x() + 1,
  y: () => bottomEdge(inspectInput),
  w: () => boxInspectPanel.w() - 2,
  h: 38,
  background: '#f0f0f0',
  borderWidth: 0,
  zIndex: 2,
  text: () => stateApp.inspectError(),
  color: COLORS.ink,
});
setVisibleWhen(
  statusInspectError.group,
  () => Boolean(stateApp.inspectError()),
);

function getInspectPanelBottom() {
  if (stateApp.inspectReady()) {
    return bottomEdge(detailHex.box, 16);
  }
  if (stateApp.inspectError()) {
    return bottomEdge(statusInspectError.box, 1);
  }
  return bottomEdge(inspectInput, 1);
}

const groupInspectPanel = new Group({
  panel: boxInspectPanel,
  input: inspectInput,
  error: statusInspectError,
  result: groupInspectResult,
});
setVisibleWhen(groupInspectPanel, () => stateApp.tab() === 'inspect');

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
const labelToast = new Text({
  text: () => stateApp.toastText(),
  fontSize: 12,
  color: COLORS.surface,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  zIndex: 102,
})
.centerInX(boxToast)
.centerInY(boxToast);
const groupToast = new Group({ box: boxToast, label: labelToast });
setVisibleWhen(groupToast, () => stateApp.toastVisible());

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
    await writeClipboardText(value);
    showToast(successMessage);
  } catch {
    showToast('复制失败，请手动选择内容', true);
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
  const input = textInput.getValue();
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
}

function setOutputLineHeight(rawValue) {
  const value = clamp(Number(rawValue), 1, 3);
  if (!Number.isFinite(value)) {
    return;
  }
  stateApp.outputLineHeight = value;
}

function commitOutputLineHeight(rawValue) {
  const value = clamp(Number(rawValue), 1, 3);
  const next = Number.isFinite(value) ? value : 1.75;
  stateApp.outputLineHeight = next;
  numberOutputLineHeight.setValue(next);
}

function renderInspectPreview(result) {
  stateApp.inspectPreviewImage = '';
  stateApp.inspectPreviewText = '';
  stateApp.inspectPreviewTitle = '';
  stateApp.inspectPreviewMessage = '';
  if (!result) {
    stateApp.inspectPreviewMode = 'empty';
    return;
  }
  if (result.kind === 'image') {
    stateApp.inspectPreviewImage =
      `data:${result.mime};base64,${bytesToBase64(result.bytes)}`;
    stateApp.inspectPreviewMode = 'image';
    return;
  }
  if (result.kind === 'text') {
    try {
      const decoded = decoderFatal.decode(result.bytes);
      const text = decoded.slice(0, 30000);
      const trimmed = text.trim();
      let preview = text;
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          preview = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          // Keep non-JSON text unchanged.
        }
      }
      stateApp.inspectPreviewText = preview;
      stateApp.inspectPreviewMode = 'text';
      return;
    } catch {
      // Fall through for invalid UTF-8 data declared as text.
    }
  }
  stateApp.inspectPreviewTitle = '二进制内容';
  stateApp.inspectPreviewMessage =
    '当前格式不支持文本预览，可下载原始文件查看。';
  stateApp.inspectPreviewMode = 'message';
}

function analyzeInspectInput() {
  const source = inspectInput.getValue();
  stateApp.inspectError = '';
  stateApp.inspectReady = false;
  stateApp.inspectHex = '';
  renderInspectPreview(null);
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
    stateApp.inspectHex = createHexDump(bytes);
    stateApp.inspectReady = true;
  } catch (error) {
    currentInspect = null;
    stateApp.inspectReady = false;
    stateApp.inspectError = error.message;
    stateApp.inspectHex = '';
    renderInspectPreview(null);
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
  downloadBlob(
    `decoded-content${extension ? `.${extension}` : '.bin'}`,
    blob,
  );
}

listenGlobal('keydown', (event) => {
  if (
    (event.ctrlKey || event.metaKey)
    && event.key.toLowerCase() === 'k'
  ) {
    event.preventDefault();
    textInput.focus();
  }
});

mount({ scroll: true });
textInput.setPlaceholder('粘贴 Base64 或 Data URL…');
updateTextConversion();
