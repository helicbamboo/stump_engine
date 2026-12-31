import { FormulaError, runtime } from './runtime.js';

const RESERVED_METHODS = new Set([
  'create',
  'setDefaults',
  'own',
  'listen',
  'listenDestroy',
  'isDestroyed',
  'destroy',
  'copy',
  'copyMirror',
  'copySnapshot',
  'restoreFormulas',
  'setStyle',
  'setStyleWhen',
  'animate',
]);
const EVENT_PROPERTY = /^on[A-Z]/;
const targetByProxy = new WeakMap();
const internalsByTarget = new WeakMap();
const formulaRecipes = new WeakMap();
const globalDefaults = new Map();
let nextComponentId = 1;
let nextAnimationId = 1;
let nextPropertyRevision = 1;

function isConstructor(value) {
  if (typeof value !== 'function') {
    return false;
  }
  try {
    Reflect.construct(Object, [], value);
    return true;
  } catch {
    return false;
  }
}

export function formula(recipe) {
  if (typeof recipe !== 'function') {
    throw new TypeError('formula(recipe) expects a function.');
  }
  const fn = function formulaValue() {
    return recipe(this);
  };
  formulaRecipes.set(fn, recipe);
  return fn;
}

function normalizeDefaults(properties) {
  if (!isPlainObject(properties)) {
    throw new TypeError('setDefaults() expects a plain object.');
  }

  const defaults = new Map();
  for (const [key, value] of Object.entries(properties)) {
    if (value === undefined) {
      continue;
    }
    if (RESERVED_METHODS.has(key)) {
      throw new Error(`Default property "${key}" is reserved.`);
    }
    defaults.set(key, value);
  }
  return defaults;
}

export function setDefaults(properties) {
  const defaults = normalizeDefaults(properties);
  globalDefaults.clear();
  for (const [key, value] of defaults) {
    globalDefaults.set(key, value);
  }
}

export function hasDefault(key) {
  return globalDefaults.has(key);
}

export function applyDefaults(component, defaults, options = {}) {
  const internal = findInternal(component);
  if (!internal) {
    throw new TypeError('applyDefaults() expects a component.');
  }

  const resolved = new Map();
  if (defaults && typeof defaults === 'object') {
    for (const [key, value] of Object.entries(defaults)) {
      if (value !== undefined && RESERVED_METHODS.has(key)) {
        throw new Error(`Component default property "${key}" is reserved.`);
      }
      if (value !== undefined && !globalDefaults.has(key)) {
        resolved.set(key, value);
      }
    }
  }
  for (const [key, value] of globalDefaults) {
    resolved.set(key, value);
  }
  if (options && typeof options === 'object') {
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && RESERVED_METHODS.has(key)) {
        throw new Error(`Component property "${key}" is reserved.`);
      }
      if (value !== undefined) {
        resolved.set(key, value);
      }
    }
  }
  for (const [key, value] of resolved) {
    component[key] = value;
  }
  return component;
}

function validateStyleKey(key) {
  if (
    RESERVED_METHODS.has(key) ||
    key === 'constructor' ||
    key === '__proto__' ||
    key === 'prototype'
  ) {
    throw new Error(`Style property "${key}" is reserved.`);
  }
  if (EVENT_PROPERTY.test(key)) {
    throw new Error(`Style property "${key}" cannot be an event handler.`);
  }
}

function defineStyleProperty(style, key, value) {
  Object.defineProperty(style, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

export class Style {
  constructor(properties = {}) {
    if (!isPlainObject(properties)) {
      throw new TypeError('Style properties must be a plain object.');
    }

    for (const [key, value] of Object.entries(properties)) {
      if (value === undefined) {
        continue;
      }
      validateStyleKey(key);
      defineStyleProperty(this, key, value);
    }
  }
}

const styleEmpty = new Style();

function resolveStyleTargets(target, operation) {
  const targets = Array.isArray(target) ? target : [target];
  const resolved = [];

  for (const item of targets) {
    if (Array.isArray(item)) {
      throw new TypeError(
        `${operation}() accepts a one-level target array.`,
      );
    }

    if (item instanceof Style) {
      resolved.push({ target: item, isStyle: true, internal: null });
      continue;
    }

    const internal = getInternal(item);
    requireCopyable(internal, operation);
    resolved.push({ target: item, isStyle: false, internal });
  }

  return resolved;
}

function assignStyleValue(targetInfo, key, value) {
  if (targetInfo.isStyle) {
    defineStyleProperty(targetInfo.target, key, value);
  } else {
    targetInfo.target[key] = value;
  }
}

function readAnimatedKeys(style) {
  if (!(style instanceof Style) && !isPlainObject(style)) {
    throw new TypeError(
      'animate(style, options) expects a Style instance or a plain object.',
    );
  }

  const keys = [];
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) {
      continue;
    }
    validateStyleKey(key);
    if (key === 'x' || key === 'y' || key === 'rotation') {
      keys.push(key);
    }
  }
  return keys;
}

function normalizeAnimationOptions(options) {
  if (!isPlainObject(options)) {
    throw new TypeError('animate() options must be a plain object.');
  }
  const duration = options.duration === undefined ? 300 : options.duration;
  if (
    typeof duration !== 'number' ||
    !Number.isFinite(duration) ||
    duration < 0
  ) {
    throw new TypeError(
      'animate() duration must be a finite nonnegative number.',
    );
  }
  const easing = options.easing === undefined ? 'ease' : options.easing;
  if (typeof easing !== 'string' || easing.trim() === '') {
    throw new TypeError('animate() easing must be a non-empty string.');
  }
  return { duration, easing: easing.trim() };
}

export function setStyle(target, style) {
  const targets = resolveStyleTargets(target, 'style');
  if (!(style instanceof Style) && !isPlainObject(style)) {
    throw new TypeError(
      'setStyle(target, style) expects a Style instance or a plain object.',
    );
  }

  const entries = [];
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) {
      continue;
    }
    validateStyleKey(key);
    entries.push([key, value]);
  }

  for (const targetInfo of targets) {
    for (const [key, value] of entries) {
      assignStyleValue(targetInfo, key, value);
    }
  }
  return target;
}

