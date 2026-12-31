import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
let requestedEntry = null;
let shouldOpen = false;

for (const argument of process.argv.slice(2)) {
  if (argument === '--open') {
    shouldOpen = true;
  } else if (argument.startsWith('--')) {
    console.error(`Unknown option: ${argument}`);
    process.exit(1);
  } else if (requestedEntry === null) {
    requestedEntry = argument;
  } else {
    console.error(`Only one entry file can be served: ${argument}`);
    process.exit(1);
  }
}

requestedEntry ||= 'examples/base64-toolkit.js';

function resolveInsideProject(input) {
  const resolved = path.resolve(projectRoot, input);
  if (resolved !== projectRoot && !resolved.startsWith(projectRoot + path.sep)) {
    return null;
  }
  return resolved;
}

const entryPath = resolveInsideProject(requestedEntry);
if (!entryPath) {
  console.error(`Entry must stay inside the project: ${requestedEntry}`);
  process.exit(1);
}

try {
  const info = await stat(entryPath);
  if (!info.isFile()) {
    throw new Error('not a file');
  }
} catch {
  console.error(`Entry module was not found: ${requestedEntry}`);
  process.exit(1);
}

const entryRelative = path.relative(projectRoot, entryPath).split(path.sep).join('/');
const entryUrl = `/${entryRelative.split('/').map(encodeURIComponent).join('/')}`;

const MIME_TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
};

function send(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

const server = createServer(async (request, response) => {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      send(response, 405, 'Method Not Allowed');
      return;
    }

    const url = new URL(request.url || '/', 'http://localhost');
    if (url.pathname === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }

    if (url.pathname === '/__health') {
      send(
        response,
        200,
        JSON.stringify({ ok: true, entry: entryRelative }),
        'application/json; charset=utf-8',
      );
      return;
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Stump Engine - ${entryRelative}</title>
</head>
<body>
  <script type="module" src="${entryUrl}"></script>
</body>
</html>`;
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(request.method === 'HEAD' ? undefined : html);
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      send(response, 400, 'Bad Request');
      return;
    }
    const relative = pathname.replace(/^\/+/, '');
    const filePath = resolveInsideProject(relative);
    if (!filePath) {
      send(response, 403, 'Forbidden');
      return;
    }

    let info;
    try {
      info = await stat(filePath);
    } catch {
      send(response, 404, 'Not Found');
      return;
    }
    if (!info.isFile()) {
      send(response, 404, 'Not Found');
      return;
    }

    const content = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    if (extension === '.svg') {
      const moduleCode = `export default ${JSON.stringify(content.toString('utf8'))};`;
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(request.method === 'HEAD' ? undefined : moduleCode);
      return;
    }
    response.writeHead(200, {
      'Content-Type':
        MIME_TYPES[extension] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    console.error(error);
    send(response, 500, 'Internal Server Error');
  }
});

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

function openBrowser(url) {
  const command =
    process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args =
    process.platform === 'win32' ? ['/d', '/c', 'start', '', url] : [url];
  const child = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', (error) => {
    console.error(`Could not open the browser: ${error.message}`);
  });
  child.unref();
}

const preferredPort = Number(process.env.PORT) || 4173;
let activePort = null;
for (let port = preferredPort; port < preferredPort + 20; port += 1) {
  try {
    activePort = await listen(port);
    break;
  } catch (error) {
    if (error.code !== 'EADDRINUSE') {
      throw error;
    }
  }
}

if (!activePort) {
  console.error(`No free port found in range ${preferredPort}-${preferredPort + 19}.`);
  process.exit(1);
}

console.log(`Stump Engine: http://127.0.0.1:${activePort}/`);
console.log(`Entry: ${entryRelative}`);

if (shouldOpen && process.env.STUMP_ENGINE_NO_OPEN !== '1') {
  openBrowser(`http://127.0.0.1:${activePort}/`);
}
