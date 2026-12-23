import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function titleForEntry(entry) {
  const name = path.basename(entry, path.extname(entry));
  if (name === 'gallery') {
    return 'Stump Engine - 布局实验台';
  }
  if (name === 'hello') {
    return 'Stump Engine - 最小示例';
  }
  return `Stump Engine - ${name}`;
}

function inlineModule(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function faviconHref(value) {
  if (!value) {
    return '';
  }
  const raw = String(value).trim();
  if (/^<svg(?:\s|>)/i.test(raw) && /<\/svg>$/i.test(raw)) {
    return `data:image/svg+xml,${encodeURIComponent(raw)}`;
  }
  return raw;
}

export async function buildHtml({
  entry,
  output,
  title = titleForEntry(entry),
  description = '',
  favicon = '',
  lang = 'zh-CN',
  version = '',
  minify = false,
} = {}) {
  if (typeof entry !== 'string' || entry.length === 0) {
    throw new TypeError('buildHtml() requires an entry file.');
  }
  if (typeof output !== 'string' || output.length === 0) {
    throw new TypeError('buildHtml() requires an output HTML path.');
  }

  const entryPath = path.resolve(entry);
  const outputPath = path.resolve(output);
  const bundle = await build({
    entryPoints: [entryPath],
    outfile: path.join(path.dirname(outputPath), '.stump_engine-inline.js'),
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    charset: 'utf8',
    minify,
    legalComments: 'none',
    logLevel: 'silent',
  });

  const moduleCode = bundle.outputFiles?.[0]?.text;
  if (!moduleCode) {
    throw new Error(`The bundle for "${entryPath}" did not produce JavaScript.`);
  }

  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const versionText = String(version || '').trim();
  const generator = versionText ? `Stump Engine ${versionText}` : 'Stump Engine';
  const safeGenerator = escapeHtml(generator);
  const iconHref = faviconHref(favicon);
  const descriptionMeta = safeDescription
    ? `\n  <meta name="description" content="${safeDescription}">`
    : '';
  const faviconLink = iconHref
    ? `\n  <link rel="icon" type="image/svg+xml" href="${escapeHtml(iconHref)}">`
    : '';
  const safeLang = escapeHtml(lang || 'zh-CN');
  const html = `<!doctype html>
<html lang="${safeLang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="generator" content="${safeGenerator}">${descriptionMeta}${faviconLink}
  <title>${safeTitle}</title>
  <style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#f1f4f8}</style>
</head>
<body>
  <script type="module">
${inlineModule(moduleCode)}
  </script>
</body>
</html>
`;

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html, 'utf8');

  return {
    entry: entryPath,
    output: outputPath,
    title,
    description: String(description || ''),
    favicon: iconHref,
    version: versionText,
    bytes: Buffer.byteLength(html),
  };
}