function collectStyleEntries(style) {
  if (!(style instanceof Style) && !isPlainObject(style)) {
    throw new TypeError(
      'setStyleWhen() expects Style instances or plain objects.',
    );
  }

  const entries = new Map();
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) {
      continue;
    }
    validateStyleKey(key);
    entries.set(key, value);
  }
  return entries;
}

function evaluateStyleValue(value, receiver) {
  return typeof value === 'function' ? value.call(receiver, receiver) : value;
}

function readOriginalStyleValue(style, key) {
  if (!Object.prototype.hasOwnProperty.call(style, key)) {
    return () => undefined;
  }
  const value = style[key];
  return (receiver) => evaluateStyleValue(value, receiver);
}

function readOriginalComponentValue(internal, key) {
  const state = internal.state.get(key);
  if (!state) {
    return () => undefined;
  }
  if (state.kind === 'formula') {
    return (receiver) => state.fn.call(receiver, receiver);
  }
  if (state.kind === 'reference') {
    return () => {
      const sourceState = state.source.state.get(state.key);
      if (!sourceState) {
        return undefined;
      }
      return runtime.read(state.source, state.key, sourceState);
    };
  }
  return () => state.value;
}

function createConditionalReader(condition, entries, original, key) {
  return function conditionalPropertyValue() {
    if (condition.call(this, this)) {
      return evaluateStyleValue(entries.get(key), this);
    }
    return original(this);
  };
}

export function setStyleWhen(
  target,
  condition,
  style,
  styleNormal = styleEmpty,
) {
  if (typeof condition !== 'function') {
    throw new TypeError(
      'setStyleWhen() expects an update function as the condition.',
    );
  }
  if (runtime.isEvaluating()) {
    throw new FormulaError(
      'setStyleWhen() is not allowed inside an update function.',
    );
  }

  const targets = resolveStyleTargets(target, 'conditionally style');
  const conditionalEntries = collectStyleEntries(style);
  const normalEntries = collectStyleEntries(styleNormal);

  for (const targetInfo of targets) {
    for (const [key, value] of normalEntries) {
      assignStyleValue(targetInfo, key, value);
    }
  }

  for (const targetInfo of targets) {
    const readers = new Map();
    for (const key of conditionalEntries.keys()) {
      const original = targetInfo.isStyle
        ? readOriginalStyleValue(targetInfo.target, key)
        : readOriginalComponentValue(targetInfo.internal, key);
      readers.set(
        key,
        createConditionalReader(
          condition,
          conditionalEntries,
          original,
          key,
        ),
      );
    }

    for (const [key, reader] of readers) {
      assignStyleValue(targetInfo, key, reader);
    }
  }
  return target;
}

function labelFor(component) {
  const internal = getInternal(component);
  return `${internal.name}#${internal.id}`;
}

function ensureOwnPlaceholder(target, key) {
  const current = Object.getOwnPropertyDescriptor(target, key);
  if (!current) {
    Object.defineProperty(target, key, {
      value: undefined,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
}

function withUpdate(internal, key, fields) {
  const state = fields;
  state.owner = internal;
  state.key = key;
  state.revision = Number.isFinite(fields.revision)
    ? fields.revision
    : nextPropertyRevision++;
  if (Number.isFinite(state.revision)) {
    nextPropertyRevision = Math.max(
      nextPropertyRevision,
      state.revision + 1,
    );
  }
  state.dependents = null;
  if (state.kind === 'raw' || state.kind === 'member') {
    return state;
  }
  if (state.kind === 'formula') {
    state.dirty = true;
    state.hasCache = false;
    state.deps = null;
    state.depStates = null;
  }
  state.update = function updateValue() {
    return runtime.read(internal, key, state);
  };
  return state;
}

function assignState(internal, key, value, { initial = false } = {}) {
  if (internal.destroyed) {
    throw new Error(`Cannot update destroyed component ${internal.label}.`);
  }

  const current = internal.state.get(key);
  const revision = nextPropertyRevision++;
  const isEvent = EVENT_PROPERTY.test(key);
  let fields;

  if (isEvent) {
    fields = { kind: 'raw', value };
  } else if (findInternal(value)) {
    fields = { kind: 'member', value };
  } else if (typeof value === 'function') {
    fields = {
      kind: 'formula',
      fn: value,
      recipe: formulaRecipes.get(value) ?? null,
    };
  } else {
    fields = { kind: 'value', value };
  }

  if (
    current &&
    current.kind === fields.kind &&
    current.value === fields.value &&
    current.fn === fields.fn
  ) {
    current.revision = revision;
    if (!initial) {
      runtime.invalidate();
    }
    return;
  }

  if (!initial && runtime.isEvaluating()) {
    throw new FormulaError(
      `Property assignment "${internal.label}.${key}" is not allowed inside an update function. Update functions must be pure.`,
    );
  }

  const next = withUpdate(internal, key, { ...fields, revision });
  runtime.replaceState(current);
  internal.state.set(key, next);
  ensureOwnPlaceholder(internal.target, key);
  if (!initial) {
    runtime.invalidate();
  }
}

function setInternalState(internal, key, fields) {
  const current = internal.state.get(key);
  const state = withUpdate(internal, key, fields);
  runtime.replaceState(current);
  internal.state.set(key, state);
  ensureOwnPlaceholder(internal.target, key);
}

function findRestorableFormula(internal, key) {
  let record = internal;
  let property = key;
  const visited = new Set();

  while (true) {
    const state = record.state.get(property);
    if (!state) {
      return null;
    }
    if (state.kind === 'formula') {
      return state.recipe ? state : null;
    }
    if (state.kind !== 'reference') {
      return null;
    }

    const token = `${record.id}.${String(property)}`;
    if (visited.has(token)) {
      return null;
    }
    visited.add(token);
    record = state.source;
    property = state.key;
  }
}

function createComponentInstance(target, name, renderKind) {
  const id = nextComponentId++;
  const internals = {
    id,
    name,
    label: `${name}#${id}`,
    target,
    proxy: null,
    renderKind,
    state: new Map(),
    owned: new Set(),
    defaults: new Map(),
    eventListeners: new Map(),
    destroyListeners: new Set(),
    animationRequests: [],
    dependencyRevision: 0,
    destroyed: false,
  };
  internalsByTarget.set(target, internals);

  const proxy = new Proxy(target, proxyHandler);
  internals.proxy = proxy;
  targetByProxy.set(proxy, target);
  return internals;
}

function findInternal(value) {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return null;
  }
  const target = targetByProxy.get(value) || value;
  return internalsByTarget.get(target) || null;
}

function directState(state) {
  const visited = new Set();
  let current = state;
  while (current?.kind === 'reference') {
    if (visited.has(current)) {
      return null;
    }
    visited.add(current);
    current = current.source.state.get(current.key);
  }
  return current;
}

function explicitOptionNames(args) {
  const names = new Set();
  for (const arg of args) {
    if (!isPlainObject(arg)) {
      continue;
    }
    for (const [key, value] of Object.entries(arg)) {
      if (value !== undefined) {
        names.add(key);
      }
    }
  }
  return names;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isCloneableObject(value) {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set
  ) {
    return false;
  }
  return Object.prototype.toString.call(value) === '[object Object]';
}

function collectCopiedComponents(value, components, visited = new Set()) {
  const component = findInternal(value);
  if (component) {
    if (components.has(component.proxy)) {
      return;
    }
    components.add(component.proxy);
    for (const state of component.state.values()) {
      if (state.kind === 'reference') {
        collectCopiedComponents(state.source.proxy, components, visited);
      } else if (state.kind === 'member' || state.kind === 'value') {
        collectCopiedComponents(state.value, components, visited);
      }
    }
    for (const child of component.owned) {
      collectCopiedComponents(child, components, visited);
    }
    return;
  }

  if (value === null || typeof value !== 'object' || visited.has(value)) {
    return;
  }
  visited.add(value);

  if (value instanceof Map) {
    for (const [key, entryValue] of value) {
      collectCopiedComponents(key, components, visited);
      collectCopiedComponents(entryValue, components, visited);
    }
    return;
  }
  if (value instanceof Set) {
    for (const entry of value) {
      collectCopiedComponents(entry, components, visited);
    }
    return;
  }
  if (value instanceof Date || value instanceof RegExp) {
    return;
  }

  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && 'value' in descriptor) {
      collectCopiedComponents(descriptor.value, components, visited);
    }
  }
}

