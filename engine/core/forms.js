import { getInternal } from './component.js';
import { runtime } from './runtime.js';

const records = new WeakMap();
const liveForms = new Set();
let nextFormId = 1;

function resolveComponent(value) {
  if (value === null || value === undefined) {
    return null;
  }

  function resolveCandidate(candidate) {
    try {
      const internal = getInternal(candidate);
      return { component: candidate, internal };
    } catch {
      return null;
    }
  }

  const direct = resolveCandidate(value);
  if (direct) {
    return direct;
  }
  if (typeof value !== 'object' && typeof value !== 'function') {
    return null;
  }

  // A composite such as the standard Button exposes its real component as .box.
  const box = value.box;
  return box === null || box === undefined ? null : resolveCandidate(box);
}

function requireControl(value, method) {
  const resolved = resolveComponent(value);
  if (!resolved) {
    throw new TypeError(`Form#${method}() expects a component.`);
  }
  if (resolved.internal.destroyed) {
    throw new Error(`Form#${method}() cannot use a destroyed component.`);
  }
  return resolved;
}

function requireLiveRecord(form) {
  const record = records.get(form);
  if (!record) {
    throw new Error('Cannot change a destroyed Form.');
  }
  return record;
}

function detachControl(component, except) {
  let changed = false;
  for (const form of liveForms) {
    if (form === except) {
      continue;
    }
    const record = records.get(form);
    if (record?.controls.delete(component)) {
      changed = true;
    }
  }
  return changed;
}

function detachSubmitButton(component, except) {
  let changed = false;
  for (const form of liveForms) {
    if (form === except) {
      continue;
    }
    const record = records.get(form);
    if (record?.submitButton === component) {
      record.submitButton = null;
      changed = true;
    }
  }
  return changed;
}

export class Form {
  constructor() {
    const record = {
      id: nextFormId,
      controls: new Set(),
      submitButton: null,
    };
    nextFormId += 1;
    records.set(this, record);
    liveForms.add(this);
    runtime.invalidate();
  }

  add(...controls) {
    const record = requireLiveRecord(this);
    let changed = false;
    for (const value of controls.flat(Infinity)) {
      const { component, internal } = requireControl(value, 'add');
      if (internal.renderKind !== 'input') {
        throw new TypeError('Form#add() expects Input components.');
      }
      changed = detachControl(component, this) || changed;
      if (!record.controls.has(component)) {
        record.controls.add(component);
        changed = true;
      }
    }
    if (changed) {
      runtime.invalidate();
    }
    return this;
  }

  remove(...controls) {
    const record = requireLiveRecord(this);
    let changed = false;
    for (const value of controls.flat(Infinity)) {
      const resolved = resolveComponent(value);
      if (!resolved) {
        throw new TypeError('Form#remove() expects a component.');
      }
      changed = record.controls.delete(resolved.component) || changed;
      if (record.submitButton === resolved.component) {
        record.submitButton = null;
        changed = true;
      }
    }
    if (changed) {
      runtime.invalidate();
    }
    return this;
  }

  submitButton(button) {
    const record = requireLiveRecord(this);
    if (button === null) {
      if (record.submitButton !== null) {
        record.submitButton = null;
        runtime.invalidate();
      }
      return this;
    }

    const { component, internal } = requireControl(button, 'submitButton');
    if (internal.renderKind !== 'button') {
      throw new TypeError(
        'Form#submitButton() expects a Button component or a composite with a Button in .box.',
      );
    }
    const moved = detachSubmitButton(component, this);
    if (record.submitButton !== component) {
      record.controls.delete(component);
      record.submitButton = component;
      runtime.invalidate();
    } else if (moved) {
      runtime.invalidate();
    }
    return this;
  }

  clear() {
    const record = requireLiveRecord(this);
    if (record.controls.size > 0 || record.submitButton !== null) {
      record.controls.clear();
      record.submitButton = null;
      runtime.invalidate();
    }
    return this;
  }

  destroy() {
    if (!records.has(this)) {
      return;
    }
    records.delete(this);
    liveForms.delete(this);
    runtime.invalidate();
  }
}

export function getFormRecord(form) {
  return records.get(form) || null;
}

export function forEachForm(callback) {
  for (const form of liveForms) {
    const record = records.get(form);
    if (record) {
      callback(form, record);
    }
  }
}
