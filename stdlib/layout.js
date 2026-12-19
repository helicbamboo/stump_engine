export function xMid(component) {
  return leftEdge(component) + component.w() / 2;
}

export function yMid(component) {
  return topEdge(component) + component.h() / 2;
}

export function topEdge(component, offset = 0) {
  return component.y() + offset;
}

export function bottomEdge(component, offset = 0) {
  return component.y() + component.h() + offset;
}

export function leftEdge(component, offset = 0) {
  return component.x() + offset;
}

export function rightEdge(component, offset = 0) {
  return component.x() + component.w() + offset;
}

export function span(start, end) {
  if (typeof start !== 'function' || typeof end !== 'function') {
    throw new TypeError('span(start, end) expects two update functions.');
  }
  return () => Math.max(0, end() - start());
}

export function centerOffset(containerSize, itemSize) {
  return (containerSize - itemSize) / 2;
}

// Center `target` inside `reference`, matching the mental model center(a, b).
export function centerX(reference, target) {
  return leftEdge(reference) + centerOffset(reference.w(), target.w());
}

export function centerY(reference, target) {
  return topEdge(reference) + centerOffset(reference.h(), target.h());
}

export function rightOf(reference, gap = 0) {
  return rightEdge(reference, gap);
}

export function below(reference, gap = 0) {
  return bottomEdge(reference, gap);
}

export function leftOf(reference, target, gap = 0) {
  return leftEdge(reference) - target.w() - gap;
}

export function above(reference, target, gap = 0) {
  return topEdge(reference) - target.h() - gap;
}

export function insideRight(reference, target, padding = 0) {
  return rightEdge(reference) - target.w() - padding;
}

export function insideBottom(reference, target, padding = 0) {
  return bottomEdge(reference) - target.h() - padding;
}

export function fitWidth(availableWidth, maxWidth, inset = 0) {
  const visibleWidth = Math.max(0, Number(availableWidth) - Math.max(0, Number(inset)) * 2);
  return Math.min(Math.max(0, Number(maxWidth)), visibleWidth);
}

export function lineBox(fontSize, lineHeight = 1.6) {
  return Math.max(0, Number(fontSize) || 0) * Math.max(0, Number(lineHeight) || 0);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
