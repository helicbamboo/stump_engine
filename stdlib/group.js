import {
  Component,
  FormulaError,
  Style,
  runtime,
  setStyleWhen,
} from '../engine/index.js';
import {
  getStackItems,
  styleHidden,
} from './layout.js';

const GROUP_STATE = Symbol('stump.groupState');
const GROUP_VISIBLE = Symbol('stump.groupVisible');
const TARGET_GROUPS = Symbol('stump.targetGroups');
const TARGET_WRAPPED_SLOTS = Symbol('stump.wrappedGroupSlots');

const conditionVisible = () => true;
let activeCollector = null;

function groupState(group) {
  const state = group[GROUP_STATE];
  if (!state) {
    throw new TypeError('Expected a Group instance.');
  }
  return state;
}

function scanMember(value, owner, ownTargets, children, visited, isRoot) {
  if (value === null || typeof value !== 'object') {
    return;
  }
  if (value instanceof Group) {
    if (value !== owner) {
      children.add(value);
    }
    return;
  }
  if (value instanceof Style) {
    const stackItems = getStackItems(value);
    if (!stackItems) {
      return;
    }
    ownTargets.add(value);
    for (const item of stackItems) {
      scanMember(item, owner, ownTargets, children, visited, false);
    }
    return;
  }
  if (value instanceof Component) {
    ownTargets.add(value);
    return;
  }
  if (visited.has(value)) {
    return;
  }
  visited.add(value);

  if (Array.isArray(value) || value instanceof Set) {
    for (const item of value) {
      scanMember(item, owner, ownTargets, children, visited, false);
    }
    return;
  }
  if (value instanceof Map) {
    for (const [key, item] of value) {
      scanMember(key, owner, ownTargets, children, visited, false);
      scanMember(item, owner, ownTargets, children, visited, false);
    }
    return;
  }

  if (!isRoot) {
    const groupDescriptor = Object.getOwnPropertyDescriptor(value, 'group');
    const nestedGroup = groupDescriptor?.value;
    if (nestedGroup instanceof Group) {
      if (nestedGroup !== owner) {
        children.add(nestedGroup);
      }
      return;
    }
  }

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || key === 'group') {
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && 'value' in descriptor) {
      scanMember(
        descriptor.value,
        owner,
        ownTargets,
        children,
        visited,
        false,
      );
    }
  }
}

function scanGroup(group, scanned) {
  if (scanned.has(group)) {
    return;
  }
  scanned.add(group);

  const state = groupState(group);
  const ownTargets = new Set();
  const children = new Set();
  const visited = new Set();

  scanMember(state.root, group, ownTargets, children, visited, true);
  for (const member of state.added) {
    scanMember(member, group, ownTargets, children, visited, false);
  }

  for (const child of state.children) {
    if (!children.has(child)) {
      groupState(child).parents.delete(group);
    }
  }
  state.children = children;
  state.ownTargets = ownTargets;
  for (const child of children) {
    const childState = groupState(child);
    childState.parents.add(group);
    scanGroup(child, scanned);
  }
}

function getTargets(group, cache, visiting) {
  if (cache.has(group)) {
    return cache.get(group);
  }
  const state = groupState(group);
  if (visiting.has(group)) {
    return new Set(state.ownTargets);
  }

  visiting.add(group);
  const targets = new Set(state.ownTargets);
  for (const child of state.children) {
    for (const target of getTargets(child, cache, visiting)) {
      targets.add(target);
    }
  }
  visiting.delete(group);
  cache.set(group, targets);
  return targets;
}

function ensureTargetSlot(group, state, target) {
  let groupList = target[TARGET_GROUPS];
  if (!Array.isArray(groupList)) {
    Object.defineProperty(target, TARGET_GROUPS, {
      value: [],
      writable: true,
      configurable: true,
    });
    groupList = target[TARGET_GROUPS];
  }

  let slot = groupList.indexOf(group);
  if (slot === -1) {
    const preferred = state.slots.get(target);
    const canReuse =
      Number.isInteger(preferred) &&
      (groupList[preferred] === undefined || groupList[preferred] === group);
    slot = canReuse ? preferred : groupList.length;
    groupList[slot] = group;
  }
  state.slots.set(target, slot);
  return slot;
}

function removeTargetSlot(group, target) {
  const groupList = target[TARGET_GROUPS];
  if (!Array.isArray(groupList)) {
    return;
  }
  const slot = groupList.indexOf(group);
  if (slot !== -1) {
    groupList[slot] = undefined;
  }
}

function createHiddenCondition(slot) {
  return function isTargetGroupHidden(target) {
    const receiver = target === undefined ? this : target;
    const groupList = receiver[TARGET_GROUPS];
    const owner = groupList?.[slot];
    return owner instanceof Group ? !owner.isVisible() : false;
  };
}

