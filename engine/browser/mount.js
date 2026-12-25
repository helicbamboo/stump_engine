import { getInternal } from '../core/component.js';
import { forEachForm } from '../core/forms.js';
import {
  bindNativeExecutor,
  resolveNativeListStyles,
  setViewportScrollY,
  viewport,
} from '../core/primitives.js';
import { runtime } from '../core/runtime.js';
import { setInlineHtml } from './inline-text.js';
import { listTagName, setNativeListItems } from './native-list.js';
import { installBrowserMetrics } from './metrics.js';

const STYLE_ID = 'stump_engine-style';
const ROOT_ID = 'stump_engine-root';
const ENGINE_STYLE = `
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #ffffff;
}
#${ROOT_ID} {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #ffffff;
  isolation: isolate;
  font-family: "Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
#${ROOT_ID}.stump-scroll {
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scroll-behavior: smooth;
}
.stump-stage {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
#${ROOT_ID}.stump-scroll .stump-stage {
  position: sticky;
  top: 0;
  width: 100%;
  height: 100%;
  z-index: 2147483647;
}
.stump-page {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 0;
  pointer-events: none;
}
.stump-slot {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  pointer-events: none;
}
.stump-slot-viewport {
  position: sticky;
}
.stump-node {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
  transform: translate(0, 0);
  -webkit-tap-highlight-color: transparent;
}
.stump-box,
.stump-text {
  user-select: none;
  -webkit-user-select: none;
}
.stump-box:focus-visible,
.stump-button:focus-visible,
.stump-link:focus-visible {
  outline: 3px solid var(--stump-focus);
  outline-offset: 2px;
}
.stump-button {
  appearance: none;
  -webkit-appearance: none;
  text-align: left;
}
.stump-form {
  display: none;
}
.stump-link {
  text-decoration: none;
}
.stump-text {
  overflow: visible;
}
.stump-input {
  display: block;
  appearance: none;
  -webkit-appearance: none;
  user-select: text;
  -webkit-user-select: text;
}
.stump-input::placeholder {
  color: var(--stump-placeholder);
  opacity: 1;
}
.stump-input:focus {
  outline: 2px solid var(--stump-focus);
  outline-offset: 0;
}
.stump-error {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 16px;
  z-index: 2147483647;
  box-sizing: border-box;
  padding: 14px 16px;
  border: 1px solid #fda4af;
  border-left: 4px solid #e11d48;
  border-radius: 8px;
  background: #fff1f2;
  color: #9f1239;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
  font: 13px/1.5 "Cascadia Mono", Consolas, monospace;
  white-space: pre-wrap;
}
`;

const EVENTS = [
  ['click', 'onClick'],
  ['dblclick', 'onDoubleClick'],
  ['pointerenter', 'onPointerEnter'],
  ['pointerleave', 'onPointerLeave'],
  ['pointerdown', 'onPointerDown'],
  ['pointerup', 'onPointerUp'],
  ['pointermove', 'onPointerMove'],
  ['pointercancel', 'onPointerCancel'],
  ['keydown', 'onKeyDown'],
  ['keyup', 'onKeyUp'],
  ['input', 'onInput'],
  ['change', 'onChange'],
  ['focus', 'onFocus'],
  ['blur', 'onBlur'],
  ['wheel', 'onWheel'],
  ['dragenter', 'onDragEnter'],
  ['dragover', 'onDragOver'],
  ['dragleave', 'onDragLeave'],
  ['drop', 'onDrop'],
  ['load', 'onLoad'],
  ['error', 'onError'],
];

const PROPERTY_BY_EVENT = new Map(EVENTS);
const CAPTURE_EVENTS = new Set(['focus', 'blur', 'load', 'error']);
const DIRECT_POINTER_EVENTS = ['pointerenter', 'pointerleave'];
const RENDERABLE = new Set([
  'box',
  'link',
  'text',
  'richText',
  'input',
  'button',
  'native',
  'nativeList',
]);
let activeMount = null;