function cleanupCopiedComponents(components, source) {
  const sourceComponents = new Set();
  collectCopiedComponents(source, sourceComponents);

  for (const component of components) {
    if (sourceComponents.has(component)) {
      continue;
    }
    const internal = findInternal(component);
    if (!internal) {
      continue;
    }
    for (const child of [...internal.owned]) {
      const childInternal = findInternal(child);
      if (childInternal && sourceComponents.has(childInternal.proxy)) {
        internal.owned.delete(child);
      }
    }
  }

  for (const component of components) {
    if (!sourceComponents.has(component)) {
      component.destroy?.();
    }
  }
}

function createCopyContext(options = {}) {
  return {
    overwriteFormulas: options.overwriteFormulas === true,
    copyComponents: options.copyComponents === true,
    cloneInstances: options.cloneInstances === true,
    createdComponents: [],
    components: new Map(),
    reverseComponents: new Map(),
    sharedComponents: new WeakSet(),
    populatedComponents: new WeakSet(),
    snapshottedComponents: new WeakSet(),
    snapshots: [],
    objects: new WeakMap(),
    reverseObjects: new WeakMap(),
    alignedObjects: new WeakSet(),
    populatedObjects: new WeakSet(),
  };
}

function requireCopyable(internal, operation) {
  if (internal.destroyed) {
    throw new Error(`Cannot ${operation} destroyed component ${internal.label}.`);
  }
}

function canReuseArray(value) {
  if (!Array.isArray(value) || !Object.isExtensible(value)) {
    return false;
  }
  const length = Object.getOwnPropertyDescriptor(value, 'length');
  if (!length?.writable) {
    return false;
  }
  return Reflect.ownKeys(value).every((key) => {
    if (key === 'length') {
      return true;
    }
    return Object.getOwnPropertyDescriptor(value, key)?.configurable === true;
  });
}

function canReusePlainObject(value, prototype) {
  if (
    !isPlainObject(value) ||
    Object.getPrototypeOf(value) !== prototype ||
    !Object.isExtensible(value)
  ) {
    return false;
  }
  return Reflect.ownKeys(value).every(
    (key) => Object.getOwnPropertyDescriptor(value, key)?.configurable === true,
  );
}

function canReuseObject(value, prototype) {
  if (
    !isCloneableObject(value) ||
    Object.getPrototypeOf(value) !== prototype ||
    !Object.isExtensible(value)
  ) {
    return false;
  }
  return Reflect.ownKeys(value).every(
    (key) => Object.getOwnPropertyDescriptor(value, key)?.configurable === true,
  );
}

function canAlignComponent(source, destination) {
  if (source.proxy === destination.proxy) {
    return true;
  }
  const sourcePrototype = Object.getPrototypeOf(source.target);
  const destinationPrototype = Object.getPrototypeOf(destination.target);
  return (
    sourcePrototype === destinationPrototype ||
    sourcePrototype?.isPrototypeOf?.(destinationPrototype) === true
  );
}

function propertyValues(object, skipArrayLength = false) {
  const values = new Map();
  for (const key of Reflect.ownKeys(object)) {
    if (skipArrayLength && key === 'length') {
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor && 'value' in descriptor) {
      values.set(key, descriptor.value);
    }
  }
  return values;
}

function deleteOwnProperties(object, skipArrayLength = false) {
  for (const key of Reflect.ownKeys(object)) {
    if (skipArrayLength && key === 'length') {
      continue;
    }
    delete object[key];
  }
}

