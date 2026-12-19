import { getInternal } from '../core/component.js';
import { forEachForm } from '../core/forms.js';
import { viewport } from '../core/primitives.js';
import { runtime } from '../core/runtime.js';
import { installBrowserMetrics } from './metrics.js';

const STYLE_ID = 'stump-engine-style';
const ROOT_ID = 'stump-engine-root';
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
.stump-node {
  position: absolute;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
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
  position: fixed;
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
];

const PROPERTY_BY_EVENT = new Map(EVENTS);
const RENDERABLE = new Set(['box', 'link', 'text', 'input', 'button']);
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

function setOptionalAttribute(element, name, value) {
  if (value === null || value === undefined || value === '' || value === false) {
    element.removeAttribute(name);
    return;
  }
  element.setAttribute(name, value === true ? '' : String(value));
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

function dispatchEvent(component, kind, type, event) {
  const internal = getInternal(component);
  if (internal.destroyed) {
    return;
  }

  if (kind === 'input' && (type === 'input' || type === 'change')) {
    component.value = event.currentTarget.value;
  }

  if (type === 'pointerdown' && event.currentTarget.tabIndex >= 0) {
    event.currentTarget.focus({ preventScroll: true });
  }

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
}

function createRenderer(root) {
  const entries = new Map();
  const formEntries = new Map();
  let errorElement = null;

  function createEntry(component, kind) {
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
    } else if (kind === 'text') {
      element = document.createElement('div');
      element.className = 'stump-node stump-text';
    } else {
      element = document.createElement('div');
      element.className = 'stump-node stump-box';
    }

    const internal = getInternal(component);
    element.dataset.fuiId = String(internal.id);
    for (const [type] of EVENTS) {
      element.addEventListener(type, (event) => {
        dispatchEvent(component, kind, type, event);
      });
    }

    root.appendChild(element);
    const entry = { element, kind };
    entries.set(component, entry);
    return entry;
  }

  function applyCommon(component, element) {
    const width = Math.max(0, number(current(component, 'w')));
    const height = Math.max(0, number(current(component, 'h')));
    const opacity = clamp(number(current(component, 'opacity'), 1), 0, 1);
    const zIndex = Math.trunc(number(current(component, 'zIndex')));

    element.style.position =
      current(component, 'position') === 'fixed' ? 'fixed' : 'absolute';
    element.style.left = px(current(component, 'x'));
    element.style.top = px(current(component, 'y'));
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    element.style.display =
      current(component, 'visible') === false ? 'none' : 'block';
    element.style.opacity = String(opacity);
    element.style.zIndex = String(zIndex);
    element.style.pointerEvents =
      current(component, 'pointerEvents') === 'none' ? 'none' : 'auto';
    element.style.cursor = String(current(component, 'cursor') || 'default');
    element.style.setProperty(
      '--stump-focus',
      String(current(component, 'focusColor')),
    );

    const anchorId = current(component, 'anchorId');
    if (anchorId) {
      element.id = String(anchorId);
    } else {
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
      element.setAttribute('tabindex', String(tabIndex));
    } else {
      element.removeAttribute('tabindex');
    }
  }

  function applyBox(component, element) {
    const borderWidth = Math.max(0, number(current(component, 'borderWidth')));
    element.style.backgroundColor = String(
      current(component, 'background') ?? 'transparent',
    );
    element.style.border =
      borderWidth > 0
        ? `${borderWidth}px solid ${String(
            current(component, 'borderColor') ?? 'transparent',
          )}`
        : '0 solid transparent';
    element.style.borderRadius = px(
      Math.max(0, number(current(component, 'radius'))),
    );
    const shadow = current(component, 'shadow');
    element.style.boxShadow =
      shadow === null || shadow === undefined || shadow === 'none'
        ? 'none'
        : String(shadow);
  }

  function applyLink(component, element) {
    applyBox(component, element);
    setOptionalAttribute(element, 'href', current(component, 'href'));
    setOptionalAttribute(element, 'target', current(component, 'target'));
    setOptionalAttribute(element, 'rel', current(component, 'rel'));
    setOptionalAttribute(element, 'download', current(component, 'download'));
  }

  function applyText(component, element) {
    const text = String(current(component, 'text') ?? '');
    if (element.textContent !== text) {
      element.textContent = text;
    }
    element.style.color = String(current(component, 'color') ?? '#111827');
    element.style.fontFamily = String(
      current(component, 'fontFamily') ?? 'sans-serif',
    );
    element.style.fontSize = px(
      Math.max(0, number(current(component, 'fontSize'), 16)),
    );
    element.style.fontWeight = String(current(component, 'fontWeight') ?? 400);
    element.style.fontStyle = String(
      current(component, 'fontStyle') ?? 'normal',
    );
    element.style.lineHeight = String(
      number(current(component, 'lineHeight'), 1.35),
    );
    element.style.letterSpacing = px(
      number(current(component, 'letterSpacing')),
    );
    element.style.textAlign = String(current(component, 'align') ?? 'left');
    element.style.whiteSpace = String(
      current(component, 'whiteSpace') ?? 'pre-wrap',
    );
    element.style.overflowWrap = String(
      current(component, 'overflowWrap') ?? 'anywhere',
    );
    element.style.userSelect =
      current(component, 'selectable') === true ? 'text' : 'none';
  }

  function applyInput(component, element, formId) {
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

    const borderWidth = Math.max(0, number(current(component, 'borderWidth')));
    element.style.backgroundColor = String(
      current(component, 'background') ?? '#ffffff',
    );
    element.style.color = String(current(component, 'color') ?? '#111827');
    element.style.border =
      borderWidth > 0
        ? `${borderWidth}px solid ${String(
            current(component, 'borderColor') ?? '#cbd5e1',
          )}`
        : '0 solid transparent';
    element.style.borderRadius = px(
      Math.max(0, number(current(component, 'radius'))),
    );
    element.style.padding = `${number(current(component, 'paddingY'))}px ${number(
      current(component, 'paddingX'),
    )}px`;
    element.style.fontFamily = String(
      current(component, 'fontFamily') ?? 'sans-serif',
    );
    element.style.fontSize = px(
      Math.max(0, number(current(component, 'fontSize'), 14)),
    );
    element.style.fontWeight = String(current(component, 'fontWeight') ?? 400);
    element.style.setProperty(
      '--stump-placeholder',
      String(current(component, 'placeholderColor') ?? '#8a94a6'),
    );
  }

  function applyButton(component, element, formId) {
    applyBox(component, element);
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

  function renderFrame() {
    const seen = new Set();
    const formBindings = syncFormEntries();

    for (const component of runtime.components) {
      const internal = getInternal(component);
      if (internal.destroyed || !RENDERABLE.has(internal.renderKind)) {
        continue;
      }
      const kind = internal.renderKind;
      let entry = entries.get(component);
      if (!entry) {
        entry = createEntry(component, kind);
      }
      seen.add(component);
      applyCommon(component, entry.element);
      if (kind === 'box') {
        applyBox(component, entry.element);
      } else if (kind === 'button') {
        applyButton(component, entry.element, formBindings.get(component));
      } else if (kind === 'link') {
        applyLink(component, entry.element);
      } else if (kind === 'text') {
        applyText(component, entry.element);
      } else if (kind === 'input') {
        applyInput(component, entry.element, formBindings.get(component));
      }
    }

    for (const [component, entry] of [...entries]) {
      if (!seen.has(component)) {
        entry.element.remove();
        entries.delete(component);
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
      root.appendChild(errorElement);
    }
    errorElement.textContent = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
  }

  function render() {
    try {
      renderFrame();
      clearError();
    } catch (error) {
      showError(error);
    }
  }

  function destroy() {
    for (const entry of entries.values()) {
      entry.element.remove();
    }
    entries.clear();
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

  const renderer = createRenderer(root);
  const syncViewport = () => {
    const width = scroll ? root.clientWidth : window.innerWidth;
    const height = scroll ? root.clientHeight : window.innerHeight;
    const changed = viewport.w() !== width || viewport.h() !== height;
    viewport.w = width || window.innerWidth;
    viewport.h = height || window.innerHeight;
    return changed;
  };
  const render = () => {
    renderer.render();
    if (syncViewport()) {
      renderer.render();
    }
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
    } else {
      root.scrollTo({ top, behavior: 'smooth' });
    }
    return top;
  };

  const syncScroll = () => {
    if (scroll) {
      viewport.scrollY = root.scrollTop;
    }
  };
  const handleResize = () => {
    render();
  };
  const unsubscribe = runtime.subscribe(render);

  syncViewport();
  render();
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
        syncScroll();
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
        viewport.scrollY = 0;
      }
      unsubscribe();
      renderer.destroy();
      root.remove();
      activeMount = null;
    },
  };
  return activeMount;
}
