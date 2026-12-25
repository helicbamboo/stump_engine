export function listTagName(ordered) {
  return ordered ? 'ol' : 'ul';
}

export function normalizeListItems(items) {
  if (!Array.isArray(items)) {
    throw new TypeError('NativeList items must be an array.');
  }
  return items.map((item) => String(item ?? ''));
}

export function setNativeListItems(element, items) {
  const fragment = document.createDocumentFragment();
  for (const text of normalizeListItems(items)) {
    const item = document.createElement('li');
    item.textContent = text;
    fragment.appendChild(item);
  }
  element.replaceChildren(fragment);
}