// First pass for copy(): map user-created object graphs onto members that the
// destination constructor already created, without overwriting formulas.
function alignCopiedValue(sourceValue, destinationValue, context) {
  const sourceComponent = findInternal(sourceValue);
  const destinationComponent = findInternal(destinationValue);
  if (sourceComponent || destinationComponent) {
    if (sourceComponent && destinationComponent) {
      alignComponentGraph(sourceComponent, destinationComponent, context);
    }
    return;
  }

  if (
    sourceValue === destinationValue &&
    sourceValue !== null &&
    typeof sourceValue === 'object'
  ) {
    context.objects.set(sourceValue, destinationValue);
    context.reverseObjects.set(destinationValue, sourceValue);
    context.alignedObjects.add(sourceValue);
    context.populatedObjects.add(sourceValue);
    return;
  }

  if (
    Array.isArray(sourceValue) &&
    Array.isArray(destinationValue) &&
    canReuseArray(destinationValue)
  ) {
    if (
      context.objects.has(sourceValue) ||
      context.reverseObjects.has(destinationValue)
    ) {
      return;
    }
    context.objects.set(sourceValue, destinationValue);
    context.reverseObjects.set(destinationValue, sourceValue);
    if (context.alignedObjects.has(sourceValue)) {
      return;
    }
    context.alignedObjects.add(sourceValue);
    for (let index = 0; index < sourceValue.length; index += 1) {
      if (index < destinationValue.length) {
        alignCopiedValue(sourceValue[index], destinationValue[index], context);
      }
    }
    return;
  }

  const canAlignObjects = context.cloneInstances
    ? isCloneableObject(sourceValue) &&
      isCloneableObject(destinationValue) &&
      canReuseObject(
        destinationValue,
        Object.getPrototypeOf(sourceValue),
      )
    : isPlainObject(sourceValue) &&
      isPlainObject(destinationValue) &&
      canReusePlainObject(
        destinationValue,
        Object.getPrototypeOf(sourceValue),
      );
  if (canAlignObjects) {
    if (
      context.objects.has(sourceValue) ||
      context.reverseObjects.has(destinationValue)
    ) {
      return;
    }
    context.objects.set(sourceValue, destinationValue);
    context.reverseObjects.set(destinationValue, sourceValue);
    if (context.alignedObjects.has(sourceValue)) {
      return;
    }
    context.alignedObjects.add(sourceValue);
    for (const key of Reflect.ownKeys(sourceValue)) {
      const sourceDescriptor = Object.getOwnPropertyDescriptor(sourceValue, key);
      const destinationDescriptor = Object.getOwnPropertyDescriptor(
        destinationValue,
        key,
      );
      if (
        sourceDescriptor &&
        destinationDescriptor &&
        'value' in sourceDescriptor &&
        'value' in destinationDescriptor
      ) {
        alignCopiedValue(
          sourceDescriptor.value,
          destinationDescriptor.value,
          context,
        );
      }
    }
  }
}

function alignComponentGraph(source, destination, context) {
  requireCopyable(source, 'copy');
  const sourceProxy = source.proxy;
  const destinationProxy = destination.proxy;
  if (context.copyComponents && !canAlignComponent(source, destination)) {
    return null;
  }
  const existing = context.components.get(sourceProxy);
  if (existing) {
    return existing;
  }
  if (context.reverseComponents.has(destinationProxy)) {
    return null;
  }

  context.components.set(sourceProxy, destinationProxy);
  context.reverseComponents.set(destinationProxy, sourceProxy);

  // A factory can intentionally retain an external component by identity.
  if (sourceProxy === destinationProxy) {
    context.sharedComponents.add(sourceProxy);
    return destinationProxy;
  }

  for (const [key, sourceState] of source.state) {
    const destinationState = destination.state.get(key);
    if (!destinationState) {
      continue;
    }
    if (
      (sourceState.kind === 'value' || sourceState.kind === 'member') &&
      sourceState.kind === destinationState.kind
    ) {
      alignCopiedValue(sourceState.value, destinationState.value, context);
    }
  }
  return destinationProxy;
}

function snapshotCopiedValue(value, context) {
  const component = findInternal(value);
  if (component) {
    return snapshotComponentGraph(component, context);
  }

  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return value;
  }
  if (typeof value === 'function') {
    return value;
  }

  const existing = context.objects.get(value);
  if (existing) {
    return existing;
  }

  if (Array.isArray(value)) {
    const copy = new Array(value.length);
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (key === 'length') {
        continue;
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      const copiedDescriptor = { ...descriptor };
      if ('value' in copiedDescriptor) {
        copiedDescriptor.value = snapshotCopiedValue(
          copiedDescriptor.value,
          context,
        );
      }
      Object.defineProperty(copy, key, copiedDescriptor);
    }
    return copy;
  }

  if (isPlainObject(value)) {
    const copy = Object.create(Object.getPrototypeOf(value));
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      const copiedDescriptor = { ...descriptor };
      if ('value' in copiedDescriptor) {
        copiedDescriptor.value = snapshotCopiedValue(
          copiedDescriptor.value,
          context,
        );
      }
      Object.defineProperty(copy, key, copiedDescriptor);
    }
    return copy;
  }

  if (value instanceof Date) {
    const copy = new Date(value.getTime());
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    return copy;
  }

  if (value instanceof RegExp) {
    const copy = new RegExp(value.source, value.flags);
    copy.lastIndex = value.lastIndex;
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    return copy;
  }

  if (value instanceof Map) {
    const copy = new Map();
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    for (const [key, entryValue] of value) {
      copy.set(
        snapshotCopiedValue(key, context),
        snapshotCopiedValue(entryValue, context),
      );
    }
    return copy;
  }

  if (value instanceof Set) {
    const copy = new Set();
    context.objects.set(value, copy);
    context.reverseObjects.set(copy, value);
    context.populatedObjects.add(value);
    for (const entry of value) {
      copy.add(snapshotCopiedValue(entry, context));
    }
    return copy;
  }

  return value;
}

