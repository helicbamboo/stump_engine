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

function estimateText(text, style = {}) {
  const content = String(text ?? '');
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

export class Runtime {
  constructor() {
    this.revision = 0;
    this.components = new Set();
    this.listeners = new Set();
    this.scheduled = false;
    this.evalStack = [];
    this.fixedPointFrames = [];
    this.fixedPointDepth = 0;
    this.metrics = null;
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
    const initializing = typeof initial === 'function';
    const frame = {
      token,
      candidate: initializing ? 0 : initial,
      initializing,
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
      parentFrame.deps.set(token, record);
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
    if (!speculative && state.cachedRevision === this.revision) {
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

    const frame = { token, label, deps: new Map() };
    this.evalStack.push(frame);
    try {
      const value = state.fn.call(record.proxy, record.proxy);
      if (!speculative) {
        state.cachedRevision = this.revision;
        state.cachedValue = value;
        state.deps = frame.deps;
      }
      return value;
    } finally {
      this.evalStack.pop();
    }
  }

  measureText(text, style = {}) {
    if (this.metrics) {
      return this.metrics(text, style);
    }
    return estimateText(text, style);
  }

  setMetrics(metrics) {
    this.metrics = metrics;
  }

  dependsOn(
    record,
    key,
    targetRecord,
    targetKey,
    visited = new Set(),
  ) {
    let currentRecord = record;
    let currentKey = key;
    let state = currentRecord.state.get(currentKey);

    while (state?.kind === 'reference') {
      currentRecord = state.source;
      currentKey = state.key;
      state = currentRecord.state.get(currentKey);
    }

    if (
      currentRecord === targetRecord &&
      currentKey === targetKey
    ) {
      return true;
    }

    const token = `${currentRecord.id}.${currentKey}`;
    if (visited.has(token)) {
      return false;
    }
    visited.add(token);

    if (!state?.deps) {
      return false;
    }

    const targetToken = `${targetRecord.id}.${targetKey}`;
    for (const [dependencyToken, dependencyRecord] of state.deps) {
      if (dependencyToken === targetToken) {
        return true;
      }
      const separator = dependencyToken.indexOf('.');
      const dependencyKey = dependencyToken.slice(separator + 1);
      if (
        this.dependsOn(
          dependencyRecord,
          dependencyKey,
          targetRecord,
          targetKey,
          visited,
        )
      ) {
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

export const runtime = new Runtime();
