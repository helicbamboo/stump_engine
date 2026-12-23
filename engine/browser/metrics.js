import { runtime } from '../core/runtime.js';

const DEFAULT_FONT_FAMILY =
  '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
const DEFAULT_WHITE_SPACE = 'pre-wrap';
const DEFAULT_OVERFLOW_WRAP = 'anywhere';
const NATURAL_CACHE_LIMIT = 1000;
const WRAP_CACHE_LIMIT = 2000;

let probe = null;
let probeStyleSignature = null;
let cacheDocument = null;
const naturalCache = new Map();
const wrapCache = new Map();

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

function normalizeTextStyle(style) {
  const fontSize = Math.max(0, numeric(style.fontSize, 16));
  const lineHeight = Math.max(0, numeric(style.lineHeight, 1.35));
  return {
    fontSize,
    lineHeight,
    letterSpacing: numeric(style.letterSpacing, 0),
    fontWeight: String(style.fontWeight ?? 400),
    fontStyle: String(style.fontStyle || 'normal'),
    fontFamily: String(style.fontFamily || DEFAULT_FONT_FAMILY),
    whiteSpace: String(style.whiteSpace ?? DEFAULT_WHITE_SPACE),
    overflowWrap: String(style.overflowWrap ?? DEFAULT_OVERFLOW_WRAP),
    wrapWidth: wrapWidthOf(style.wrapWidth),
  };
}

function textMeasurementKey(text, style) {
  return JSON.stringify([
    text,
    style.fontFamily,
    style.fontSize,
    style.fontWeight,
    style.fontStyle,
    style.lineHeight,
    style.letterSpacing,
    style.whiteSpace,
    style.overflowWrap,
  ]);
}

function readCached(cache, key) {
  if (!cache.has(key)) {
    return null;
  }
  const value = cache.get(key);
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function writeCached(cache, key, value, limit) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) {
    cache.delete(cache.keys().next().value);
  }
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

function configureProbe(element, content, style) {
  if (element.textContent !== content) {
    element.textContent = content;
  }
  const styleSignature = JSON.stringify([
    style.fontFamily,
    style.fontSize,
    style.fontWeight,
    style.fontStyle,
    style.lineHeight,
    style.letterSpacing,
    style.whiteSpace,
    style.overflowWrap,
  ]);
  if (styleSignature !== probeStyleSignature) {
    element.style.fontFamily = style.fontFamily;
    element.style.fontSize = `${style.fontSize}px`;
    element.style.fontWeight = style.fontWeight;
    element.style.fontStyle = style.fontStyle;
    element.style.lineHeight = String(style.lineHeight);
    element.style.letterSpacing = `${style.letterSpacing}px`;
    element.style.whiteSpace = style.whiteSpace;
    element.style.overflowWrap = style.overflowWrap;
    probeStyleSignature = styleSignature;
  }
}

function measureWithProbe(element, text, style = {}) {
  const content = String(text ?? '');
  const normalized = normalizeTextStyle(style);
  const naturalKey = textMeasurementKey(content, normalized);
  let natural = readCached(naturalCache, naturalKey);
  if (!natural) {
    configureProbe(element, content, normalized);
    element.style.width = 'max-content';
    const rect = element.getBoundingClientRect();
    natural = {
      width: Math.ceil(rect.width),
      height: Math.max(
        normalized.fontSize * normalized.lineHeight,
        rect.height,
      ),
    };
    writeCached(naturalCache, naturalKey, natural, NATURAL_CACHE_LIMIT);
  }

  const { wrapWidth } = normalized;
  if (wrapWidth === null) {
    return natural;
  }

  const wrapKey = `${naturalKey}\u0000${wrapWidth}`;
  let wrappedHeight = readCached(wrapCache, wrapKey);
  if (wrappedHeight === null) {
    configureProbe(element, content, normalized);
    element.style.width = `${wrapWidth}px`;
    wrappedHeight = Math.max(
      normalized.fontSize * normalized.lineHeight,
      element.getBoundingClientRect().height,
    );
    writeCached(wrapCache, wrapKey, wrappedHeight, WRAP_CACHE_LIMIT);
  }

  return {
    width: Math.min(natural.width, wrapWidth),
    height: wrappedHeight,
  };
}

export function installBrowserMetrics(host = null) {
  if (typeof document === 'undefined') {
    return;
  }
  if (cacheDocument !== document) {
    cacheDocument = document;
    naturalCache.clear();
    wrapCache.clear();
    probeStyleSignature = null;
  }
  if (!probe || probe.ownerDocument !== document) {
    probe = createProbe();
    probeStyleSignature = null;
  }
  if (!probe.isConnected) {
    const parent = host || document.body || document.documentElement;
    parent?.appendChild(probe);
  }
  runtime.setMetrics((text, style) => measureWithProbe(probe, text, style));
}