function snapshotComponentGraph(source, context) {
  const sourceProxy = source.proxy;
  const existing = context.components.get(sourceProxy);
  if (existing) {
    return existing;
  }
  requireCopyable(source, 'snapshot');

  const target = Object.create(Object.getPrototypeOf(source.target));
  const copy = createComponentInstance(target, source.name, source.renderKind);
  const copyProxy = copy.proxy;
  context.components.set(sourceProxy, copyProxy);
  context.reverseComponents.set(copyProxy, sourceProxy);
  context.snapshottedComponents.add(sourceProxy);
  context.snapshots.push(copy);

  for (const [key, state] of source.state) {
    if (state.kind === 'raw') {
      setInternalState(copy, key, {
        kind: 'raw',
        value: state.value,
        revision: state.revision,
      });
      continue;
    }
    if (state.kind === 'member') {
      setInternalState(copy, key, {
        kind: 'member',
        value: snapshotCopiedValue(state.value, context),
        revision: state.revision,
      });
      continue;
    }
    const current = runtime.read(source, key, state);
    setInternalState(copy, key, {
      kind: 'value',
      value: snapshotCopiedValue(current, context),
      revision: state.revision,
    });
  }

  for (const child of source.owned) {
    const childComponent = findInternal(child);
    const copiedChild = childComponent
      ? snapshotComponentGraph(childComponent, context)
      : snapshotCopiedValue(child, context);
    copy.owned.add(copiedChild);
  }

  return copyProxy;
}

function copyArrayValue(source, preferred, context) {
  if (context.populatedObjects.has(source)) {
    return context.objects.get(source);
  }

  let copy = context.objects.get(source);
  let hadMapping = Boolean(copy);
  if (!copy) {
    if (canReuseArray(preferred) && !context.reverseObjects.has(preferred)) {
      copy = preferred;
    } else {
      copy = new Array(source.length);
    }
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
  } else if (!Array.isArray(copy)) {
    copy = new Array(source.length);
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
    hadMapping = false;
  }

  const previous = hadMapping ? propertyValues(copy, true) : null;
  deleteOwnProperties(copy, true);
  copy.length = source.length;
  context.populatedObjects.add(source);

  for (const key of Reflect.ownKeys(source)) {
    if (key === 'length') {
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    const copiedDescriptor = { ...descriptor };
    if ('value' in copiedDescriptor) {
      copiedDescriptor.value = copyValue(
        copiedDescriptor.value,
        previous?.get(key),
        context,
      );
    }
    Object.defineProperty(copy, key, copiedDescriptor);
  }
  return copy;
}

function copyPlainObjectValue(source, preferred, context) {
  if (context.populatedObjects.has(source)) {
    return context.objects.get(source);
  }

  const prototype = Object.getPrototypeOf(source);
  let copy = context.objects.get(source);
  let hadMapping = Boolean(copy);
  if (!copy) {
    if (
      canReusePlainObject(preferred, prototype) &&
      !context.reverseObjects.has(preferred)
    ) {
      copy = preferred;
    } else {
      copy = Object.create(prototype);
    }
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
  } else if (
    !isPlainObject(copy) ||
    Object.getPrototypeOf(copy) !== prototype ||
    !Object.isExtensible(copy)
  ) {
    copy = Object.create(prototype);
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
    hadMapping = false;
  }

  const previous = hadMapping ? propertyValues(copy) : null;
  deleteOwnProperties(copy);
  context.populatedObjects.add(source);

  for (const key of Reflect.ownKeys(source)) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    const copiedDescriptor = { ...descriptor };
    if ('value' in copiedDescriptor) {
      copiedDescriptor.value = copyValue(
        copiedDescriptor.value,
        previous?.get(key),
        context,
      );
    }
    Object.defineProperty(copy, key, copiedDescriptor);
  }
  return copy;
}

function copyObjectValue(source, preferred, context) {
  if (context.populatedObjects.has(source)) {
    return context.objects.get(source);
  }

  const prototype = Object.getPrototypeOf(source);
  let copy = context.objects.get(source);
  let hadMapping = Boolean(copy);
  if (!copy) {
    if (
      canReuseObject(preferred, prototype) &&
      preferred !== source &&
      !context.reverseObjects.has(preferred)
    ) {
      copy = preferred;
    } else {
      copy = Object.create(prototype);
    }
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
  } else if (
    !isCloneableObject(copy) ||
    Object.getPrototypeOf(copy) !== prototype ||
    !Object.isExtensible(copy)
  ) {
    copy = Object.create(prototype);
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
    hadMapping = false;
  }

  const previous = hadMapping ? propertyValues(copy) : null;
  deleteOwnProperties(copy);
  context.populatedObjects.add(source);

  for (const key of Reflect.ownKeys(source)) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    const copiedDescriptor = { ...descriptor };
    if ('value' in copiedDescriptor) {
      copiedDescriptor.value = copyValue(
        copiedDescriptor.value,
        previous?.get(key),
        context,
      );
    }
    Object.defineProperty(copy, key, copiedDescriptor);
  }
  return copy;
}

function copyComponentByConstructor(source, context) {
  requireCopyable(source, 'copy');
  const Constructor = source.target.constructor;
  if (typeof Constructor !== 'function') {
    throw new Error(
      `Cannot copy ${source.label} without a constructor. Provide a factory.`,
    );
  }

  const destination = new Constructor();
  const destinationInternal = findInternal(destination);
  if (!destinationInternal) {
    throw new TypeError('Component constructor must produce a component.');
  }
  if (destinationInternal.destroyed) {
    throw new Error('Component constructor returned a destroyed component.');
  }
  if (destinationInternal.proxy === source.proxy) {
    throw new Error('Component constructor must produce a new component.');
  }

  context.createdComponents.push(destinationInternal.proxy);
  alignComponentGraph(source, destinationInternal, context);
  return destinationInternal.proxy;
}

function copyMapValue(source, preferred, context) {
  if (context.populatedObjects.has(source)) {
    return context.objects.get(source);
  }
  let copy = context.objects.get(source);
  const hadMapping = Boolean(copy);
  if (!copy) {
    if (
      preferred instanceof Map &&
      preferred !== source &&
      !context.reverseObjects.has(preferred)
    ) {
      copy = preferred;
    } else {
      copy = new Map();
    }
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
  }
  context.populatedObjects.add(source);
  if (hadMapping) {
    copy.clear();
  }
  for (const [key, value] of source) {
    copy.set(
      copyValue(key, undefined, context),
      copyValue(value, undefined, context),
    );
  }
  return copy;
}

