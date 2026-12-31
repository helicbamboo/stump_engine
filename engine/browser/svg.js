const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const EXCLUDED_ROOT_ATTRIBUTES = new Set([
  'width',
  'height',
  'x',
  'y',
  'style',
  'class',
  'id',
  'transform',
  'tabindex',
  'role',
  'aria-label',
]);
const EXCLUDED_ROOT_STYLES = new Set([
  'width',
  'height',
  'position',
  'inset',
  'top',
  'right',
  'bottom',
  'left',
  'transform',
  'display',
  'opacity',
  'z-index',
  'pointer-events',
  'cursor',
  'outline',
  'box-sizing',
  'margin',
  'padding',
  'border',
]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function rewriteUrlReferences(value, idMap) {
  let next = value;
  for (const [sourceId, targetId] of idMap) {
    const pattern = new RegExp(
      `url\\(\\s*(['"]?)#${escapeRegExp(sourceId)}\\1\\s*\\)`,
      'g',
    );
    next = next.replace(
      pattern,
      (_match, quote) => `url(${quote}#${targetId}${quote})`,
    );
  }
  return next;
}

function rewriteCssText(value, idMap) {
  let next = rewriteUrlReferences(value, idMap);
  for (const [sourceId, targetId] of idMap) {
    const pattern = new RegExp(
      `#${escapeRegExp(sourceId)}(?=[\\s,{.:#>+~\\[])`,
      'g',
    );
    next = next.replace(pattern, `#${targetId}`);
  }
  return next;
}

function rewriteSvgIds(root, prefix) {
  const idMap = new Map();
  for (const element of root.querySelectorAll('[id]')) {
    const sourceId = element.getAttribute('id');
    if (sourceId) {
      idMap.set(sourceId, `${prefix}${sourceId}`);
    }
  }
  if (idMap.size === 0) {
    return;
  }

  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (element !== root && element.hasAttribute('id')) {
      const sourceId = element.getAttribute('id');
      element.setAttribute('id', idMap.get(sourceId));
    }
    for (const attribute of [...element.attributes]) {
      const { name, value } = attribute;
      let nextValue = value;
      if (name === 'id' && element !== root) {
        nextValue = idMap.get(value) ?? value;
      } else if (name === 'href' || attribute.localName === 'href') {
        if (value.startsWith('#') && idMap.has(value.slice(1))) {
          nextValue = `#${idMap.get(value.slice(1))}`;
        }
      } else if (name === 'aria-labelledby' || name === 'aria-describedby') {
        nextValue = value
          .split(/\s+/)
          .map((token) => idMap.get(token) ?? token)
          .join(' ');
      } else {
        nextValue = rewriteUrlReferences(value, idMap);
      }

      if (nextValue !== value) {
        if (attribute.namespaceURI) {
          element.setAttributeNS(attribute.namespaceURI, name, nextValue);
        } else {
          element.setAttribute(name, nextValue);
        }
      }
    }

    if (element.localName.toLowerCase() === 'style') {
      element.textContent = rewriteCssText(element.textContent ?? '', idMap);
    }
  }
}

function isSvgRoot(element) {
  return (
    element?.localName?.toLowerCase() === 'svg'
    && element.namespaceURI === SVG_NAMESPACE
  );
}

function parseSvgRoot(source) {
  const parser = new DOMParser();
  const xmlDocument = parser.parseFromString(source, 'image/svg+xml');
  const xmlRoot = xmlDocument.documentElement;
  const parserError =
    xmlRoot?.localName?.toLowerCase() === 'parsererror'
    || xmlDocument.getElementsByTagName('parsererror').length > 0;
  if (!parserError && isSvgRoot(xmlRoot)) {
    return xmlRoot;
  }

  const htmlDocument = parser.parseFromString(source, 'text/html');
  const htmlRoot = htmlDocument.body?.firstElementChild;
  if (
    htmlDocument.body?.children.length === 1
    && isSvgRoot(htmlRoot)
  ) {
    return htmlRoot;
  }

  const preview = source.slice(0, 80).replace(/\s+/g, ' ');
  throw new TypeError(
    `Svg requires one complete <svg> document: "${preview}"`,
  );
}

function readRootStyles(root) {
  const styles = [];
  const style = root.style;
  if (!style) {
    return styles;
  }
  for (let index = 0; index < style.length; index += 1) {
    const name = style[index];
    if (!EXCLUDED_ROOT_STYLES.has(name.toLowerCase())) {
      styles.push([
        name,
        style.getPropertyValue(name),
        style.getPropertyPriority(name),
      ]);
    }
  }
  return styles;
}

export function createSvgSnapshot(source, ownerDocument, prefix) {
  const root = parseSvgRoot(source);
  rewriteSvgIds(root, prefix);

  const attributes = [];
  for (const attribute of [...root.attributes]) {
    if (!EXCLUDED_ROOT_ATTRIBUTES.has(attribute.name.toLowerCase())) {
      attributes.push([
        attribute.namespaceURI,
        attribute.name,
        attribute.value,
      ]);
    }
  }

  const fragment = ownerDocument.createDocumentFragment();
  for (const child of root.childNodes) {
    fragment.appendChild(ownerDocument.importNode(child, true));
  }

  return {
    attributes,
    className: root.getAttribute('class') ?? '',
    role: root.getAttribute('role') ?? '',
    ariaLabel: root.getAttribute('aria-label') ?? '',
    styles: readRootStyles(root),
    fragment,
  };
}
