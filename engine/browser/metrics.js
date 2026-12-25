import { runtime } from '../core/runtime.js';
import { setInlineHtml } from './inline-text.js';
import {
  listTagName,
  normalizeListItems,
  setNativeListItems,
} from './native-list.js';

const DEFAULT_FONT_FAMILY =
  '"Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
const DEFAULT_WHITE_SPACE = 'pre-wrap';
const DEFAULT_OVERFLOW_WRAP = 'anywhere';
const NATURAL_CACHE_LIMIT = 1000;
const WRAP_CACHE_LIMIT = 2000;
const LIST_CACHE_LIMIT = 500;

let probe = null;
let probeStyleSignature = null;
let probeContentSignature = null;
let cacheDocument = null;
const naturalCache = new Map();
const wrapCache = new Map();
const listProbes = new Map();
const listNaturalCache = new Map();
const listWrapCache = new Map();

const UNITLESS_STYLES = new Set([
  'animationIterationCount',
  'flex',
  'flexGrow',
  'flexShrink',
  'fontWeight',
  'lineHeight',
  'opacity',
  'order',
  'zIndex',
]);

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

function textMeasurementKey(text, style, richText) {
  return JSON.stringify([
    text,
    richText,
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

function configureProbe(element, content, style, richText) {
  const contentSignature = JSON.stringify([richText, content]);
  if (contentSignature !== probeContentSignature) {
    if (richText) {
      setInlineHtml(element, content);
    } else {
      element.textContent = content;
    }
    probeContentSignature = contentSignature;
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

function toStylePropertyName(property) {
  if (property.startsWith('--') || property.includes('-')) {
    return property;
  }
  return property;
}

function styleValue(property, value) {
  if (
    typeof value === 'number'
    && Number.isFinite(value)
    && !property.startsWith('--')
    && !UNITLESS_STYLES.has(property)
  ) {
    return `${value}px`;
  }
  return String(value);
}

function createListProbe(tagName) {
  return document.createElement(tagName);
}

function ensureListProbe(tagName, host) {
  let element = listProbes.get(tagName);
  if (!element || element.ownerDocument !== document) {
    element = createListProbe(tagName);
    element.dataset.fuiListProbe = '';
    listProbes.set(tagName, element);
  }
  if (!element.isConnected) {
    const parent = host || document.body || document.documentElement;
    parent?.appendChild(element);
  }
  return element;
}

function configureListProbe(element, items, style) {
  const contentSignature = JSON.stringify(items);
  if (element.dataset.fuiItems !== contentSignature) {
    setNativeListItems(element, items);
    element.dataset.fuiItems = contentSignature;
  }
  const styleSignature = JSON.stringify(style);
  if (element.dataset.fuiStyle === styleSignature) {
    return;
  }
  element.style.cssText = [
    'position:fixed',
    'left:-100000px',
    'top:0',
    'visibility:hidden',
    'pointer-events:none',
    'z-index:-1',
    'display:block',
    'box-sizing:border-box',
    'margin:0',
    'padding:0',
    'border:0',
    'height:auto',
  ].join(';');
  for (const [property, value] of Object.entries(style)) {
    if (value === null || value === undefined) {
      continue;
    }
    element.style[toStylePropertyName(property)] = styleValue(property, value);
  }
  element.dataset.fuiStyle = styleSignature;
}

function measureWithListProbe(
  items,
  style = {},
  options = {},
  host = null,
) {
  const normalizedItems = normalizeListItems(items);
  const ordered = options.ordered === true;
  const tagName = listTagName(ordered);
  const normalizedStyle = {
    fontSize: 16,
    lineHeight: 1.35,
    fontFamily: DEFAULT_FONT_FAMILY,
    ...style,
  };
  const key = JSON.stringify([
    ordered,
    normalizedItems,
    normalizedStyle,
  ]);
  let natural = readCached(listNaturalCache, key);

  if (!natural) {
    const element = ensureListProbe(tagName, host);
    configureListProbe(element, normalizedItems, normalizedStyle);
    element.style.width = 'max-content';
    const rect = element.getBoundingClientRect();
    natural = {
      width: Math.ceil(rect.width),
      height: Math.max(
        Math.max(0, numeric(normalizedStyle.fontSize, 16))
          * Math.max(0, numeric(normalizedStyle.lineHeight, 1.35)),
        rect.height,
      ),
    };
    writeCached(listNaturalCache, key, natural, LIST_CACHE_LIMIT);
  }

  const { wrapWidth } = options;
  if (wrapWidth === null || wrapWidth === undefined || wrapWidth === '') {
    return natural;
  }
  const width = Math.max(0, numeric(wrapWidth, natural.width));
  const wrapKey = `${key}\u0000${width}`;
  let height = readCached(listWrapCache, wrapKey);
  if (height === null) {
    const element = ensureListProbe(tagName, host);
    configureListProbe(element, normalizedItems, normalizedStyle);
    element.style.width = `${width}px`;
    height = Math.max(
      Math.max(0, numeric(normalizedStyle.fontSize, 16))
        * Math.max(0, numeric(normalizedStyle.lineHeight, 1.35)),
      element.getBoundingClientRect().height,
    );
    writeCached(listWrapCache, wrapKey, height, LIST_CACHE_LIMIT);
  }
  return {
    width: Math.min(natural.width, width),
    height,
  };
}

function measureWithProbe(element, text, style = {}, options = {}) {
  const content = String(text ?? '');
  const richText = options.richText === true;
  const normalized = normalizeTextStyle(style);
  const naturalKey = textMeasurementKey(content, normalized, richText);
  let natural = readCached(naturalCache, naturalKey);
  if (!natural) {
    configureProbe(element, content, normalized, richText);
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
    configureProbe(element, content, normalized, richText);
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
    listNaturalCache.clear();
    listWrapCache.clear();
    listProbes.clear();
    probeStyleSignature = null;
    probeContentSignature = null;
  }
  if (!probe || probe.ownerDocument !== document) {
    probe = createProbe();
    probeStyleSignature = null;
    probeContentSignature = null;
  }
  if (!probe.isConnected) {
    const parent = host || document.body || document.documentElement;
    parent?.appendChild(probe);
  }
  runtime.setMetrics((text, style, options) =>
    measureWithProbe(probe, text, style, options),
  );
  runtime.setListMetrics((items, style, options) =>
    measureWithListProbe(items, style, options, host),
  );
}