function copySetValue(source, preferred, context) {
  if (context.populatedObjects.has(source)) {
    return context.objects.get(source);
  }
  let copy = context.objects.get(source);
  const hadMapping = Boolean(copy);
  if (!copy) {
    if (
      preferred instanceof Set &&
      preferred !== source &&
      !context.reverseObjects.has(preferred)
    ) {
      copy = preferred;
    } else {
      copy = new Set();
    }
    context.objects.set(source, copy);
    context.reverseObjects.set(copy, source);
  }
  context.populatedObjects.add(source);
  if (hadMapping) {
    copy.clear();
  }
  for (const value of source) {
    copy.add(copyValue(value, undefined, context));
  }
  return copy;
}

function copyValue(value, preferred, context) {
  const component = findInternal(value);
  if (component) {
    const existing = context.components.get(component.proxy);
    if (existing) {
      return populateAlignedComponent(component, context);
    }
    const preferredComponent = findInternal(preferred);
    if (preferredComponent) {
      if (context.copyComponents && !canAlignComponent(component, preferredComponent)) {
        throw new Error(
          `copyObject() factory component ${preferredComponent.label} must match ${component.label}.`,
        );
      }
      const aligned = alignComponentGraph(component, preferredComponent, context);
      if (aligned) {
        return populateAlignedComponent(component, context);
      }
    }
    if (context.copyComponents) {
      copyComponentByConstructor(component, context);
      return populateAlignedComponent(component, context);
    }
    return snapshotComponentGraph(component, context);
  }

  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return value;
  }
  if (typeof value === 'function') {
    return value;
  }
  if (Array.isArray(value)) {
    return copyArrayValue(value, preferred, context);
  }
  if (isPlainObject(value)) {
    return copyPlainObjectValue(value, preferred, context);
  }
  if (context.cloneInstances && isCloneableObject(value)) {
    return copyObjectValue(value, preferred, context);
  }
  if (value instanceof Map) {
    return copyMapValue(value, preferred, context);
  }
  if (value instanceof Set) {
    return copySetValue(value, preferred, context);
  }
  if (value instanceof Date) {
    if (
      preferred instanceof Date &&
      preferred !== value &&
      !context.reverseObjects.has(preferred)
    ) {
      preferred.setTime(value.getTime());
      context.objects.set(value, preferred);
      context.reverseObjects.set(preferred, value);
      context.populatedObjects.add(value);
      return preferred;
    }
    return snapshotCopiedValue(value, context);
  }
  if (value instanceof RegExp) {
    if (
      preferred instanceof RegExp &&
      preferred !== value &&
      preferred.source === value.source &&
      preferred.flags === value.flags &&
      !context.reverseObjects.has(preferred)
    ) {
      preferred.lastIndex = value.lastIndex;
      context.objects.set(value, preferred);
      context.reverseObjects.set(preferred, value);
      context.populatedObjects.add(value);
      return preferred;
    }
    return snapshotCopiedValue(value, context);
  }
  return value;
}

function populateAlignedComponent(source, context) {
  const sourceProxy = source.proxy;
  const destinationProxy = context.components.get(sourceProxy);
  if (!destinationProxy) {
    return null;
  }
  if (
    context.sharedComponents.has(sourceProxy) ||
    context.snapshottedComponents.has(sourceProxy) ||
    context.populatedComponents.has(sourceProxy)
  ) {
    return destinationProxy;
  }

  context.populatedComponents.add(sourceProxy);
  const destination = getInternal(destinationProxy);
  for (const [key, sourceState] of source.state) {
    const destinationState = destination.state.get(key);
    if (
      sourceState.kind === 'formula' &&
      destinationState?.kind === 'formula' &&
      !context.overwriteFormulas
    ) {
      continue;
    }
    if (sourceState.kind === 'formula') {
      setInternalState(destination, key, {
        kind: 'formula',
        fn: sourceState.fn,
        recipe: sourceState.recipe,
        revision: sourceState.revision,
      });
      continue;
    }
    if (sourceState.kind === 'raw') {
      setInternalState(destination, key, {
        kind: 'raw',
        value: sourceState.value,
        revision: sourceState.revision,
      });
      continue;
    }
    if (sourceState.kind === 'member') {
      const preferred =
        destinationState?.kind === 'member'
          ? destinationState.value
          : undefined;
      setInternalState(destination, key, {
        kind: 'member',
        value: copyValue(sourceState.value, preferred, context),
        revision: sourceState.revision,
      });
      continue;
    }

    const current = runtime.read(source, key, sourceState);
    const preferred =
      destinationState?.kind === 'value' ? destinationState.value : undefined;
    setInternalState(destination, key, {
      kind: 'value',
      value: copyValue(current, preferred, context),
      revision: sourceState.revision,
    });
  }

  for (const child of source.owned) {
    const copied = copyValue(child, undefined, context);
    if (copied !== undefined) {
      destination.owned.add(copied);
    }
  }
  return destinationProxy;
}

const proxyHandler = {
  get(target, key, receiver) {
    if (typeof key === 'symbol') {
      return Reflect.get(target, key, receiver);
    }
    const internal = internalsByTarget.get(target);
    const state = internal.state.get(key);
    if (state) {
      if (state.kind === 'raw' || state.kind === 'member') {
        return state.value;
      }
      if (state.kind === 'reference') {
        const targetState = directState(state);
        if (
          !targetState ||
          targetState.kind === 'raw' ||
          targetState.kind === 'member'
        ) {
          return runtime.read(internal, key, state);
        }
      }
      return state.update;
    }
    return Reflect.get(target, key, receiver);
  },

  set(target, key, value, receiver) {
    if (typeof key === 'symbol') {
      return Reflect.set(target, key, value, receiver);
    }
    const internal = internalsByTarget.get(target);
    if (RESERVED_METHODS.has(key) && !internal.state.has(key)) {
      throw new Error(`Component property "${String(key)}" is reserved.`);
    }
    assignState(internal, key, value);
    return true;
  },

  defineProperty(target, key, descriptor) {
    if (typeof key === 'symbol' || !('value' in descriptor)) {
      return Reflect.defineProperty(target, key, descriptor);
    }
    const internal = internalsByTarget.get(target);
    if (RESERVED_METHODS.has(key) && !internal.state.has(key)) {
      throw new Error(`Component property "${String(key)}" is reserved.`);
    }
    ensureOwnPlaceholder(target, key);
    assignState(internal, key, descriptor.value);
    return true;
  },

  deleteProperty(target, key) {
    if (typeof key === 'symbol') {
      return Reflect.deleteProperty(target, key);
    }
    const internal = internalsByTarget.get(target);
    if (runtime.isEvaluating()) {
      throw new FormulaError(
        `Property deletion "${internal.label}.${String(key)}" is not allowed inside an update function. Update functions must be pure.`,
      );
    }
    if (!internal.state.has(key)) {
      return Reflect.deleteProperty(target, key);
    }
    runtime.replaceState(internal.state.get(key));
    internal.state.delete(key);
    Reflect.deleteProperty(target, key);
    runtime.invalidate();
    return true;
  },

  has(target, key) {
    if (typeof key !== 'symbol') {
      const internal = internalsByTarget.get(target);
      if (internal.state.has(key)) {
        return true;
      }
    }
    return Reflect.has(target, key);
  },
};

