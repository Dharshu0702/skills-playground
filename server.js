// Zero-dependency server: serves the page and owns data/board.json.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyBoard, validateBoard } from './public/board.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const DEFAULT_DATA_FILE = join(ROOT, 'data', 'board.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

async function loadBoard(dataFile) {
  let text;
  try {
    text = await readFile(dataFile, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return emptyBoard();
    throw err;
  }
  return JSON.parse(text);
}

async function saveBoard(dataFile, board) {
  await mkdir(dirname(dataFile), { recursive: true });
  await writeFile(dataFile, JSON.stringify(board, null, 2) + '\n');
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(urlPath, res) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  } catch {
    return send(res, 404, { error: 'Not found.' });
  }
  const full = resolve(PUBLIC_DIR, '.' + rel);
  if (!full.startsWith(PUBLIC_DIR + sep) || !TYPES[extname(full)]) {
    return send(res, 404, { error: 'Not found.' });
  }
  try {
    send(res, 200, await readFile(full), TYPES[extname(full)]);
  } catch {
    send(res, 404, { error: 'Not found.' });
  }
}

export function startServer({ dataFile = DEFAULT_DATA_FILE, port = 3000 } = {}) {
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    try {
      if (pathname === '/api/board' && req.method === 'GET') {
        return send(res, 200, await loadBoard(dataFile));
      }
      if (pathname === '/api/board' && req.method === 'PUT') {
        let board;
        try {
          board = JSON.parse(await readBody(req));
        } catch {
          return send(res, 400, { error: 'The request body is not valid JSON.' });
        }
        const checked = validateBoard(board);
        if (!checked.ok) return send(res, 400, { error: checked.error });
        await saveBoard(dataFile, board);
        return send(res, 200, board);
      }
      if (req.method === 'GET') return serveStatic(pathname, res);
      send(res, 405, { error: 'Method not allowed.' });
    } catch (err) {
      console.error(err);
      send(res, 500, { error: 'Something went wrong on the server.' });
    }
  });

  return new Promise((resolveStart, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      resolveStart({
        port: server.address().port,
        close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
      });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { port: actual } = await startServer({ port });
  console.log(`Kanban board running at http://localhost:${actual}`);
}