function current(component, key) {
  const property = component[key];
  return typeof property === 'function' ? property() : property;
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function px(value) {
  return `${number(value)}px`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const BORDER_SIDES = ['Top', 'Right', 'Bottom', 'Left'];

function hasBorderOverride(value) {
  return value !== undefined && value !== null && value !== '';
}

function applyBorders(component, entry, fallbackColor) {
  const uniformWidth = Math.max(
    0,
    number(current(component, 'borderWidth')),
  );
  const uniformColor = String(
    current(component, 'borderColor') ?? fallbackColor,
  );

  setInlineStyle(entry, 'borderStyle', 'solid');
  for (const side of BORDER_SIDES) {
    const sideWidth = current(component, `border${side}Width`);
    const sideColor = current(component, `border${side}Color`);
    const resolvedWidth = hasBorderOverride(sideWidth)
      ? Math.max(0, number(sideWidth, uniformWidth))
      : uniformWidth;
    const resolvedColor = hasBorderOverride(sideColor)
      ? String(sideColor)
      : uniformColor;

    setInlineStyle(entry, `border${side}Width`, px(resolvedWidth));
    setInlineStyle(entry, `border${side}Color`, resolvedColor);
  }
}

function nativeTagName(component) {
  const value = current(component, 'tagName');
  if (typeof value !== 'string') {
    throw new TypeError('Native tagName must be a non-empty string.');
  }
  const tagName = value.trim();
  if (!tagName || /\s/.test(tagName)) {
    throw new TypeError(
      'Native tagName must be a non-empty string without whitespace.',
    );
  }
  return tagName.toLowerCase();
}

function nativeListTagName(component) {
  return listTagName(Boolean(current(component, 'ordered')));
}

function setOptionalAttribute(element, name, value) {
  const nextValue =
    value === null || value === undefined || value === '' || value === false
      ? null
      : value === true
        ? ''
        : String(value);
  if (nextValue === null) {
    if (element.hasAttribute(name)) {
      element.removeAttribute(name);
    }
    return;
  }
  if (element.getAttribute(name) !== nextValue) {
    element.setAttribute(name, nextValue);
  }
}

function readRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

const UNITLESS_STYLES = new Set([
  'animationIterationCount',
  'flex',
  'flexGrow',
  'flexShrink',
  'fontWeight',
  'lineHeight',
  'opacity',
  'order',
  'tabSize',
  'zIndex',
  'zoom',
]);

function toCssPropertyName(property) {
  if (property.startsWith('--')) {
    return property;
  }
  if (property.includes('-')) {
    return property;
  }
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function toPropertyCamelCase(property) {
  return property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function normalizeNativeStyleValue(property, value) {
  if (value === null || value === undefined) {
    return '';
  }
  if (
    typeof value === 'number'
    && Number.isFinite(value)
    && !property.startsWith('--')
    && !UNITLESS_STYLES.has(toPropertyCamelCase(property))
  ) {
    return `${value}px`;
  }
  return String(value);
}

function ensureStyle() {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = ENGINE_STYLE;
  return style;
}

function dispatchEvent(component, element, type, event) {
  const internal = getInternal(component);
  if (internal.destroyed) {
    return;
  }
  const kind = internal.renderKind;

  if (type === 'input' || type === 'change') {
    if (kind === 'input') {
      component.value = element.value;
    } else if (kind === 'native') {
      if ('value' in element) {
        component.value = element.value;
      }
      if (element.type === 'checkbox' || element.type === 'radio') {
        component.checked = element.checked;
      }
      if (element.type === 'file') {
        component.files = [...element.files];
      }
    }
  }

  const handlesPointerFocus = element.matches(
    'a[href], button, input, select, textarea, summary',
  );
  if (
    type === 'pointerdown'
    && element.tabIndex >= 0
    && !handlesPointerFocus
  ) {
    element.focus({ preventScroll: true });
  }

  // Delegated listeners run on the stage, but component handlers expect
  // currentTarget to be the component element, as with direct listeners.
  const shadowsCurrentTarget = event.currentTarget !== element;
  if (shadowsCurrentTarget) {
    Object.defineProperty(event, 'currentTarget', {
      configurable: true,
      value: element,
    });
  }
  try {
    const listeners = internal.eventListeners.get(type);
    if (listeners) {
      for (const listener of [...listeners]) {
        listener.call(component, event);
      }
    }

    const property = PROPERTY_BY_EVENT.get(type);
    const handler = property ? component[property] : undefined;
    if (typeof handler === 'function') {
      handler.call(component, event);
    }
  } finally {
    if (shadowsCurrentTarget) {
      delete event.currentTarget;
    }
  }
}

function setInlineStyle(entry, property, value) {
  const next = String(value);
  if (entry.styles.get(property) === next) {
    return;
  }
  entry.styles.set(property, next);
  entry.element.style[property] = next;
}

function setInlineStyleProperty(entry, property, value) {
  const next = String(value);
  const key = `--${property}`;
  if (entry.styles.get(key) === next) {
    return;
  }
  entry.styles.set(key, next);
  entry.element.style.setProperty(key, next);
}

function createRenderer(root, stage, page, { scroll = false } = {}) {
  const entries = new Map();
  const formEntries = new Map();
  const componentByElement = new WeakMap();
  const scrollDependentComponents = new Set();
  let errorElement = null;
  let lastFormBindings = new Map();
  const viewportInternal = getInternal(viewport);

  function handleDirectPointerEvent(event) {
    const element = event.currentTarget;
    const component = componentByElement.get(element);
    if (component) {
      dispatchEvent(component, element, event.type, event);
    }
  }

  function createDelegatedHandler(type, directTarget) {
    return (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const element = target.closest('.stump-node');
      if (!element) {
        return;
      }
      if (directTarget && target !== element) {
        return;
      }
      const component = componentByElement.get(element);
      if (component) {
        dispatchEvent(component, element, type, event);
      }
    };
  }

  const delegatedListeners = [];
  for (const [type] of EVENTS) {
    if (DIRECT_POINTER_EVENTS.includes(type)) {
      continue;
    }
    const capture = CAPTURE_EVENTS.has(type);
    const listener = createDelegatedHandler(type, capture);
    root.addEventListener(type, listener, capture);
    delegatedListeners.push([type, listener, capture]);
  }

  function createEntry(component, kind, tagName = null) {
    let element;
    if (kind === 'input') {
      element = document.createElement('input');
      element.className = 'stump-node stump-input';
      element.spellcheck = false;
    } else if (kind === 'button') {
      element = document.createElement('button');
      element.type = 'button';
      element.className = 'stump-node stump-box stump-button';
    } else if (kind === 'link') {
      element = document.createElement('a');
      element.className = 'stump-node stump-link';
    } else if (kind === 'text' || kind === 'richText') {
      element = document.createElement('div');
      element.className = 'stump-node stump-text';
    } else if (kind === 'native') {
      element = document.createElement(tagName);
      element.className = 'stump-node stump-native';
    } else if (kind === 'nativeList') {
      element = document.createElement(tagName);
      element.className = 'stump-node stump-native stump-list';
    } else {
      element = document.createElement('div');
      element.className = 'stump-node stump-box';
    }

    const internal = getInternal(component);
    element.dataset.fuiId = String(internal.id);
    componentByElement.set(element, component);
    for (const type of DIRECT_POINTER_EVENTS) {
      element.addEventListener(type, handleDirectPointerEvent);
    }

    const entry = {
      element,
      kind,
      tagName,
      cleanup: null,
      nativeCleanup: null,
      mounted: false,
      styles: new Map(),
      nativeAttributes: new Set(),
      nativeStyles: new Map(),
      nativeOptionsSignature: null,
      nativeListSignature: null,
      textSource: null,
      scrollDependencyRevision: -1,
      scrollMode: scroll ? null : 'viewport',
      scrollBound: false,
      slot: null,
      slotMode: null,
      slotZIndex: null,
      attached: false,
    };
    if (!scroll) {
      stage.appendChild(element);
      entry.attached = true;
    }
    entries.set(component, entry);
    return entry;
  }

  function disposeEntry(entry) {
    const cleanup = entry.cleanup;
    entry.cleanup = null;
    try {
      cleanup?.();
      entry.nativeCleanup?.();
    } catch (error) {
      console.error(error);
    } finally {
      entry.nativeCleanup = null;
      entry.element.remove();
    }
  }

  function syncNativeAttributes(
    component,
    entry,
    rawAttributes = current(component, 'attributes'),
  ) {
    const attributes = readRecord(rawAttributes);
    const nextKeys = new Set(
      Object.keys(attributes).filter(
        (name) => attributes[name] !== undefined,
      ),
    );

    for (const name of entry.nativeAttributes) {
      if (!nextKeys.has(name)) {
        entry.element.removeAttribute(name);
      }
    }
    for (const name of nextKeys) {
      setOptionalAttribute(entry.element, name, attributes[name]);
    }
    entry.nativeAttributes = nextKeys;
  }

  function restoreNativeStyle(entry, property) {
    const cssName = toCssPropertyName(property);
    const baseValue = entry.styles.get(toPropertyCamelCase(property));
    if (baseValue === undefined) {
      entry.element.style.removeProperty(cssName);
    } else {
      entry.element.style.setProperty(cssName, baseValue);
    }
  }

  function syncNativeStyles(
    component,
    entry,
    rawStyles = current(component, 'styles'),
  ) {
    const styles = readRecord(rawStyles);
    const nextKeys = new Set();

    for (const [property, rawValue] of Object.entries(styles)) {
      if (rawValue === undefined) {
        continue;
      }
      nextKeys.add(property);
      const value = normalizeNativeStyleValue(property, rawValue);
      if (entry.nativeStyles.get(property) !== value) {
        if (value === '') {
          entry.element.style.removeProperty(toCssPropertyName(property));
        } else {
          entry.element.style.setProperty(
            toCssPropertyName(property),
            value,
          );
        }
        entry.nativeStyles.set(property, value);
      }
    }

    for (const property of [...entry.nativeStyles.keys()]) {
      if (!nextKeys.has(property)) {
        entry.nativeStyles.delete(property);
        restoreNativeStyle(entry, property);
      }
    }
  }

  function syncNativeOptions(component, entry) {
    if (entry.tagName !== 'select' && entry.tagName !== 'datalist') {
      return;
    }
    const rawOptions = current(component, 'options');
    const optionsValue = Array.isArray(rawOptions) ? rawOptions : [];
    const normalized = optionsValue.map((option) => ({
      value: String(option?.value ?? ''),
      label: String(option?.label ?? option?.value ?? ''),
      disabled: Boolean(option?.disabled),
    }));
    const signature = JSON.stringify(normalized);
    if (signature === entry.nativeOptionsSignature) {
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const option of normalized) {
      const node = document.createElement('option');
      node.value = option.value;
      node.textContent = option.label;
      node.disabled = option.disabled;
      fragment.appendChild(node);
    }
    entry.element.replaceChildren(fragment);
    entry.nativeOptionsSignature = signature;
  }

  function readNativeListAttributes(component) {
    const attributes = {
      ...readRecord(current(component, 'attributes')),
    };
    const start = current(component, 'start');
    if (start !== null && start !== undefined && start !== '') {
      attributes.start = String(start);
    } else {
      delete attributes.start;
    }
    attributes.reversed = Boolean(current(component, 'reversed'));
    return attributes;
  }

  function syncNativeList(component, entry) {
    const items = current(component, 'items');
    const normalized = Array.isArray(items)
      ? items.map((item) => String(item ?? ''))
      : null;
    if (normalized === null) {
      throw new TypeError('NativeList items must be an array.');
    }
    const signature = JSON.stringify(normalized);
    if (signature === entry.nativeListSignature) {
      return;
    }
    setNativeListItems(entry.element, normalized);
    entry.nativeListSignature = signature;
  }

  function applyNativeList(component, entry) {
    syncNativeAttributes(component, entry, readNativeListAttributes(component));
    syncNativeStyles(component, entry, resolveNativeListStyles(component));
    syncNativeList(component, entry);
  }

  function applyNative(component, entry) {
    syncNativeAttributes(component, entry);
    syncNativeStyles(component, entry);
    syncNativeOptions(component, entry);

    const text = current(component, 'text');
    if (text !== null && text !== undefined) {
      const nextText = String(text);
      if (entry.element.textContent !== nextText) {
        entry.element.textContent = nextText;
      }
    }

    const value = current(component, 'value');
    if (
      value !== null
      && value !== undefined
      && 'value' in entry.element
    ) {
      const nextValue = String(value);
      if (entry.element.value !== nextValue) {
        entry.element.value = nextValue;
      }
    }

    if (
      entry.element.type === 'checkbox'
      || entry.element.type === 'radio'
    ) {
      const nextChecked = Boolean(current(component, 'checked'));
      if (entry.element.checked !== nextChecked) {
        entry.element.checked = nextChecked;
      }
    }
  }

  function executeNativeCommand(component, entry, command, args = []) {
    const element = entry.element;
    if (command === 'setValue') {
      if ('value' in element && element.value !== args[0]) {
        element.value = args[0];
      }
      return;
    }
    if (command === 'clearValue') {
      if ('value' in element) {
        element.value = '';
      }
      return;
    }
    if (command === 'setAttributes') {
      if (entry.kind === 'nativeList') {
        syncNativeAttributes(
          component,
          entry,
          readNativeListAttributes(component),
        );
      } else {
        syncNativeAttributes(component, entry);
      }
      return;
    }
    if (command === 'setText') {
      if (element.textContent !== args[0]) {
        element.textContent = args[0];
      }
      return;
    }
    if (command === 'focus') {
      element.focus(args[0]);
      return;
    }
    if (command === 'blur') {
      element.blur();
      return;
    }
    if (command === 'click') {
      element.click();
      return;
    }
    if (command === 'select') {
      element.select?.();
      return;
    }
    if (command === 'insertText') {
      const text = String(args[0] ?? '');
      if (typeof element.setRangeText === 'function') {
        const start = element.selectionStart ?? element.value.length;
        const end = element.selectionEnd ?? start;
        element.setRangeText(text, start, end, 'end');
      } else if ('value' in element) {
        element.value = `${element.value ?? ''}${text}`;
      } else {
        element.textContent = `${element.textContent ?? ''}${text}`;
      }
      component.value = 'value' in element ? element.value : element.textContent;
      if (typeof Event === 'function') {
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if (command === 'copySelection') {
      element.select?.();
      return document.execCommand?.('copy') === true;
    }
  }

  function getScrollOffset() {
    const scrollState = viewportInternal.state.get('scrollY');
    return scrollState?.kind === 'value' ? number(scrollState.value) : 0;
  }

  function applyTransform(component, entry) {
    const x = number(current(component, 'x'));
    const y = number(current(component, 'y'));
    const transform = entry.scrollMode === 'document' && scroll
      ? `translate(${x}px, ${y + getScrollOffset()}px)`
      : `translate(${x}px, ${y}px)`;
    setInlineStyle(entry, 'transform', transform);
  }

  function syncSlotZIndex(component, entry, zIndex = null) {
    if (!entry.slot) {
      return;
    }
    const nextZIndex = zIndex === null
      ? Math.trunc(number(current(component, 'zIndex')))
      : zIndex;
    if (entry.slotZIndex === nextZIndex) {
      return;
    }
    entry.slotZIndex = nextZIndex;
    entry.slot.style.zIndex = String(nextZIndex);
  }

  function placeEntry(component, entry) {
    if (!scroll) {
      return;
    }
    const nextMode = entry.scrollMode === 'document'
      ? 'document'
      : 'viewport';
    if (nextMode === 'document') {
      if (entry.slot) {
        entry.slot.remove();
        entry.slot = null;
        entry.slotMode = null;
        entry.slotZIndex = null;
      }
      if (entry.element.parentNode !== page) {
        page.appendChild(entry.element);
      }
      entry.attached = true;
      return;
    }
    if (!entry.slot) {
      const slot = document.createElement('div');
      slot.className = 'stump-slot stump-slot-viewport';
      slot.appendChild(entry.element);
      page.appendChild(slot);
      entry.slot = slot;
      entry.slotMode = nextMode;
      entry.attached = true;
      syncSlotZIndex(component, entry);
      return;
    }
    syncSlotZIndex(component, entry);
  }

  function applyCommon(component, entry) {
    const element = entry.element;
    const width = Math.max(0, number(current(component, 'w')));
    const height = Math.max(0, number(current(component, 'h')));
    const opacity = clamp(number(current(component, 'opacity'), 1), 0, 1);
    const zIndex = Math.trunc(number(current(component, 'zIndex')));

    applyTransform(component, entry);
    setInlineStyle(entry, 'width', `${width}px`);
    setInlineStyle(entry, 'height', `${height}px`);
    setInlineStyle(
      entry,
      'display',
      current(component, 'visible') === false ? 'none' : 'block',
    );
    setInlineStyle(entry, 'opacity', opacity);
    setInlineStyle(entry, 'zIndex', zIndex);
    syncSlotZIndex(component, entry, zIndex);
    setInlineStyle(
      entry,
      'pointerEvents',
      current(component, 'pointerEvents') === 'none' ? 'none' : 'auto',
    );
    setInlineStyle(
      entry,
      'cursor',
      current(component, 'cursor') || 'default',
    );
    setInlineStyleProperty(
      entry,
      'stump-focus',
      current(component, 'focusColor'),
    );

    const anchorId = current(component, 'anchorId');
    if (anchorId) {
      const nextId = String(anchorId);
      if (element.id !== nextId) {
        element.id = nextId;
      }
    } else if (element.hasAttribute('id')) {
      element.removeAttribute('id');
    }
    setOptionalAttribute(element, 'role', current(component, 'role'));
    setOptionalAttribute(
      element,
      'aria-label',
      current(component, 'ariaLabel'),
    );
    const tabIndex = Math.trunc(number(current(component, 'tabIndex'), -1));
    if (tabIndex >= 0) {
      const nextTabIndex = String(tabIndex);
      if (element.getAttribute('tabindex') !== nextTabIndex) {
        element.setAttribute('tabindex', nextTabIndex);
      }
    } else if (element.hasAttribute('tabindex')) {
      element.removeAttribute('tabindex');
    }
  }

  function applyBox(component, entry) {
    setInlineStyle(
      entry,
      'backgroundColor',
      current(component, 'background') ?? 'transparent',
    );
    applyBorders(component, entry, 'transparent');
    setInlineStyle(
      entry,
      'borderRadius',
      px(Math.max(0, number(current(component, 'radius')))),
    );
    const shadow = current(component, 'shadow');
    setInlineStyle(
      entry,
      'boxShadow',
      shadow === null || shadow === undefined || shadow === 'none'
        ? 'none'
        : String(shadow),
    );
  }

  function applyLink(component, entry) {
    const element = entry.element;
    applyBox(component, entry);
    setOptionalAttribute(element, 'href', current(component, 'href'));
    setOptionalAttribute(element, 'target', current(component, 'target'));
    setOptionalAttribute(element, 'rel', current(component, 'rel'));
    setOptionalAttribute(element, 'download', current(component, 'download'));
  }

  function applyText(component, entry) {
    const element = entry.element;
    const text = String(current(component, 'text') ?? '');
    if (entry.kind === 'richText') {
      if (entry.textSource !== text) {
        setInlineHtml(element, text);
        entry.textSource = text;
      }
    } else if (element.textContent !== text) {
      element.textContent = text;
    }
    setInlineStyle(
      entry,
      'color',
      current(component, 'color') ?? '#111827',
    );
    setInlineStyle(
      entry,
      'fontFamily',
      current(component, 'fontFamily') ?? 'sans-serif',
    );
    setInlineStyle(
      entry,
      'fontSize',
      px(Math.max(0, number(current(component, 'fontSize'), 16))),
    );
    setInlineStyle(
      entry,
      'fontWeight',
      current(component, 'fontWeight') ?? 400,
    );
    setInlineStyle(
      entry,
      'fontStyle',
      current(component, 'fontStyle') ?? 'normal',
    );
    setInlineStyle(
      entry,
      'lineHeight',
      number(current(component, 'lineHeight'), 1.35),
    );
    setInlineStyle(
      entry,
      'letterSpacing',
      px(number(current(component, 'letterSpacing'))),
    );
    setInlineStyle(
      entry,
      'textAlign',
      current(component, 'align') ?? 'left',
    );
    setInlineStyle(
      entry,
      'whiteSpace',
      current(component, 'whiteSpace') ?? 'pre-wrap',
    );
    setInlineStyle(
      entry,
      'overflowWrap',
      current(component, 'overflowWrap') ?? 'anywhere',
    );
    setInlineStyle(
      entry,
      'userSelect',
      current(component, 'selectable') === true ? 'text' : 'none',
    );
  }

  function applyInput(component, entry, formId) {
    const element = entry.element;
    const inputType = String(current(component, 'inputType') ?? 'text');
    if (element.type !== inputType) {
      element.type = inputType;
    }
    const inputMode = String(current(component, 'inputMode') ?? 'text');
    if (inputMode === 'text') {
      element.removeAttribute('inputmode');
    } else {
      element.setAttribute('inputmode', inputMode);
    }
    const value = String(current(component, 'value') ?? '');
    if (element.value !== value) {
      element.value = value;
    }
    const placeholder = String(current(component, 'placeholder') ?? '');
    if (element.placeholder !== placeholder) {
      element.placeholder = placeholder;
    }
    setOptionalAttribute(element, 'name', current(component, 'name'));
    setOptionalAttribute(
      element,
      'autocomplete',
      current(component, 'autocomplete'),
    );
    element.disabled = Boolean(current(component, 'disabled'));
    element.readOnly = Boolean(current(component, 'readOnly'));
    if (formId) {
      element.setAttribute('form', formId);
    } else {
      element.removeAttribute('form');
    }

    setInlineStyle(
      entry,
      'backgroundColor',
      current(component, 'background') ?? '#ffffff',
    );
    setInlineStyle(
      entry,
      'color',
      current(component, 'color') ?? '#111827',
    );
    applyBorders(component, entry, '#cbd5e1');
    setInlineStyle(
      entry,
      'borderRadius',
      px(Math.max(0, number(current(component, 'radius')))),
    );
    setInlineStyle(
      entry,
      'padding',
      `${number(current(component, 'paddingY'))}px ${number(
        current(component, 'paddingX'),
      )}px`,
    );
    setInlineStyle(
      entry,
      'fontFamily',
      current(component, 'fontFamily') ?? 'sans-serif',
    );
    setInlineStyle(
      entry,
      'fontSize',
      px(Math.max(0, number(current(component, 'fontSize'), 14))),
    );
    setInlineStyle(
      entry,
      'fontWeight',
      current(component, 'fontWeight') ?? 400,
    );
    setInlineStyleProperty(
      entry,
      'stump-placeholder',
      current(component, 'placeholderColor') ?? '#8a94a6',
    );
  }

  function applyButton(component, entry, formId) {
    const element = entry.element;
    applyBox(component, entry);
    const isSubmit = Boolean(formId);
    element.type = isSubmit ? 'submit' : 'button';
    if (isSubmit) {
      element.setAttribute('form', formId);
    } else {
      element.removeAttribute('form');
    }
    element.disabled = Boolean(current(component, 'disabled'));
  }

  function isLiveKind(component, kind) {
    const internal = getInternal(component);
    return !internal.destroyed && internal.renderKind === kind;
  }

  function syncFormEntries() {
    const seenForms = new Set();
    const bindings = new Map();

    forEachForm((form, record) => {
      let entry = formEntries.get(form);
      if (!entry) {
        const element = document.createElement('form');
        element.className = 'stump-form';
        element.id = `stump-form-${record.id}`;
        element.addEventListener('submit', (event) => {
          event.preventDefault();
        });
        root.appendChild(element);
        entry = { element };
        formEntries.set(form, entry);
      }
      seenForms.add(form);

      for (const control of record.controls) {
        if (isLiveKind(control, 'input')) {
          bindings.set(control, entry.element.id);
        }
      }
      if (
        record.submitButton &&
        isLiveKind(record.submitButton, 'button')
      ) {
        bindings.set(record.submitButton, entry.element.id);
      }
    });

    for (const [form, entry] of [...formEntries]) {
      if (!seenForms.has(form)) {
        entry.element.remove();
        formEntries.delete(form);
      }
    }
    return bindings;
  }

  function measurePageHeight() {
    const scrollState = viewportInternal.state.get('scrollY');
    if (!scrollState || scrollState.kind !== 'value') {
      return 0;
    }

    const readHeight = () => {
      let height = 0;
      for (const component of runtime.components) {
        const internal = getInternal(component);
        if (
          internal.destroyed
          || !RENDERABLE.has(internal.renderKind)
          || current(component, 'visible') === false
        ) {
          continue;
        }
        const bottom =
          number(current(component, 'y'))
          + Math.max(0, number(current(component, 'h')));
        height = Math.max(height, bottom);
      }
      return Math.max(0, Math.ceil(height));
    };

    const actualScrollY = scrollState.value;
    if (actualScrollY === 0) {
      return readHeight();
    }

    scrollState.value = 0;
    runtime.replaceState(scrollState);
    try {
      return readHeight();
    } finally {
      scrollState.value = actualScrollY;
      runtime.replaceState(scrollState);
    }
  }

  function mountEntry(component, entry, kind) {
    if (
      (kind !== 'native' && kind !== 'nativeList')
      || entry.mounted
      || !entry.attached
    ) {
      return;
    }
    entry.mounted = true;
    const mountHandler = component.onMount;
    if (typeof mountHandler === 'function') {
      const cleanup = mountHandler.call(component, entry.element);
      if (cleanup !== null && cleanup !== undefined) {
        if (typeof cleanup !== 'function') {
          throw new TypeError(
            'Native onMount() must return a cleanup function or nothing.',
          );
        }
        entry.cleanup = cleanup;
      }
    }
  }

  function applyEntry(
    component,
    entry,
    kind,
    formBindings,
    { mount = true } = {},
  ) {
    applyCommon(component, entry);
    if (kind === 'box') {
      applyBox(component, entry);
    } else if (kind === 'button') {
      applyButton(component, entry, formBindings.get(component));
    } else if (kind === 'link') {
      applyLink(component, entry);
    } else if (kind === 'text' || kind === 'richText') {
      applyText(component, entry);
    } else if (kind === 'input') {
      applyInput(component, entry, formBindings.get(component));
    } else if (kind === 'native') {
      applyNative(component, entry);
    } else if (kind === 'nativeList') {
      applyNativeList(component, entry);
    }

    if (
      (kind === 'native' || kind === 'nativeList')
      && !entry.nativeCleanup
    ) {
      entry.nativeCleanup = bindNativeExecutor(
        component,
        (command, args) =>
          executeNativeCommand(component, entry, command, args),
      );
    }

    if (mount) {
      mountEntry(component, entry, kind);
    }
  }


  function sameSnapshotValue(first, second) {
    return Object.is(first, second);
  }

  function classifyScrollEntries(
    components,
    initialRevisions,
    formBindings,
  ) {
    if (!scroll) {
      return;
    }
    const scrollState = viewportInternal.state.get('scrollY');
    const scrollReady = scrollState?.kind === 'value';
    const snapshots = [];
    const scrollBound = [];
    const decisions = new Map();

    for (const component of components) {
      const entry = entries.get(component);
      if (!entry) {
        continue;
      }
      const internal = getInternal(component);
      const isScrollBound = scrollReady
        && runtime.dependsOnAny(internal, viewportInternal, 'scrollY');
      if (isScrollBound) {
        scrollBound.push(component);
      }
      const needsClassification =
        entry.scrollMode === null
        || entry.scrollDependencyRevision !== initialRevisions.get(component);
      if (!needsClassification) {
        continue;
      }
      if (
        !isScrollBound
        || !runtime.dependsOn(
          internal,
          'y',
          viewportInternal,
          'scrollY',
        )
      ) {
        decisions.set(component, 'viewport');
        continue;
      }

      const stableValues = [];
      for (const [key, state] of internal.state) {
        if (
          key !== 'y'
          && runtime.dependsOnState(state, scrollState)
        ) {
          stableValues.push([key, current(component, key)]);
        }
      }
      snapshots.push({
        component,
        y: number(current(component, 'y')),
        stableValues,
        document: true,
      });
    }

    if (snapshots.length > 0) {
      const actualScrollY = number(scrollState.value);
      try {
        for (const offsetDelta of [1, 2]) {
          scrollState.value = actualScrollY + offsetDelta;
          runtime.replaceState(scrollState);
          for (const snapshot of snapshots) {
            if (!snapshot.document) {
              continue;
            }
            const { component } = snapshot;
            const nextY = number(current(component, 'y'));
            if (Math.abs(nextY - (snapshot.y - offsetDelta)) > 1e-6) {
              snapshot.document = false;
              continue;
            }
            for (const [key, value] of snapshot.stableValues) {
              if (!sameSnapshotValue(current(component, key), value)) {
                snapshot.document = false;
                break;
              }
            }
          }
        }
      } finally {
        scrollState.value = actualScrollY;
        runtime.replaceState(scrollState);
      }
      for (const snapshot of snapshots) {
        decisions.set(
          snapshot.component,
          snapshot.document ? 'document' : 'viewport',
        );
      }
    }

    const changedModes = [];
    for (const component of components) {
      const entry = entries.get(component);
      if (!entry) {
        continue;
      }
      const previousMode = entry.scrollMode;
      if (decisions.has(component)) {
        entry.scrollMode = decisions.get(component);
      } else if (entry.scrollMode === null) {
        entry.scrollMode = 'viewport';
      }
      if (previousMode !== entry.scrollMode) {
        changedModes.push(component);
      }
    }

    const changedModeSet = new Set(changedModes);
    for (const component of components) {
      const entry = entries.get(component);
      if (
        entry
        && (!entry.attached || changedModeSet.has(component))
      ) {
        placeEntry(component, entry);
      }
    }

    const reapply = new Set([...scrollBound, ...changedModes]);
    for (const component of reapply) {
      const entry = entries.get(component);
      if (!entry) {
        continue;
      }
      applyEntry(
        component,
        entry,
        entry.kind,
        formBindings,
        { mount: Boolean(entry.mounted) },
      );
    }

    for (const component of components) {
      const entry = entries.get(component);
      if (!entry) {
        continue;
      }
      const internal = getInternal(component);
      const needsScrollUpdate =
        entry.scrollMode === 'viewport'
        && runtime.dependsOnAny(
          internal,
          viewportInternal,
          'scrollY',
        );
      entry.scrollBound = needsScrollUpdate;
      if (needsScrollUpdate) {
        scrollDependentComponents.add(component);
      } else {
        scrollDependentComponents.delete(component);
      }
      entry.scrollDependencyRevision = internal.dependencyRevision;
    }
  }

  function renderFrame({ scrollOnly = false } = {}) {
    const formBindings = scrollOnly
      ? lastFormBindings
      : syncFormEntries();
    if (!scrollOnly) {
      lastFormBindings = formBindings;
    }

    if (scrollOnly) {
      for (const component of scrollDependentComponents) {
        const entry = entries.get(component);
        if (!entry) {
          continue;
        }
        applyEntry(component, entry, entry.kind, formBindings);
      }
      return;
    }

    const seen = new Set();
    const newComponents = new Set();
    const initialRevisions = new Map();
    for (const component of runtime.components) {
      const internal = getInternal(component);
      if (internal.destroyed || !RENDERABLE.has(internal.renderKind)) {
        continue;
      }
      const kind = internal.renderKind;
      let entry = entries.get(component);
      if (!entry) {
        entry = createEntry(
          component,
          kind,
          kind === 'native'
            ? nativeTagName(component)
            : kind === 'nativeList'
              ? nativeListTagName(component)
              : null,
        );
        newComponents.add(component);
      } else if (kind === 'native' || kind === 'nativeList') {
        const nextTagName =
          kind === 'native'
            ? nativeTagName(component)
            : nativeListTagName(component);
        if (nextTagName !== entry.tagName) {
          entries.delete(component);
          scrollDependentComponents.delete(component);
          disposeEntry(entry);
          entry = createEntry(component, kind, nextTagName);
          newComponents.add(component);
        }
      }
      seen.add(component);
      applyEntry(
        component,
        entry,
        kind,
        formBindings,
        { mount: entry.attached },
      );
      initialRevisions.set(
        component,
        getInternal(component).dependencyRevision,
      );
    }

    classifyScrollEntries(seen, initialRevisions, formBindings);

    for (const component of newComponents) {
      const entry = entries.get(component);
      if (!entry) {
        continue;
      }
      applyTransform(component, entry);
      mountEntry(component, entry, entry.kind);
    }

    for (const [component, entry] of [...entries]) {
      if (!seen.has(component)) {
        entries.delete(component);
        scrollDependentComponents.delete(component);
        disposeEntry(entry);
      }
    }
  }

  function clearError() {
    if (errorElement) {
      errorElement.remove();
      errorElement = null;
    }
  }

  function showError(error) {
    console.error(error);
    if (!errorElement) {
      errorElement = document.createElement('div');
      errorElement.className = 'stump-error';
      stage.appendChild(errorElement);
    }
    errorElement.textContent = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
  }

  function render({
    scrollOnly = false,
    measurePage = false,
    onPageHeight = null,
  } = {}) {
    try {
      if (measurePage) {
        onPageHeight?.(measurePageHeight());
      }
      renderFrame({ scrollOnly });
      clearError();
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  }

  function destroy() {
    for (const [type, listener, capture] of delegatedListeners) {
      root.removeEventListener(type, listener, capture);
    }
    for (const entry of entries.values()) {
      disposeEntry(entry);
    }
    entries.clear();
    scrollDependentComponents.clear();
    for (const entry of formEntries.values()) {
      entry.element.remove();
    }
    formEntries.clear();
    clearError();
  }

  function elementFor(component) {
    return entries.get(component)?.element || null;
  }

  function findAnchor(id) {
    for (const entry of entries.values()) {
      if (entry.element.id === id) {
        return entry.element;
      }
    }
    return null;
  }

  return { render, destroy, elementFor, findAnchor };
}

export function mount(options = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('mount() can only be called in a browser environment.');
  }
  if (activeMount) {
    return activeMount;
  }

  ensureStyle();

  const root = document.createElement('div');
  root.id = ROOT_ID;
  const scroll = options.scroll === true;
  if (scroll) {
    root.classList.add('stump-scroll');
  }
  const stage = document.createElement('div');
  stage.className = 'stump-stage';
  const page = document.createElement('div');
  page.className = 'stump-page';
  if (scroll) {
    root.appendChild(page);
  }
  root.appendChild(stage);
  if (options.root) {
    const host =
      typeof options.root === 'string' ? document.querySelector(options.root) : options.root;
    if (!host) {
      throw new Error(`mount(): root "${options.root}" was not found.`);
    }
    host.appendChild(root);
  } else {
    document.body.appendChild(root);
  }
  installBrowserMetrics(document.body || document.documentElement);

  const renderer = createRenderer(root, stage, page, { scroll });
  let pageHeight = -1;
  const syncViewport = () => {
    const width = scroll ? root.clientWidth : window.innerWidth;
    const height = scroll ? root.clientHeight : window.innerHeight;
    const nextWidth = width || window.innerWidth;
    const nextHeight = height || window.innerHeight;
    let changed = false;
    if (viewport.w() !== nextWidth) {
      viewport.w = nextWidth;
      changed = true;
    }
    if (viewport.h() !== nextHeight) {
      viewport.h = nextHeight;
      changed = true;
    }
    return changed;
  };

  const setPageHeight = (height) => {
    const nextHeight = Math.max(0, height);
    if (pageHeight === nextHeight) {
      return;
    }
    pageHeight = nextHeight;
    page.style.height = `${nextHeight}px`;
  };

  const render = ({ scrollOnly = false } = {}) => {
    let onlyScroll = scrollOnly;

    for (let pass = 0; pass < 3; pass += 1) {
      const viewportChanged = syncViewport();
      const renderScrollOnly = onlyScroll && !viewportChanged;
      const rendered = renderer.render({
        scrollOnly: renderScrollOnly,
        measurePage: scroll && !renderScrollOnly,
        onPageHeight: scroll ? setPageHeight : null,
      });
      if (!rendered || !scroll || renderScrollOnly) {
        return rendered;
      }
      // A scrollbar changes clientWidth, so lay out again with the new viewport.
      if (!syncViewport()) {
        return rendered;
      }
      onlyScroll = false;
    }

    syncViewport();
    return renderer.render({
      scrollOnly: false,
      measurePage: scroll,
      onPageHeight: scroll ? setPageHeight : null,
    });
  };

  const syncScroll = () => {
    if (scroll) {
      return setViewportScrollY(root.scrollTop);
    }
    return false;
  };

  const scrollToTarget = (target, scrollOptions = {}) => {
    let top = 0;
    if (typeof target === 'number') {
      top = target;
    } else {
      let element = null;
      if (typeof target === 'string') {
        let id = target.startsWith('#') ? target.slice(1) : target;
        try {
          id = decodeURIComponent(id);
        } catch {
          // Keep the original string when it is not URI-encoded.
        }
        element = renderer.findAnchor(id);
      } else {
        element = renderer.elementFor(target);
      }
      if (!element) {
        throw new Error('scrollTo(): target was not found.');
      }
      const rootRect = root.getBoundingClientRect();
      const elementRect = element.getBoundingClientRect();
      top = elementRect.top - rootRect.top + root.scrollTop;
    }

    top = Math.max(0, number(top));
    const behavior = scrollOptions.behavior === 'auto' ? 'auto' : 'smooth';
    if (!scroll) {
      return top;
    }
    if (behavior === 'auto') {
      const previousBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      root.scrollTop = top;
      root.style.scrollBehavior = previousBehavior;
      syncScroll();
    } else {
      root.scrollTo({ top, behavior: 'smooth' });
    }
    return top;
  };

  const handleRuntimeChange = (_revision, change = {}) => {
    render({ scrollOnly: change.kind === 'scroll' });
  };
  const handleResize = () => {
    render();
  };

  syncViewport();
  if (scroll) {
    setViewportScrollY(root.scrollTop);
  }
  render();
  const unsubscribe = runtime.subscribe(handleRuntimeChange);
  window.addEventListener('resize', handleResize);
  if (scroll) {
    root.addEventListener('scroll', syncScroll, { passive: true });
    if (window.location.hash.length > 1) {
      let id = window.location.hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // Keep the original hash when it is not URI-encoded.
      }
      if (renderer.findAnchor(id)) {
        scrollToTarget(id, { behavior: 'auto' });
      }
    }
  }

  activeMount = {
    root,
    render,
    scrollTo: scrollToTarget,
    unmount() {
      window.removeEventListener('resize', handleResize);
      if (scroll) {
        root.removeEventListener('scroll', syncScroll);
      }
      unsubscribe();
      if (scroll) {
        setViewportScrollY(0);
      }
      renderer.destroy();
      root.remove();
      activeMount = null;
    },
  };
  return activeMount;
}