export class Component {
  static renderKind = null;

  constructor() {
    const internals = createComponentInstance(
      this,
      new.target?.name || 'Component',
      new.target?.renderKind ?? null,
    );

    const defaults = new Map(Object.entries({
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      styles: {},
      visible: true,
      opacity: 1,
      rotation: 0,
      rotationOriginX: null,
      rotationOriginY: null,
      zIndex: 0,
      pointerEvents: 'auto',
      cursor: 'default',
      role: '',
      ariaLabel: '',
      tabIndex: -1,
      focusColor: 'rgba(37, 99, 235, 0.38)',
    }));
    for (const [key, value] of globalDefaults) {
      defaults.set(key, value);
    }
    for (const [key, value] of defaults) {
      assignState(internals, key, value, { initial: true });
    }

    runtime.register(internals.proxy);
    return internals.proxy;
  }

  setDefaults(properties) {
    const internal = getInternal(this);
    if (internal.destroyed) {
      throw new Error(
        `Cannot set defaults on destroyed component ${internal.label}.`,
      );
    }
    internal.defaults = normalizeDefaults(properties);
    return this;
  }

  create(Constructor, ...args) {
    const internal = getInternal(this);
    if (internal.destroyed) {
      throw new Error(
        `Cannot create a component for destroyed owner ${internal.label}.`,
      );
    }
    if (typeof Constructor !== 'function') {
      throw new TypeError('create() expects a component constructor or factory.');
    }

    const constructing = isConstructor(Constructor);
    const defaults = constructing
      ? [...internal.defaults.entries()]
      : [];
    const explicit = constructing ? explicitOptionNames(args) : null;

    let created;
    if (constructing) {
      created = Reflect.construct(Constructor, args);
    } else if (args.length === 0) {
      created = Constructor();
    } else {
      throw new TypeError(
        'create() factories must take no arguments; bind values in the factory closure.',
      );
    }

    const child = findInternal(created);
    if (!child) {
      throw new TypeError(
        'create() constructor or factory must produce a Component.',
      );
    }
    if (child.proxy === internal.proxy) {
      throw new Error('create() must produce a new component.');
    }
    if (child.destroyed) {
      throw new Error('create() cannot own a destroyed component.');
    }

    for (const [key, value] of defaults) {
      if (!explicit.has(key)) {
        child.proxy[key] = value;
      }
    }

    internal.owned.add(child.proxy);
    return child.proxy;
  }

  own(...children) {
    const internal = getInternal(this);
    for (const child of children.flat(Infinity)) {
      if (child && child !== this) {
        internal.owned.add(child);
      }
    }
    return this;
  }

