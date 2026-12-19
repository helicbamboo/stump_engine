import { runtime } from '../core/runtime.js';

const DEFAULT_FONT_FAMILY =
  '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
const DEFAULT_WHITE_SPACE = 'pre-wrap';
const DEFAULT_OVERFLOW_WRAP = 'anywhere';

let probe = null;

function numeric(value, fallback) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function wrapWidthOf(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
}

function createProbe() {
  const element = document.createElement('div');
  element.setAttribute('aria-hidden', 'true');
  element.dataset.fuiMeasure = '';
  element.style.display = 'block';
  element.style.position = 'fixed';
  element.style.left = '-100000px';
  element.style.top = '0';
  element.style.boxSizing = 'border-box';
  element.style.width = 'max-content';
  element.style.height = 'auto';
  element.style.margin = '0';
  element.style.padding = '0';
  element.style.border = '0';
  element.style.visibility = 'hidden';
  element.style.pointerEvents = 'none';
  element.style.textAlign = 'left';
  element.style.zIndex = '-1';
  return element;
}

function configureProbe(element, text, style) {
  const content = String(text ?? '');
  const fontSize = Math.max(0, numeric(style.fontSize, 16));
  const lineHeight = Math.max(0, numeric(style.lineHeight, 1.35));
  const letterSpacing = numeric(style.letterSpacing, 0);
  const weight = style.fontWeight ?? 400;
  const fontStyle = style.fontStyle || 'normal';
  const fontFamily = style.fontFamily || DEFAULT_FONT_FAMILY;
  const whiteSpace = String(style.whiteSpace ?? DEFAULT_WHITE_SPACE);
  const overflowWrap = String(style.overflowWrap ?? DEFAULT_OVERFLOW_WRAP);

  if (element.textContent !== content) {
    element.textContent = content;
  }
  element.style.fontFamily = String(fontFamily);
  element.style.fontSize = `${fontSize}px`;
  element.style.fontWeight = String(weight);
  element.style.fontStyle = String(fontStyle);
  element.style.lineHeight = String(lineHeight);
  element.style.letterSpacing = `${letterSpacing}px`;
  element.style.whiteSpace = whiteSpace;
  element.style.overflowWrap = overflowWrap;

  return {
    lineBox: fontSize * lineHeight,
    wrapWidth: wrapWidthOf(style.wrapWidth),
  };
}

function measureWithProbe(element, text, style = {}) {
  const { lineBox, wrapWidth } = configureProbe(element, text, style);

  element.style.width = 'max-content';
  const naturalRect = element.getBoundingClientRect();
  const naturalWidth = Math.ceil(naturalRect.width);
  const naturalHeight = naturalRect.height;

  if (wrapWidth !== null) {
    element.style.width = `${wrapWidth}px`;
  }
  const wrappedHeight =
    wrapWidth === null
      ? naturalHeight
      : element.getBoundingClientRect().height;

  return {
    width:
      wrapWidth === null
        ? naturalWidth
        : Math.min(naturalWidth, wrapWidth),
    height: Math.max(lineBox, wrappedHeight),
  };
}

export function installBrowserMetrics(host = null) {
  if (typeof document === 'undefined') {
    return;
  }
  if (!probe || probe.ownerDocument !== document) {
    probe = createProbe();
  }
  if (!probe.isConnected) {
    const parent = host || document.body || document.documentElement;
    parent?.appendChild(probe);
  }
  runtime.setMetrics((text, style) => measureWithProbe(probe, text, style));
}
