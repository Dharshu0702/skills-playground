// Zero-dependency server: serves the page and owns data/board.json.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyBoard, upgradeBoard, validateBoard } from './public/board.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const DEFAULT_DATA_FILE = join(ROOT, 'data', 'board.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

// Read and validate the saved Board. A missing file is a fresh, empty Board;
// anything else wrong with the file throws an error that names the file and
// the problem. Never writes: a corrupt file is left exactly as it is.
async function loadBoard(dataFile) {
  let text;
  try {
    text = await readFile(dataFile, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return emptyBoard();
    throw new Error(`Cannot read ${dataFile}: ${err.message}`);
  }
  let board;
  try {
    // Boards saved before Descriptions existed are upgraded in memory; the file
    // itself is only rewritten by the next save.
    board = upgradeBoard(JSON.parse(text));
  } catch (err) {
    throw new Error(`${dataFile} is not valid JSON: ${err.message}`);
  }
  const checked = validateBoard(board);
  if (!checked.ok) throw new Error(`${dataFile} is not a valid Board: ${checked.error}`);
  return board;
}

let saveCounter = 0;

// Write to a temporary file in the same directory, then rename it over the
// real file. The rename is atomic, so a crash leaves the old Board or the new
// one, never half of one.
async function saveBoard(dataFile, board) {
  await mkdir(dirname(dataFile), { recursive: true });
  const tmp = `${dataFile}.${process.pid}.${saveCounter++}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(board, null, 2) + '\n');
    await rename(tmp, dataFile);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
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

// The port to listen on: PORT if it is a valid port number, otherwise 3000.
export function resolvePort(env = process.env) {
  const port = Number(env.PORT);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : 3000;
}

export async function startServer({ dataFile = DEFAULT_DATA_FILE, port = 3000 } = {}) {
  // Refuse to start on a corrupt file rather than risk overwriting it later.
  await loadBoard(dataFile);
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
  try {
    const { port: actual } = await startServer({
      port: resolvePort(),
      dataFile: process.env.DATA_FILE || DEFAULT_DATA_FILE,
    });
    console.log(`Kanban board running at http://localhost:${actual}`);
  } catch (err) {
    console.error(`Cannot start: ${err.message}`);
    process.exit(1);
  }
}