  listen(type, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('listen(type, handler) expects a function.');
    }
    const internal = getInternal(this);
    let handlers = internal.eventListeners.get(type);
    if (!handlers) {
      handlers = new Set();
      internal.eventListeners.set(type, handlers);
    }
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  listenDestroy(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('listenDestroy(handler) expects a function.');
    }
    const internal = getInternal(this);
    if (internal.destroyed) {
      return () => {};
    }
    internal.destroyListeners.add(handler);
    return () => internal.destroyListeners.delete(handler);
  }

  isDestroyed() {
    return getInternal(this).destroyed;
  }

  setStyle(style) {
    return setStyle(this, style);
  }

  setStyleWhen(condition, style, styleNormal) {
    return setStyleWhen(this, condition, style, styleNormal);
  }

  animate(style, options = {}) {
    const keys = readAnimatedKeys(style);
    const settings = normalizeAnimationOptions(options);
    setStyle(this, style);
    if (keys.length > 0) {
      const internal = getInternal(this);
      internal.animationRequests.push({
        id: nextAnimationId++,
        keys,
        duration: settings.duration,
        easing: settings.easing,
      });
    }
    return this;
  }

  copy(factory) {
    const source = getInternal(this);
    requireCopyable(source, 'copy');
    if (factory !== undefined && typeof factory !== 'function') {
      throw new TypeError('copy(factory) expects a function when an argument is provided.');
    }

    let destination;
    if (factory) {
      destination = factory();
    } else {
      const Constructor = source.target.constructor;
      if (typeof Constructor !== 'function') {
        throw new Error(
          `Cannot copy ${source.label} without a constructor. Provide a factory: source.copy(() => ...).`,
        );
      }
      destination = new Constructor();
    }

    const destinationInternal = findInternal(destination);
    if (!destinationInternal) {
      throw new TypeError('copy() constructor or factory must produce a Component.');
    }
    if (destinationInternal.destroyed) {
      throw new Error('copy() constructor or factory returned a destroyed component.');
    }
    if (destinationInternal.proxy === source.proxy) {
      throw new Error('copy() must produce a new component rather than reuse its source.');
    }

    const context = createCopyContext();
    try {
      const aligned = alignComponentGraph(source, destinationInternal, context);
      if (aligned !== destinationInternal.proxy) {
        throw new Error('copy() could not align the new component with its source.');
      }
      populateAlignedComponent(source, context);
      for (const snapshot of context.snapshots) {
        runtime.register(snapshot.proxy);
      }
      runtime.invalidate();
      return destinationInternal.proxy;
    } catch (error) {
      destinationInternal.proxy.destroy();
      throw error;
    }
  }

  copySnapshot() {
    const source = getInternal(this);
    requireCopyable(source, 'snapshot');
    const context = createCopyContext();
    const snapshot = snapshotComponentGraph(source, context);
    for (const component of context.snapshots) {
      runtime.register(component.proxy);
    }
    runtime.invalidate();
    return snapshot;
  }

  copyMirror() {
    const source = getInternal(this);
    requireCopyable(source, 'mirror');

    const target = Object.create(Object.getPrototypeOf(source.target));
    const copy = createComponentInstance(target, source.name, source.renderKind);

    for (const key of source.state.keys()) {
      const state = source.state.get(key);
      setInternalState(copy, key, {
        kind: 'reference',
        source,
        key,
        revision: state.revision,
      });
    }

    runtime.register(copy.proxy);
    return copy.proxy;
  }

  restoreFormulas(...keys) {
    const internal = getInternal(this);
    if (internal.destroyed) {
      throw new Error(
        `Cannot restore formulas on destroyed component ${internal.label}.`,
      );
    }
    if (runtime.isEvaluating()) {
      throw new FormulaError(
        `Restoring formulas on "${internal.label}" is not allowed inside an update function. Update functions must be pure.`,
      );
    }

    const selected = [];
    if (keys.length === 0) {
      for (const [key, state] of internal.state) {
        if (state.kind !== 'reference') {
          continue;
        }
        const restorable = findRestorableFormula(internal, key);
        if (restorable) {
          selected.push([key, restorable]);
        }
      }
    } else {
      const names = new Set();
      for (const key of keys.flat(Infinity)) {
        if (typeof key !== 'string') {
          throw new TypeError(
            'restoreFormulas() property names must be strings.',
          );
        }
        names.add(key);
      }
      for (const key of names) {
        if (!internal.state.has(key)) {
          throw new Error(
            `Cannot restore formula for missing property "${internal.label}.${key}".`,
          );
        }
        const restorable = findRestorableFormula(internal, key);
        if (!restorable) {
          throw new Error(
            `Cannot restore "${internal.label}.${key}": it does not reference a formula declared with formula().`,
          );
        }
        selected.push([key, restorable]);
      }
    }

    for (const [key, state] of selected) {
      assignState(internal, key, formula(state.recipe));
    }
    return this;
  }

  destroy() {
    const internal = getInternal(this);
    if (internal.destroyed) {
      return;
    }
    internal.destroyed = true;
    const destroyListeners = [...internal.destroyListeners];
    internal.destroyListeners.clear();
    let firstError = null;
    for (const child of [...internal.owned]) {
      try {
        child.destroy?.();
      } catch (error) {
        firstError ??= error;
      }
    }
    internal.owned.clear();
    internal.eventListeners.clear();
    internal.animationRequests.length = 0;
    for (const state of internal.state.values()) {
      runtime.replaceState(state);
    }
    runtime.unregister(internal.proxy);
    for (const listener of destroyListeners) {
      try {
        listener.call(internal.proxy, internal.proxy);
      } catch (error) {
        firstError ??= error;
      }
    }
    if (firstError) {
      throw firstError;
    }
  }
}

export function installComponentMethods(methods) {
  if (!isPlainObject(methods)) {
    throw new TypeError('installComponentMethods() expects a plain object.');
  }

  const entries = Object.entries(methods);
  for (const [name, method] of entries) {
    if (typeof method !== 'function') {
      throw new TypeError(
        `Component method "${name}" must be a function.`,
      );
    }
    if (
      RESERVED_METHODS.has(name) ||
      name in Component.prototype ||
      name === 'constructor' ||
      name === '__proto__' ||
      name === 'prototype'
    ) {
      throw new Error(`Component method "${name}" already exists.`);
    }
  }

  for (const [name, method] of entries) {
    Object.defineProperty(Component.prototype, name, {
      value: method,
      writable: true,
      enumerable: false,
      configurable: true,
    });
    RESERVED_METHODS.add(name);
  }
}

export function copyObject(source, factory) {
  const sourceComponent = findInternal(source);
  if (sourceComponent) {
    return sourceComponent.proxy.copy(factory);
  }
  if (source === null || typeof source !== 'object') {
    throw new TypeError('copyObject() expects an object.');
  }
  if (factory !== undefined && typeof factory !== 'function') {
    throw new TypeError(
      'copyObject(source, factory) expects a factory function.',
    );
  }

  const destination = factory
    ? factory()
    : Object.create(Object.getPrototypeOf(source));
  if (destination === null || typeof destination !== 'object') {
    throw new TypeError('copyObject() factory must produce an object.');
  }
  if (destination === source) {
    throw new Error(
      'copyObject() must produce a new composite object rather than reuse its source.',
    );
  }
  if (findInternal(destination)) {
    destination.destroy();
    throw new TypeError(
      'copyObject() factory must produce a composite object, not a Component.',
    );
  }

  const context = createCopyContext({
    overwriteFormulas: true,
    copyComponents: true,
    cloneInstances: true,
  });
  const destinationComponents = new Set();
  collectCopiedComponents(destination, destinationComponents);
  try {
    alignCopiedValue(source, destination, context);
    const result = copyValue(source, destination, context);
    if (result !== destination) {
      throw new Error(
        'copyObject() could not align the factory result with its source.',
      );
    }
    runtime.invalidate();
    return destination;
  } catch (error) {
    collectCopiedComponents(destination, destinationComponents);
    for (const component of context.createdComponents) {
      collectCopiedComponents(component, destinationComponents);
    }
    cleanupCopiedComponents(destinationComponents, source);
    throw error;
  }
}

export function getInternal(component) {
  const target = targetByProxy.get(component) || component;
  const internal = internalsByTarget.get(target);
  if (!internal) {
    throw new TypeError('Expected a Component instance.');
  }
  return internal;
}

export function consumeAnimationRequests(component) {
  const internal = getInternal(component);
  if (internal.animationRequests.length === 0) {
    return [];
  }
  return internal.animationRequests.splice(0);
}

export function componentLabel(component) {
  return labelFor(component);
}

export function isEventProperty(key) {
  return EVENT_PROPERTY.test(key);
}
