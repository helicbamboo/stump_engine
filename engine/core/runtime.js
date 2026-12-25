export class FormulaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FormulaError';
  }
}

const FIXED_POINT_PASS_LIMIT = 32;
const FIXED_POINT_EPSILON = 1e-6;
const WIDE_CHAR =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u;

export function fixedPoint(initial, recipe) {
  const validInitial =
    typeof initial === 'function' ||
    (typeof initial === 'number' && Number.isFinite(initial));
  if (!validInitial) {
    throw new TypeError(
      'fixedPoint(initial, recipe) expects a finite initial value or function.',
    );
  }
  if (typeof recipe !== 'function') {
    throw new TypeError(
      'fixedPoint(initial, recipe) expects a recipe function.',
    );
  }

  const token = {};
  return function fixedPointValue() {
    return runtime.resolveFixedPoint(token, initial, recipe);
  };
}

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

function estimateCharWidth(char, fontSize) {
  return WIDE_CHAR.test(char) ? fontSize : fontSize * 0.56;
}

function estimateWrappedLineCount(line, wrapWidth, fontSize, letterSpacing) {
  const chars = [...line];
  if (chars.length === 0) {
    return 1;
  }

  let lines = 1;
  let usedWidth = 0;
  for (const char of chars) {
    const advance = Math.max(
      0,
      estimateCharWidth(char, fontSize) + letterSpacing,
    );
    if (usedWidth > 0 && usedWidth + advance > wrapWidth) {
      lines += 1;
      usedWidth = 0;
    }
    usedWidth += advance;
  }
  return lines;
}

function getEstimatedContent(text, options = {}) {
  const content = String(text ?? '');
  if (options.richText !== true) {
    return content;
  }
  return content
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '');
}

function estimateText(text, style = {}, options = {}) {
  const content = getEstimatedContent(text, options);
  const fontSize = Math.max(0, numeric(style.fontSize, 16));
  const lineHeight = Math.max(0, numeric(style.lineHeight, 1.35));
  const letterSpacing = numeric(style.letterSpacing, 0);
  const whiteSpace = String(style.whiteSpace ?? 'pre-wrap');
  const canWrap = whiteSpace !== 'pre' && whiteSpace !== 'nowrap';
  const lines = content.split('\n');
  const wrapWidth = canWrap ? wrapWidthOf(style.wrapWidth) : null;
  let width = 0;
  let lineCount = 0;

  for (const line of lines) {
    const chars = [...line];
    let lineWidth = 0;
    for (const char of chars) {
      lineWidth += estimateCharWidth(char, fontSize);
    }
    lineWidth += Math.max(0, chars.length - 1) * letterSpacing;
    width = Math.max(width, lineWidth);
    lineCount +=
      wrapWidth === null
        ? 1
        : estimateWrappedLineCount(line, wrapWidth, fontSize, letterSpacing);
  }

  const measuredWidth = Math.ceil(width);
  return {
    width: wrapWidth === null ? measuredWidth : Math.min(measuredWidth, wrapWidth),
    height: Math.max(1, lineCount) * fontSize * lineHeight,
  };
}

function normalizeListItems(items) {
  if (!Array.isArray(items)) {
    throw new TypeError('NativeList items must be an array.');
  }
  return items.map((item) => String(item ?? ''));
}

function listPadding(style) {
  const value = style.paddingInlineStart ?? style.paddingLeft;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }
  return 24;
}

function estimateList(items, style = {}, options = {}) {
  const normalized = normalizeListItems(items);
  const padding = listPadding(style);
  const wrapWidth = wrapWidthOf(options.wrapWidth);
  let naturalWidth = padding;
  let height = 0;

  for (let index = 0; index < normalized.length; index += 1) {
    const item = normalized[index];
    const natural = estimateText(item, style);
    naturalWidth = Math.max(naturalWidth, padding + natural.width);
    const contentWidth =
      wrapWidth === null ? null : Math.max(1, wrapWidth - padding);
    const wrapped = estimateText(item, {
      ...style,
      wrapWidth: contentWidth,
    });
    height += wrapped.height;
  }

  return {
    width:
      wrapWidth === null
        ? Math.ceil(naturalWidth)
        : Math.min(Math.ceil(naturalWidth), wrapWidth),
    height: Math.max(height, estimateText('', style).height),
  };
}

