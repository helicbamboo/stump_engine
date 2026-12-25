const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'br',
  'code',
  'em',
  'i',
  's',
  'strong',
  'u',
]);

const SKIPPED_TAGS = new Set([
  'applet',
  'area',
  'audio',
  'base',
  'button',
  'canvas',
  'embed',
  'fencedframe',
  'form',
  'frame',
  'frameset',
  'iframe',
  'img',
  'input',
  'link',
  'map',
  'math',
  'meta',
  'noscript',
  'object',
  'option',
  'picture',
  'portal',
  'script',
  'select',
  'source',
  'style',
  'svg',
  'template',
  'textarea',
  'title',
  'track',
  'video',
]);

const SAFE_URL_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

function getSafeHref(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const href = String(value).trim();
  if (!href) {
    return null;
  }
  const compact = href.replace(/[\u0000-\u0020\u007f-\u009f\ufeff]+/g, '');
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    return SAFE_URL_SCHEMES.has(scheme) ? href : null;
  }
  if (compact.startsWith('//') || compact.startsWith('\\\\')) {
    return null;
  }
  return href;
}

function copyLinkAttributes(source, target) {
  const href = getSafeHref(source.getAttribute('href'));
  if (href === null) {
    return;
  }
  target.setAttribute('href', href);

  const targetName = source.getAttribute('target');
  if (targetName !== null && targetName.trim()) {
    target.setAttribute('target', targetName.trim());
  }

  const rel = source.getAttribute('rel');
  if (rel !== null && rel.trim()) {
    target.setAttribute('rel', rel.trim());
  }
}

function appendSanitizedChildren(target, sourceNodes, ownerDocument) {
  for (const node of sourceNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(ownerDocument.createTextNode(node.nodeValue ?? ''));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    const tagName = node.localName.toLowerCase();
    if (SKIPPED_TAGS.has(tagName)) {
      continue;
    }
    if (!ALLOWED_TAGS.has(tagName)) {
      appendSanitizedChildren(target, node.childNodes, ownerDocument);
      continue;
    }

    const element = ownerDocument.createElement(tagName);
    if (tagName === 'a') {
      copyLinkAttributes(node, element);
    }
    if (tagName !== 'br') {
      appendSanitizedChildren(element, node.childNodes, ownerDocument);
    }
    target.appendChild(element);
  }
}

export function createInlineFragment(content, ownerDocument = document) {
  const fragment = ownerDocument.createDocumentFragment();
  const view = ownerDocument.defaultView;
  if (!view?.DOMParser) {
    return fragment;
  }
  const parsed = new view.DOMParser().parseFromString(
    String(content ?? ''),
    'text/html',
  );
  appendSanitizedChildren(fragment, parsed.body.childNodes, ownerDocument);
  return fragment;
}

export function setInlineHtml(element, content) {
  element.replaceChildren(createInlineFragment(content, element.ownerDocument));
}
