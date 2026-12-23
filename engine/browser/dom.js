function requireBrowser(operation) {
  if (
    typeof window === 'undefined'
    || typeof document === 'undefined'
  ) {
    throw new Error(`${operation}() can only be called in a browser environment.`);
  }
}

export function listenGlobal(type, handler, options) {
  requireBrowser('listenGlobal');
  if (typeof type !== 'string' || !type) {
    throw new TypeError('listenGlobal() expects a non-empty event name.');
  }
  if (typeof handler !== 'function') {
    throw new TypeError('listenGlobal() expects an event handler function.');
  }
  window.addEventListener(type, handler, options);
  return () => window.removeEventListener(type, handler, options);
}

export async function writeClipboardText(value) {
  requireBrowser('writeClipboardText');
  const text = String(value ?? '');
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const element = document.createElement('textarea');
  element.value = text;
  element.setAttribute('readonly', '');
  element.setAttribute('aria-hidden', 'true');
  element.style.position = 'fixed';
  element.style.opacity = '0';
  element.style.pointerEvents = 'none';
  document.body.appendChild(element);
  element.select();
  let copied = false;
  try {
    copied = document.execCommand('copy') === true;
  } finally {
    element.remove();
  }
  if (!copied) {
    throw new Error('The browser rejected the clipboard write.');
  }
}

export function downloadBlob(filename, blob) {
  requireBrowser('downloadBlob');
  if (!(blob instanceof Blob)) {
    throw new TypeError('downloadBlob() expects a Blob as its second argument.');
  }
  const url = URL.createObjectURL(blob);
  const element = document.createElement('a');
  element.href = url;
  element.download = String(filename || 'download');
  element.style.display = 'none';
  document.body.appendChild(element);
  element.click();
  element.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