function installTargets(group) {
  const state = groupState(group);
  for (const target of state.targets) {
    const slot = ensureTargetSlot(group, state, target);
    let wrappedSlots = target[TARGET_WRAPPED_SLOTS];
    if (!Array.isArray(wrappedSlots)) {
      Object.defineProperty(target, TARGET_WRAPPED_SLOTS, {
        value: [],
        writable: true,
        configurable: true,
      });
      wrappedSlots = target[TARGET_WRAPPED_SLOTS];
    }
    if (!wrappedSlots.includes(slot)) {
      wrappedSlots.push(slot);
      setStyleWhen(target, createHiddenCondition(slot), styleHidden);
    }
  }
}

function refreshTargets(group, cache, refreshed) {
  if (refreshed.has(group)) {
    return;
  }
  refreshed.add(group);
  const state = groupState(group);
  const nextTargets = new Set(getTargets(group, cache, new Set()));
  for (const target of state.targets) {
    if (!nextTargets.has(target)) {
      removeTargetSlot(group, target);
    }
  }
  state.targets = nextTargets;
  installTargets(group);
}

function refreshBranch(group) {
  const scanned = new Set();
  scanGroup(group, scanned);
  const cache = new Map();

  const refreshed = new Set();
  for (const member of scanned) {
    refreshTargets(member, cache, refreshed);
  }

  // A child can gain members independently, so its existing parents must
  // receive the new targets as well.
  const pendingParents = [...groupState(group).parents];
  while (pendingParents.length > 0) {
    const parent = pendingParents.pop();
    if (refreshed.has(parent)) {
      continue;
    }
    refreshTargets(parent, cache, refreshed);
    for (const ancestor of groupState(parent).parents) {
      if (!refreshed.has(ancestor)) {
        pendingParents.push(ancestor);
      }
    }
  }
}

function assertCanRestructure(operation) {
  if (runtime.isEvaluating()) {
    throw new FormulaError(
      `${operation}() is not allowed inside an update function.`,
    );
  }
}

function finishActiveCollector() {
  if (!activeCollector) {
    return;
  }

  const collector = activeCollector;
  activeCollector = null;
  const components = [];
  for (const component of runtime.components) {
    if (!collector.components.has(component)) {
      components.push(component);
    }
  }
  if (components.length > 0) {
    collector.group.add(...components);
  }
}

export class Group {
  constructor(root) {
    if (root === null || typeof root !== 'object') {
      throw new TypeError('Group expects the composite object it belongs to.');
    }

    Object.defineProperty(this, GROUP_VISIBLE, {
      value: conditionVisible,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(this, GROUP_STATE, {
      value: {
        root,
        added: new Set(),
        ownTargets: new Set(),
        children: new Set(),
        parents: new Set(),
        targets: new Set(),
        slots: new Map(),
      },
      writable: true,
      configurable: true,
    });

    refreshBranch(this);
  }

  refresh() {
    assertCanRestructure('Group.refresh');
    refreshBranch(this);
    runtime.invalidate();
    return this;
  }

  add(...members) {
    assertCanRestructure('Group.add');
    const state = groupState(this);
    for (const member of members) {
      state.added.add(member);
    }
    refreshBranch(this);
    runtime.invalidate();
    return this;
  }

  startCollect() {
    assertCanRestructure('Group.startCollect');
    finishActiveCollector();
    activeCollector = {
      group: this,
      components: new Set(runtime.components),
    };
    return this;
  }

  endCollect() {
    assertCanRestructure('Group.endCollect');
    if (!activeCollector) {
      return this;
    }
    if (activeCollector.group !== this) {
      throw new Error(
        'Group.endCollect() can only end the active collecting group.',
      );
    }
    finishActiveCollector();
    return this;
  }

  isVisible() {
    const condition = this[GROUP_VISIBLE];
    return Boolean(condition.call(this, this));
  }
}

export function setVisibleWhen(group, condition) {
  if (!(group instanceof Group)) {
    throw new TypeError('setVisibleWhen() expects a Group instance.');
  }
  if (typeof condition !== 'function') {
    throw new TypeError(
      'setVisibleWhen() expects an update function as the condition.',
    );
  }
  assertCanRestructure('setVisibleWhen');
  group[GROUP_VISIBLE] = condition;
  runtime.touch();
  runtime.invalidate();
  return group;
}

// Composite copies can contain dynamically added members whose constructor
// did not see them. Reinstalling memberships makes copied wrappers resolve to
// the copy's own groups instead of the source groups.
export function refreshGroups(value) {
  const groups = new Set();
  const visited = new Set();

  function visit(item) {
    if (item === null || typeof item !== 'object') {
      return;
    }
    if (item instanceof Group) {
      groups.add(item);
      return;
    }
    if (item instanceof Component || visited.has(item)) {
      return;
    }
    visited.add(item);
    if (item instanceof Map) {
      for (const [key, entry] of item) {
        visit(key);
        visit(entry);
      }
      return;
    }
    if (item instanceof Set) {
      for (const entry of item) {
        visit(entry);
      }
      return;
    }
    for (const key of Reflect.ownKeys(item)) {
      if (typeof key !== 'string') {
        continue;
      }
      const descriptor = Object.getOwnPropertyDescriptor(item, key);
      if (descriptor && 'value' in descriptor) {
        visit(descriptor.value);
      }
    }
  }

  visit(value);
  for (const group of groups) {
    group.refresh();
  }
}