export class Runtime {
  constructor() {
    this.revision = 0;
    this.components = new Set();
    this.listeners = new Set();
    this.formulaStates = new Set();
    this.scheduled = false;
    this.evalStack = [];
    this.fixedPointFrames = [];
    this.fixedPointDepth = 0;
    this.metrics = null;
    this.listMetrics = null;
    this.pendingLayoutInvalidation = false;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  register(component) {
    this.components.add(component);
    this.invalidate();
  }

  unregister(component) {
    if (this.components.delete(component)) {
      this.invalidate();
    }
  }

  replaceState(state) {
    if (!state) {
      return;
    }
    if (state.owner) {
      state.owner.dependencyRevision += 1;
    }
    this.formulaStates.delete(state);
    this.detachDependencies(state);
    this.invalidateDependents(state);
  }

  invalidate(kind = 'layout') {
    this.revision += 1;
    if (kind !== 'scroll' && this.listeners.size > 0) {
      this.pendingLayoutInvalidation = true;
    }
    if (this.listeners.size > 0 && !this.scheduled) {
      this.scheduled = true;
      queueMicrotask(() => this.flush());
    }
  }

  touch() {
    this.revision += 1;
    for (const state of [...this.formulaStates]) {
      this.markStateDirty(state);
    }
  }

  flush() {
    this.scheduled = false;
    const layoutChanged = this.pendingLayoutInvalidation;
    this.pendingLayoutInvalidation = false;
    for (const listener of [...this.listeners]) {
      listener(
        this.revision,
        layoutChanged ? { kind: 'layout' } : { kind: 'scroll' },
      );
    }
  }

  async settle() {
    await Promise.resolve();
    if (this.scheduled) {
      await Promise.resolve();
    }
  }

  isEvaluating() {
    return this.fixedPointDepth > 0 || this.evalStack.length > 0;
  }

  resolveFixedPoint(token, initial, recipe) {
    for (let index = this.fixedPointFrames.length - 1; index >= 0; index -= 1) {
      const active = this.fixedPointFrames[index];
      if (active.token === token) {
        if (active.initializing) {
          throw new FormulaError(
            'Fixed point initial value cannot depend on itself.',
          );
        }
        return active.candidate;
      }
    }

    const outerStack = this.evalStack;
    const outerParent = outerStack[outerStack.length - 1] || null;
    const outerFixedPoint =
      this.fixedPointFrames[this.fixedPointFrames.length - 1] || null;
    const initializing = typeof initial === 'function';
    const frame = {
      token,
      candidate: initializing ? 0 : initial,
      initializing,
      depStates: new Set(),
    };
    this.evalStack = [];
    this.fixedPointFrames.push(frame);
    this.fixedPointDepth += 1;

    try {
      let candidate = initializing ? initial() : initial;
      frame.initializing = false;
      if (typeof candidate !== 'number' || !Number.isFinite(candidate)) {
        throw new FormulaError(
          'Fixed point initial function must return a finite number.',
        );
      }
      for (let pass = 0; pass < FIXED_POINT_PASS_LIMIT; pass += 1) {
        frame.candidate = candidate;
        const next = recipe(candidate);
        if (typeof next !== 'number' || !Number.isFinite(next)) {
          throw new FormulaError(
            'Fixed point formula must return a finite number.',
          );
        }
        if (Math.abs(next - candidate) <= FIXED_POINT_EPSILON) {
          return next;
        }
        candidate = next;
      }
      throw new FormulaError(
        `Fixed point did not converge after ${FIXED_POINT_PASS_LIMIT} passes.`,
      );
    } finally {
      if (outerParent) {
        for (const dependency of frame.depStates) {
          this.addFrameDependency(outerParent, dependency);
        }
      }
      if (outerFixedPoint) {
        for (const dependency of frame.depStates) {
          outerFixedPoint.depStates.add(dependency);
        }
      }
      this.fixedPointFrames.pop();
      this.fixedPointDepth -= 1;
      this.evalStack = outerStack;
    }
  }

  read(record, key, state) {
    const token = `${record.id}.${key}`;
    const label = `${record.label}.${key}`;
    const parentFrame = this.evalStack[this.evalStack.length - 1];
    if (parentFrame) {
      this.addFrameDependency(parentFrame, state);
    } else if (this.fixedPointDepth > 0) {
      const fixedPointFrame =
        this.fixedPointFrames[this.fixedPointFrames.length - 1];
      fixedPointFrame?.depStates.add(state);
    }

    if (state.kind === 'reference') {
      const sourceState = state.source.state.get(state.key);
      if (!sourceState) {
        return undefined;
      }
      return this.read(state.source, state.key, sourceState);
    }
    if (state.kind === 'raw') {
      return state.value;
    }
    if (state.kind === 'member') {
      return state.value;
    }
    if (state.kind === 'value') {
      return state.value;
    }
    const speculative = this.fixedPointDepth > 0;
    if (!speculative && state.hasCache && !state.dirty) {
      return state.cachedValue;
    }

    const cycleStart = this.evalStack.findIndex((frame) => frame.token === token);
    if (cycleStart !== -1) {
      const chain = [
        ...this.evalStack.slice(cycleStart).map((frame) => frame.label),
        label,
      ];
      throw new FormulaError(`Dependency cycle: ${chain.join(' -> ')}`);
    }

    const frame = {
      token,
      label,
      state,
      deps: new Map(),
      depStates: new Set(),
    };
    this.evalStack.push(frame);
    try {
      const value = state.fn.call(record.proxy, record.proxy);
      if (!speculative) {
        this.setDependencies(state, frame);
        state.cachedValue = value;
        state.hasCache = true;
        state.dirty = false;
        this.formulaStates.add(state);
      }
      return value;
    } finally {
      this.evalStack.pop();
    }
  }

  addFrameDependency(frame, state) {
    if (!frame || frame.state === state) {
      return;
    }
    const token = `${state.owner.id}.${String(state.key)}`;
    frame.deps.set(token, state.owner);
    frame.depStates.add(state);
  }

  setDependencies(state, frame) {
    const nextDependencies =
      frame.depStates.size > 0 ? frame.depStates : null;
    if (sameDependencySet(state.depStates, nextDependencies)) {
      state.deps = frame.deps;
      return;
    }
    this.detachDependencies(state);
    state.deps = frame.deps;
    state.depStates = nextDependencies;
    state.owner.dependencyRevision += 1;
    if (!state.depStates) {
      return;
    }
    for (const dependency of state.depStates) {
      if (!dependency.dependents) {
        dependency.dependents = new Set();
      }
      dependency.dependents.add(state);
    }
  }

  detachDependencies(state) {
    if (!state.depStates) {
      return;
    }
    for (const dependency of state.depStates) {
      dependency.dependents?.delete(state);
      if (dependency.dependents?.size === 0) {
        dependency.dependents = null;
      }
    }
    state.depStates = null;
  }

  invalidateDependents(state) {
    const dependents = state.dependents;
    if (!dependents || dependents.size === 0) {
      state.dependents = null;
      return;
    }
    state.dependents = null;
    for (const dependent of [...dependents]) {
      this.markStateDirty(dependent);
    }
  }

  markStateDirty(state) {
    if (state.kind !== 'formula' || state.dirty) {
      return;
    }
    state.owner.dependencyRevision += 1;
    state.dirty = true;
    state.hasCache = false;
    this.formulaStates.delete(state);
    this.detachDependencies(state);
    this.invalidateDependents(state);
  }

  measureText(text, style = {}, options = {}) {
    if (this.metrics) {
      return this.metrics(text, style, options);
    }
    return estimateText(text, style, options);
  }

  setMetrics(metrics) {
    this.metrics = metrics;
  }

  measureList(items, style = {}, options = {}) {
    if (this.listMetrics) {
      return this.listMetrics(items, style, options);
    }
    return estimateList(items, style, options);
  }

  setListMetrics(metrics) {
    this.listMetrics = metrics;
  }

  dependsOn(
    record,
    key,
    targetRecord,
    targetKey,
    visited = new Set(),
  ) {
    const targetState = targetRecord.state.get(targetKey);
    return this.dependsOnState(
      record.state.get(key),
      targetState,
      visited,
    );
  }

  dependsOnState(state, targetState, visited = new Set()) {
    while (state?.kind === 'reference') {
      state = state.source.state.get(state.key);
    }
    if (!state) {
      return false;
    }
    if (state === targetState) {
      return true;
    }
    if (visited.has(state)) {
      return false;
    }
    visited.add(state);
    if (!state.depStates) {
      return false;
    }
    for (const dependency of state.depStates) {
      if (this.dependsOnState(dependency, targetState, visited)) {
        return true;
      }
    }
    return false;
  }

  dependsOnAny(record, targetRecord, targetKey) {
    for (const key of record.state.keys()) {
      if (
        this.dependsOn(
          record,
          key,
          targetRecord,
          targetKey,
        )
      ) {
        return true;
      }
    }
    return false;
  }
}

function sameDependencySet(first, second) {
  if (first === second) {
    return true;
  }
  if (!first || !second || first.size !== second.size) {
    return false;
  }
  for (const dependency of first) {
    if (!second.has(dependency)) {
      return false;
    }
  }
  return true;
}

export const runtime = new Runtime();
